import type {
  CoastHand,
  DeedOutcome,
  FromKeeper,
  LegacyChoice,
  ReefHand,
  LeafHand,
  SkyHand,
  ToKeeper,
} from '@holobiont/protocol';
import { MACHINES } from '@holobiont/keepers';
import { CLOSED } from '@holobiont/protocol/codes';
import { tideFamily, type RouteName } from '@holobiont/rules';
import {
  cutLink,
  SIDES,
  viewSky,
  viewLeaf,
  type LeafIntent,
  type SkyIntent,
  legaciesOf,
  stepLink,
  viewCoast,
  viewReef,
  type Intent,
  type Legacy,
  type LinkState,
  type Outcome,
  type ReefIntent,
  type Side,
} from '@holobiont/simulation';
import { reveal } from '@holobiont/reveal';
import type { Guide } from '@holobiont/scientist';
import { Agent } from './agent';
import type { Feeds } from './feeds';
import type { Store } from './store';

const PAID_BY: Record<Side, RouteName> = {
  coast: 'surface-light',
  reef: 'reef-rain',
  sky: 'cloud-rain',
  leaf: 'leaf-drip',
};
type Deed = Extract<FromKeeper, { type: 'deed' }>;

const SEEN_BY = {
  coast: ({ coast }: LinkState) => viewCoast(coast),
  reef: ({ reef }: LinkState) => viewReef(reef),
  sky: ({ sky }: LinkState) => viewSky(sky),
  leaf: ({ leaf }: LinkState) => viewLeaf(leaf),
} as const;
const seenBy = (side: Side, state: LinkState) => SEEN_BY[side](state);

const isChoice = (one: Legacy, choice: LegacyChoice) =>
  choice.kind === 'tool'
    ? one.kind === 'tool'
    : one.kind === 'craft' && one.hand === choice.hand && one.job === choice.job;

/** One keeper who is connected right now. */
export interface Keeper {
  send(message: ToKeeper): void;
  close(code: number, reason: string): void;
}

interface Place {
  readonly keeper: Keeper;
  hand: CoastHand | ReefHand | SkyHand | LeafHand | null;
  deeds: Deed[];
  heard: number;
}

/**
 * Keeps time for one pair. Everything in it happens on a beat, in the order it arrived, and is on disk before anyone
 * is told. The clock runs while at least one keeper is here. A keeper who is away is sheltered: their world waits.
 */
export class Room {
  private readonly places = new Map<Side, Place>();
  private timer: NodeJS.Timeout | null = null;
  private nextBeat = 0;
  private link: LinkState;
  private readonly machines: readonly Side[];
  /** Each keeper's own scientist. Neither is ever handed anything from the other side. */
  private readonly agents: Record<Side, Agent>;

  constructor(
    private readonly pair: string,
    private readonly store: Store,
    private readonly beatMs: number,
    private readonly guide: () => Guide,
    private readonly onEmpty: () => void,
    private readonly feeds: Feeds | null = null,
  ) {
    this.link = store.load(pair);
    this.machines = store.machines(pair);
    const agent = (side: Side) => new Agent(pair, side, store, guide());
    this.agents = { coast: agent('coast'), reef: agent('reef'), sky: agent('sky'), leaf: agent('leaf') };
  }

  /** How long a keeper can go unheard before they count as away. */
  private silence(side: Side): number {
    return tideFamily.routes[PAID_BY[side]].expiryBeats * this.beatMs;
  }

  join(side: Side, keeper: Keeper, replaced: number): void {
    this.places.get(side)?.keeper.close(replaced, 'opened somewhere else');
    this.places.set(side, { keeper, hand: null, deeds: [], heard: Date.now() });
    keeper.send({
      type: 'welcome',
      side,
      beat: this.link.beat,
      sharing: this.link.open,
      machines: this.machines,
      world: seenBy(side, this.link),
    });
    keeper.send({ type: 'notebook', report: this.agents[side].report });
    const agreed = this.store.reveal(this.pair);
    if (agreed) keeper.send({ type: 'revealed', reveal: agreed });
    if (!this.timer) {
      this.nextBeat = Date.now() + this.beatMs;
      this.wait();
    }
  }

