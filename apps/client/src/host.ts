import {
  createLink,
  stepLink,
  viewCoast,
  viewReef,
  viewLeaf,
  viewSky,
  type LeafAction,
  type LeafEvent,
  type LeafView,
  type Beginning,
  type CoastAction,
  type CoastEvent,
  type CoastView,
  type Legacy,
  type LinkState,
  type Outcome,
  type ReefAction,
  type ReefEvent,
  type ReefView,
  type SkyAction,
  type SkyEvent,
  type SkyView,
} from '@holobiont/simulation';
import { reveal, type Inputs, type Reveal } from '@holobiont/reveal';
import type { Session, WorldEvent, WorldState } from './session';

/** Keeps time for the worlds on screen. */
export interface Host {
  advance(milliseconds: number): void;
  /** Called once, when the player leaves. */
  stop?(): void;
}

const reasons = (outcomes: readonly Outcome[]) => outcomes.flatMap(({ reason }) => (reason ? [reason] : []));

interface Rules<State, Action, Event> {
  create(seed: string, options: Partial<Beginning>): State;
  step(
    state: State,
    intents: readonly (Action & { readonly id: string })[],
  ): { state: State; events: readonly Event[]; outcomes: readonly Outcome[] };
}

/** One world, run on this device, for one player. */
export class SoloHost<
  State extends WorldState = WorldState,
  Action = unknown,
  Event extends WorldEvent = WorldEvent,
> implements Host {
  private sent = 0;
  private saved: State;

  constructor(
    private readonly session: Session<State, Action, Event>,
    private readonly rules: Rules<State, Action, Event>,
    private readonly seed: string,
  ) {
    this.saved = session.state;
  }

  begin(lessons: boolean): void {
    this.saved = this.rules.create(this.seed, { lessons });
    this.session.reset(this.saved);
  }

  /** Gives this world to a new keeper: new waters, a new town, and one thing from the old one. */
  handOn(legacy: Legacy | null): void {
    const season = this.session.state.season + 1;
    this.saved = this.rules.create(`${this.seed}/season-${season}`, { season, legacy });
    this.session.reset(this.saved);
  }

  /** Marks the start of a lesson, so that running out means another go and not a long wait. */
  checkpoint(): void {
    this.saved = this.session.state;
  }

  retry(): void {
    this.session.reset(this.saved);
  }

  advance(milliseconds: number): void {
    const { session } = this;
    if (session.paused || !session.tick(milliseconds)) return;
    const intents = session.take().map((action) => ({ ...action, id: String(this.sent++) }));
    const { state, events, outcomes } = this.rules.step(session.state, intents);
    session.land(state, events, reasons(outcomes));
  }
}

/** What one visitor keeps when they keep everything. */
export interface Seats {
  readonly coast: Session<CoastView, CoastAction, CoastEvent>;
  readonly reef: Session<ReefView, ReefAction, ReefEvent>;
  readonly sky: Session<SkyView, SkyAction, SkyEvent>;
  readonly leaf: Session<LeafView, LeafAction, LeafEvent>;
}

/** Every world on one device, for one visitor who switches seats. Always labelled as that, never as a partner. */
export class EverySeatHost implements Host {
  private link: LinkState;
  private readonly inputs: Inputs[] = [];
  private sent = 0;

  constructor(
    private readonly seed: string,
    private readonly seats: Seats,
  ) {
    this.link = createLink(seed);
    seats.coast.reset(viewCoast(this.link.coast));
    seats.reef.reset(viewReef(this.link.reef));
    seats.sky.reset(viewSky(this.link.sky));
    seats.leaf.reset(viewLeaf(this.link.leaf));
  }

  advance(milliseconds: number): void {
    const { coast, reef, sky, leaf } = this.seats;
    if (Object.values(this.seats).some(({ paused }) => paused)) return;
    const due = coast.tick(milliseconds);
    reef.elapsed = sky.elapsed = leaf.elapsed = coast.elapsed;
    if (!due) return;
    const named = <Action>(action: Action) => ({ ...action, id: String(this.sent++) });
    const taken = {
      coast: coast.take().map(named),
      reef: reef.take().map(named),
      sky: sky.take().map(named),
      leaf: leaf.take().map(named),
    };
    this.inputs.push(taken);
    const step = stepLink(this.link, taken);
    this.link = step.state;
    if (step.coast) coast.land(viewCoast(step.coast.state), step.coast.events, reasons(step.coast.outcomes));
    if (step.reef) reef.land(viewReef(step.reef.state), step.reef.events, reasons(step.reef.outcomes));
    if (step.sky) sky.land(viewSky(step.sky.state), step.sky.events, reasons(step.sky.outcomes));
    if (step.leaf) leaf.land(viewLeaf(step.leaf.state), step.leaf.events, reasons(step.leaf.outcomes));
  }

  /** One visitor kept every side, so there is nobody else to ask. */
  reveal(): Reveal {
    return reveal({ seed: this.seed, inputs: this.inputs, cutAt: null }, this.link);
  }
}
