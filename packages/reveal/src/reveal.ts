import { tideFamily, type BedName, type RouteName } from '@holobiont/rules';
import {
  balance,
  BEDS,
  BUDS,
  canonical,
  createLink,
  nightBeats,
  cutLink,
  HOMES,
  LANDS_ON,
  SENT_BY,
  stepLink,
  type Intent,
  type LeafIntent,
  type LinkState,
  type ReefIntent,
  type SettledTransfer,
  type SkyIntent,
  type Side,
  type Terms,
} from '@holobiont/simulation';

/** What both keepers did on one beat, or null for one who was away. */
export interface Inputs {
  readonly coast: readonly Intent[] | null;
  readonly reef: readonly ReefIntent[] | null;
  readonly sky?: readonly SkyIntent[] | null;
  readonly leaf?: readonly LeafIntent[] | null;
}

/** Everything needed to play a pair again exactly as it happened. */
export interface Recording {
  readonly seed: string;
  /** What the pair began with. Left out for a first season. */
  readonly terms?: Terms;
  readonly inputs: readonly Inputs[];
  /** The beat on which somebody stopped sharing, if anybody did. */
  readonly cutAt: number | null;
}

/** An unbroken run of one thing passing between the worlds. */
export interface Passage {
  readonly route: RouteName;
  readonly place: BedName;
  /** First beat it was sent, and the beat it began to land. */
  readonly sent: number;
  readonly due: number;
  readonly last: number;
  /** Beats on which something was really sent, leaving out any rests, and how many of those landed. */
  readonly beats: number;
  readonly arrived: number;
  /** The clock on the sender's own wall, as [night, beat of the tide]. */
  readonly clock: readonly [number, number];
}

export type Gauge =
  'barrel' | 'farm' | 'bank' | 'west-light' | 'east-light' | 'air' | 'warmth' | 'oil' | 'buds' | 'sugar';
/** The same night played twice, with one passage taken out of the second. */
export interface Difference {
  readonly passage: number;
  readonly side: Side;
  readonly changed: readonly { readonly gauge: Gauge; readonly with: number; readonly without: number }[];
}

export interface Reveal {
  readonly beats: number;
  /** Whether playing it again gave exactly the worlds that were saved. If not, nothing else here should be believed. */
  readonly exact: boolean;
  readonly passages: readonly Passage[];
  readonly differences: readonly Difference[];
}

/** Passages closer together than this are one, because a hand has to rest between holds. */
const SAME_PASSAGE = 3;
const PASSAGES_KEPT = 60;
const DIFFERENCES_KEPT = 8;

type Log = { readonly transfer: SettledTransfer; readonly clock: readonly [number, number] }[];

/** One beat of a replay. `without` names transfers that are taken away before they can land. */
function again(state: LinkState, { inputs, cutAt }: Recording, without: ReadonlySet<number>) {
  const from = state.beat === cutAt ? cutLink(state) : { state, settled: [] };
  const step = stepLink(from.state, inputs[state.beat] ?? { coast: null, reef: null });
  const moving = step.state.moving.filter(({ id }) => !without.has(id));
  return { state: { ...step.state, moving }, sent: step.sent, settled: [...from.settled, ...step.settled] };
}

const NOTHING_TAKEN: ReadonlySet<number> = new Set();

/** What each world's instruments say about how the night is going, in whole grains or plots. */
function gauges({ coast, reef, sky, leaf }: LinkState, side: Side): Partial<Record<Gauge, number>> {
  if (side === 'coast') {
    return {
      oil: balance(coast.ledger, 'light', 'lamp'),
      barrel: balance(coast.ledger, 'water', 'cistern'),
      farm: balance(coast.ledger, 'water', 'terraces'),
      bank: coast.bank.plots.filter((plot) => plot !== 'bare').length,
    };
  }
  if (side === 'sky') return { warmth: balance(sky.ledger, 'heat', 'store') };
  if (side === 'leaf') {
    return {
      buds: BUDS.reduce((sum, bud) => sum + balance(leaf.ledger, 'water', bud), 0),
      sugar: balance(leaf.ledger, 'light', 'store'),
    };
  }
  const usable = (bed: BedName) => reef.lit[bed].landed - reef.lit[bed].blocked;
  const inBubbles = reef.bubbles.length * tideFamily.reef.bubble.grains;
  const homes = [...HOMES, ...BEDS.map((bed) => `kelp-${bed}`)];
  const air = homes.reduce((sum, home) => sum + balance(reef.ledger, 'oxygen', home), inBubbles);
  return { 'west-light': usable('west'), 'east-light': usable('east'), air };
}