  part(side: Side, keeper: Keeper): void {
    if (this.places.get(side)?.keeper !== keeper) return;
    this.places.delete(side);
    if (this.places.size === 0) this.stop();
  }

  private retire(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.onEmpty();
  }

  stop(): void {
    if (!this.timer) return;
    try {
      for (const agent of Object.values(this.agents)) agent.save();
    } catch {
      // They were last saved when they last had something new to say, so little is lost.
      console.error('A notebook could not be saved.');
    }
    this.retire();
  }

  hear(side: Side, keeper: Keeper, message: FromKeeper): void {
    const place = this.places.get(side);
    if (place?.keeper !== keeper) return;
    place.heard = Date.now();
    if (message.type === 'hand') place.hand = message.hand;
    else if (message.type === 'leave') {
      this.cut();
      keeper.send({ type: 'left' });
    } else if (message.type === 'notebook') {
      keeper.send({ type: 'notebook', report: this.agents[side].obey(message.order) });
    } else if (message.type === 'feed') {
      keeper.send({ type: 'feed', code: this.store.setFeed(this.pair, side, message.on) });
    } else if (message.type === 'reveal') this.ask(side, keeper);
    else if (message.type === 'again') this.again(side, keeper, message.legacy);
    else this.take(side, place, message);
  }

  private take(side: Side, place: Place, deed: Deed): void {
    const answered = this.store.outcome(this.pair, side, deed.id);
    if (answered) return place.keeper.send({ type: 'outcome', outcome: answered });
    if (place.deeds.some(({ id }) => id === deed.id)) return;
    const age = this.link.beat - deed.beat;
    if (age >= 0 && age <= tideFamily.routes[PAID_BY[side]].expiryBeats) {
      place.deeds.push(deed);
      return;
    }
    const outcome: DeedOutcome = { id: deed.id, beat: this.link.beat, accepted: false, reason: 'stale' };
    this.store.answer(this.pair, side, outcome);
    place.keeper.send({ type: 'outcome', outcome });
  }

  /** Ends the sharing at once, whatever is on its way. The other keeper is not told. */
  private cut(): void {
    const { state, settled } = cutLink(this.link);
    this.store.saveCut(this.pair, state, settled);
    this.link = state;
  }

  /**
   * Shows every keeper everything that passed, once all of them have asked. The first to ask is told only that they asked,
   * and the other is told nothing. The sharing ends first, so nobody can play on knowing how it works.
   */
  private ask(side: Side, keeper: Keeper): void {
    if (!this.store.ask(this.pair, side)) return keeper.send({ type: 'asked' });
    if (!this.store.reveal(this.pair)) {
      if (this.link.open) this.cut();
      this.store.saveReveal(this.pair, reveal(this.store.recording(this.pair), this.link));
    }
    const agreed = this.store.reveal(this.pair);
    if (agreed)
      for (const place of this.places.values()) place.keeper.send({ type: 'revealed', reveal: agreed });
  }

  /**
   * Another season, if both want one. It is only offered after the reveal, because until then asking would say that
   * somebody is there. What is handed on is looked up in the keeper's own town, whatever they claim.
   */
  private again(side: Side, keeper: Keeper, choice: LegacyChoice | null): void {
    if (!this.store.reveal(this.pair)) return;
    const world = this.link[side];
    const legacy =
      choice && 'town' in world ? legaciesOf(world.town).find((one) => isChoice(one, choice)) : null;
    if (!this.store.again(this.pair, side, legacy ?? null)) return keeper.send({ type: 'waiting' });
    const keepers = [...this.places.values()].map((place) => place.keeper);
    this.places.clear();
    // The old pair is gone from the disk, so nothing more may be written to it.
    this.retire();
    for (const one of keepers) {
      one.send({ type: 'renewed' });
      one.close(CLOSED.renewed, 'a new season');
    }
  }

  private wait(): void {
    this.timer = setTimeout(
      () => {
        try {
          this.beat();
        } catch (error) {
          this.fail(error);
        }
        if (!this.timer) return;
        // A stalled server carries on from now. It never plays missed beats in a burst.
        this.nextBeat = Math.max(this.nextBeat + this.beatMs, Date.now());
        this.wait();
      },
      Math.max(0, this.nextBeat - Date.now()),
    );
  }

  /** Nothing was saved, so nothing happened. Everyone is hung up on and can come back to the last saved beat. */
  private fail(error: unknown): void {
    console.error(
      `A pair stopped at beat ${this.link.beat}: ${error instanceof Error ? error.message : 'unknown'}`,
    );
    for (const { keeper } of this.places.values()) keeper.close(1011, 'try again');
    this.places.clear();
    this.stop();
  }

  /** What a keeper wants done this beat, or null if they are not here to want anything. */
  private intents(
    side: Side,
  ): ((CoastHand | ReefHand | SkyHand | LeafHand | Deed['deed']) & { id: string })[] | null {
    if (this.machines.includes(side)) return this.machineIntents(side);
    const place = this.places.get(side);
    if (!place || Date.now() - place.heard > this.silence(side)) return null;
    const deeds = place.deeds.splice(0).map(({ id, deed }) => ({ ...deed, id }));
    // Colons cannot appear in a keeper's own ids, so a hand can never be mistaken for a deed.
    return [...deeds, ...(place.hand ? [{ ...place.hand, id: `hand:${this.link.beat}` }] : [])];
  }

  /** A machine is shown what a person in its seat would be shown, and nothing else. */
  private machineIntents(side: Side): ReturnType<Room['intents']> {
    const decide = MACHINES[side] as (view: ReturnType<typeof seenBy>) => Deed['deed'][];
    return decide(seenBy(side, this.link)).map((action, i) => ({
      ...action,
      id: `hand:${this.link.beat}:${i}`,
    }));
  }

  private beat(): void {
    const { beat } = this.link;
    // Each keeper's messages were checked against their own side's schema when they arrived.
    const intents = {
      coast: this.intents('coast') as Intent[] | null,
      reef: this.intents('reef') as ReefIntent[] | null,
      sky: this.intents('sky') as SkyIntent[] | null,
      leaf: this.intents('leaf') as LeafIntent[] | null,
    };
    const step = stepLink(this.link, intents);
    // The deeds table remembers every answer for good, so the world does not need to carry its own copy.
    const state: LinkState = {
      ...step.state,
      coast: { ...step.state.coast, outcomes: {} },
      reef: { ...step.state.reef, outcomes: {} },
      sky: { ...step.state.sky, outcomes: {} },
      leaf: { ...step.state.leaf, outcomes: {} },
    };
    const answers = (outcomes: readonly Outcome[] = []) =>
      outcomes.filter(({ id }) => !id.startsWith('hand:')) as DeedOutcome[];
    const outcomes = {
      coast: answers(step.coast?.outcomes),
      reef: answers(step.reef?.outcomes),
      sky: answers(step.sky?.outcomes),
      leaf: answers(step.leaf?.outcomes),
    };
    this.store.saveBeat(this.pair, {
      beat,
      state,
      intents,
      outcomes,
      sent: step.sent,
      settled: step.settled,
    });
    this.link = state;

    for (const side of SIDES) {
      const taken = step[side];
      if (!taken || this.machines.includes(side)) continue;
      if ('outbound' in taken) this.feeds?.note(this.pair, side, taken.outbound);
      const world = seenBy(side, state);
      this.places.get(side)?.keeper.send({
        type: 'beat',
        beat: state.beat,
        world,
        events: taken.events,
        outcomes: outcomes[side],
      });
      // The scientist is shown exactly what its keeper's screen was just sent, and nothing more.
      const report = this.agents[side].watch(world, this.guide());
      if (report) this.places.get(side)?.keeper.send({ type: 'notebook', report });
    }
  }
}