/** Joins single grains into the passages a person would recognise. */
function passagesOf(log: Log): { passage: Passage; ids: Set<number> }[] {
  const found: { passage: Passage; ids: Set<number> }[] = [];
  for (const { transfer, clock } of log) {
    const { id, route, place, sent, due, end } = transfer;
    const arrived = Number(end === 'arrived');
    const open = found.findLast(({ passage }) => passage.route === route && passage.place === place);
    if (open && sent - open.passage.last <= SAME_PASSAGE) {
      const { beats, arrived: before } = open.passage;
      open.passage = { ...open.passage, last: sent, beats: beats + 1, arrived: before + arrived };
      open.ids.add(id);
    } else
      found.push({
        passage: { route, place, sent, due, last: sent, beats: 1, arrived, clock },
        ids: new Set([id]),
      });
  }
  return found;
}

/** Plays from just before a passage landed to the end of that night, and reads the receiver's gauges. */
function outcome(start: LinkState, recording: Recording, side: Side, without: ReadonlySet<number>) {
  let state: LinkState = { ...start, moving: start.moving.filter(({ id }) => !without.has(id)) };
  while (state.beat < recording.inputs.length && state[side].tideBeat < nightBeats(side) - 1) {
    ({ state } = again(state, recording, without));
  }
  return gauges(state, side);
}

/**
 * Plays a pair again from its recorded inputs, lists everything that passed between the two worlds, and shows what the
 * last few passages changed by playing the same night without them. The hands and the weather stay exactly the same.
 */
export function reveal(recording: Recording, saved: LinkState): Reveal {
  const log: Log = [];
  const clocks = new Map<number, readonly [number, number]>();
  const wanted = new Map<number, LinkState>();
  let state = createLink(recording.seed, recording.terms);
  while (state.beat < recording.inputs.length) {
    const before = state;
    const step = again(before, recording, NOTHING_TAKEN);
    for (const { id, route } of step.sent) {
      const sender = before[SENT_BY[route]];
      clocks.set(id, [sender.nights + 1, sender.tideBeat]);
    }
    if (step.sent.length > 0) wanted.set(before.beat, before);
    for (const transfer of step.settled) log.push({ transfer, clock: clocks.get(transfer.id) ?? [0, 0] });
    ({ state } = step);
  }
  if (state.beat === recording.cutAt) {
    const cut = cutLink(state);
    for (const transfer of cut.settled) log.push({ transfer, clock: clocks.get(transfer.id) ?? [0, 0] });
    ({ state } = cut);
  }
  log.sort((a, b) => a.transfer.id - b.transfer.id);
  const found = passagesOf(log).slice(-PASSAGES_KEPT);

  const differences = found
    .map(({ passage, ids }, index) => ({ passage, ids, index }))
    .filter(({ passage }) => passage.arrived > 0)
    .slice(-DIFFERENCES_KEPT)
    .map(({ passage, ids, index }): Difference => {
      const side = LANDS_ON[passage.route];
      const start = wanted.get(passage.sent) as LinkState;
      const [real, imagined] = [
        outcome(start, recording, side, NOTHING_TAKEN),
        outcome(start, recording, side, ids),
      ];
      const changed = (Object.keys(real) as Gauge[])
        .map((gauge) => ({ gauge, with: real[gauge] ?? 0, without: imagined[gauge] ?? 0 }))
        .filter((one) => one.with !== one.without);
      return { passage: index, side, changed };
    });
  return {
    beats: state.beat,
    exact: canonical(plain(state)) === canonical(plain(saved)),
    passages: found.map(({ passage }) => passage),
    differences,
  };
}

/** Old answers to button presses are kept beside a saved world and not in it, so they are left out of the match. */
const plain = ({ coast, reef, sky, leaf, ...rest }: LinkState) => ({
  ...rest,
  coast: { ...coast, outcomes: {} },
  reef: { ...reef, outcomes: {} },
  sky: { ...sky, outcomes: {} },
  leaf: { ...leaf, outcomes: {} },
});
