import { tideFamily, type BedName, type RouteName } from '@holobiont/rules';
import { createCoast, stepCoast, type CoastState, type CoastStep, type Intent } from './coast';
import { createReef, stepReef, type ReefIntent, type ReefState, type ReefStep } from './reef';
import { createLeaf, stepLeaf, type LeafIntent, type LeafState, type LeafStep } from './leaf';
import { columnAt, createSky, stepSky, type SkyIntent, type SkyState, type SkyStep } from './sky';
import type { Legacy } from './town';
import { arrivalBeat } from './transfer';

export const SIDES = ['coast', 'reef', 'sky', 'leaf'] as const;
export type Side = (typeof SIDES)[number];

type Sending = Pick<Transfer, 'route' | 'place' | 'grains'>;
type Sides = Record<BedName, number>;
const add = (a: Sides, b: Sides): Sides => ({ west: a.west + b.west, east: a.east + b.east });

/** One grain on its way between worlds. */
export interface Transfer {
  readonly id: number;
  readonly route: RouteName;
  readonly place: BedName;
  readonly grains: number;
  readonly sent: number;
  readonly due: number;
}

export interface SettledTransfer extends Transfer {
  /** Missed: nobody was there on the beat it was due. Blocked: a keeper cut the link while it was on its way. */
  readonly end: 'arrived' | 'missed' | 'blocked';
}

/** How long a night is, which depends on how big a world is. */
export const nightBeats = (side: Side): number =>
  side === 'leaf' ? tideFamily.leaf.beatsPerNight : tideFamily.beatsPerTide;

/** Counts of beats, kept until there are enough to average. */
export interface Glimpse {
  readonly beats: number;
  readonly rain: number;
  readonly light: number;
  readonly drips: number;
  readonly shine: number;
}
const NOTHING_SEEN: Glimpse = { beats: 0, rain: 0, light: 0, drips: 0, shine: 0 };

/**
 * Up to four worlds and the weather between them. This is the whole exchange: it carries bounded quantities of light,
 * water, soil and warmth, and nothing else. No world's state holds anything about another.
 */
export interface LinkState {
  beat: number;
  /** Once cut, a link never reopens. Both worlds carry on alone. */
  open: boolean;
  coast: CoastState;
  reef: ReefState;
  /** Nothing reaches these or leaves them until somebody has begun to keep them. */
  sky: SkyState;
  /** A world on one leaf of the coast's first willow. */
  leaf: LeafState;
  /** What each scale has seen of the other since they last compared. Neither keeper is shown it. */
  glimpse: Glimpse;
  moving: Transfer[];
  sent: number;
}

export interface LinkStep {
  readonly state: LinkState;
  /** Null for a keeper who was away. Their world shelters and does not move. */
  readonly coast: CoastStep | null;
  readonly reef: ReefStep | null;
  readonly sky: SkyStep | null;
  readonly leaf: LeafStep | null;
  readonly sent: readonly Transfer[];
  readonly settled: readonly SettledTransfer[];
}

export const LANDS_ON: Readonly<Record<RouteName, Side>> = {
  'reef-rain': 'coast',
  'cloud-rain': 'coast',
  'surface-light': 'reef',
  'river-silt': 'reef',
  moonlight: 'reef',
  'lamp-warmth': 'sky',
  'vent-warmth': 'sky',
  'bank-rain': 'leaf',
  'bank-light': 'leaf',
  'leaf-drip': 'coast',
  'leaf-glint': 'coast',
};
export const SENT_BY: Readonly<Record<RouteName, Side>> = {
  'surface-light': 'coast',
  'river-silt': 'coast',
  'lamp-warmth': 'coast',
  'reef-rain': 'reef',
  'vent-warmth': 'reef',
  'cloud-rain': 'sky',
  moonlight: 'sky',
  'bank-rain': 'coast',
  'bank-light': 'coast',
  'leaf-drip': 'leaf',
  'leaf-glint': 'leaf',
};

/** What two keepers bring with them when they begin again together. */
export interface Terms {
  readonly season: number;
  readonly legacies: Readonly<Record<Side, Legacy | null>>;
}
export const FIRST_TIME: Terms = { season: 1, legacies: { coast: null, reef: null, sky: null, leaf: null } };
export const termsOf = ({ coast, reef }: LinkState): Terms => ({
  season: coast.season,
  legacies: { coast: coast.legacy, reef: reef.legacy, sky: null, leaf: null },
});

export function createLink(seed: string, { season, legacies }: Terms = FIRST_TIME): LinkState {
  return {
    beat: 0,
    open: true,
    coast: createCoast(`${seed}/coast`, { waters: seed, season, legacy: legacies.coast }),
    reef: createReef(`${seed}/reef`, { waters: seed, season, legacy: legacies.reef }),
    sky: createSky(`${seed}/sky`, { waters: seed, season }),
    leaf: createLeaf(`${seed}/leaf`, { waters: seed, season }),
    glimpse: NOTHING_SEEN,
    moving: [],
    sent: 0,
  };
}

/** Ends the exchange. Anything on its way is lost, and nothing can be sent again. */
export function cutLink(previous: LinkState): { state: LinkState; settled: SettledTransfer[] } {
  return {
    state: { ...previous, open: false, moving: [], glimpse: NOTHING_SEEN },
    settled: previous.moving.map((transfer) => ({ ...transfer, end: 'blocked' as const })),
  };
}

/** What every keeper wants done on one beat, or null for one who is away. */
export interface LinkIntents {
  readonly coast: readonly Intent[] | null;
  readonly reef: readonly ReefIntent[] | null;
  readonly sky?: readonly SkyIntent[] | null;
  readonly leaf?: readonly LeafIntent[] | null;
}

/** Warm water under the raft may be caught on its way up. What the sky catches, the coast never gets as rain. */
function caught({ raft }: SkyState, { route, place }: Sending, id: number): boolean {
  return route === 'reef-rain' && columnAt(raft) === place && id % tideFamily.sky.catchOneIn === 0;
}

/**
 * A leaf and a lighthouse are too different in size to notice each other's moments. Each only ever meets the other as an
 * average over sixteen beats, and all that an average can do is pass on one grain or not.
 *
 * If the willow is felled the leaf goes with it, and nothing passes again until something has grown there. The world on
 * the leaf is not touched: it carries on, with everything in it, for as long as its keeper wants.
 */
function compare(
  glimpse: Glimpse,
  coast: CoastState,
  leaf: LeafStep,
): { glimpse: Glimpse; passed: Sending[] } {
  if (coast.bank.plots[0] !== 'rooted') return { glimpse: NOTHING_SEEN, passed: [] };
  const law = tideFamily.leaf.sampling;
  const { raining, lens } = coast;
  const seen: Glimpse = {
    beats: glimpse.beats + 1,
    rain: glimpse.rain + Number(raining.west > 0 || coast.bank.storming),
    light: glimpse.light + Number(lens.lit && lens.aim.x < 0),
    drips: glimpse.drips + leaf.dripped,
    shine: glimpse.shine + Number(leaf.shining),
  };
  if (seen.beats < law.beats) return { glimpse: seen, passed: [] };
  const grain = (route: RouteName): Sending => ({ route, place: 'west', grains: 1 });
  return {
    glimpse: NOTHING_SEEN,
    passed: [
      ...(seen.rain >= law.rain ? [grain('bank-rain')] : []),
      ...(seen.light >= law.light ? [grain('bank-light')] : []),
      ...(seen.drips >= law.drips ? [grain('leaf-drip')] : []),
      ...(seen.shine >= law.shine ? [grain('leaf-glint')] : []),
    ],
  };
}

/**
 * Advances every world by one shared beat. Pass null for a keeper who is away.
 *
 * A transfer lands on exactly the beat it is due or not at all. Delivering late ones together would turn a dropped
 * connection into a burst that looks like somebody signalling.
 */
export function stepLink(previous: LinkState, intents: LinkIntents): LinkStep {
  const { beat } = previous;
  const due = previous.moving.filter((transfer) => transfer.due <= beat);
  const settled = due.map((transfer): SettledTransfer => {
    return {
      ...transfer,
      end: transfer.due === beat && intents[LANDS_ON[transfer.route]] ? 'arrived' : 'missed',
    };
  });
  const arriving = (by: RouteName): Record<BedName, number> => {
    const total = { west: 0, east: 0 };
    for (const { route, place, grains, end } of settled) {
      if (end === 'arrived' && route === by) total[place] += grains;
    }
    return total;
  };

  const falling = [arriving('cloud-rain'), arriving('leaf-drip')].reduce(add, arriving('reef-rain'));
  const coast =
    intents.coast && stepCoast(previous.coast, intents.coast, falling, arriving('leaf-glint').west);
  const reef =
    intents.reef &&
    stepReef(
      previous.reef,
      intents.reef,
      add(arriving('surface-light'), arriving('moonlight')),
      arriving('river-silt'),
    );
  const sky =
    intents.sky && stepSky(previous.sky, intents.sky, add(arriving('lamp-warmth'), arriving('vent-warmth')));

  const leaf = intents.leaf
    ? stepLeaf(previous.leaf, intents.leaf, {
        rain: arriving('bank-rain').west,
        light: arriving('bank-light').west,
      })
    : null;
  const { glimpse, passed } =
    coast && leaf && previous.open
      ? compare(previous.glimpse, coast.state, leaf)
      : { glimpse: NOTHING_SEEN, passed: [] };
  const kept = sky !== null && sky !== undefined;
  const outbound: Sending[] = previous.open
    ? [...(coast?.outbound ?? []), ...(reef?.outbound ?? []), ...(sky?.outbound ?? []), ...passed].filter(
        ({ route }) => kept || LANDS_ON[route] !== 'sky',
      )
    : [];
  const sent = outbound.map((sending, i): Transfer => {
    const id = previous.sent + i;
    const route = kept && caught(previous.sky, sending, id) ? 'vent-warmth' : sending.route;
    return { ...sending, id, route, sent: beat, due: arrivalBeat(route, beat) };
  });
  return {
    state: {
      beat: beat + 1,
      open: previous.open,
      coast: coast?.state ?? previous.coast,
      reef: reef?.state ?? previous.reef,
      sky: sky?.state ?? previous.sky,
      leaf: leaf?.state ?? previous.leaf,
      glimpse,
      moving: [...previous.moving.filter((transfer) => transfer.due > beat), ...sent],
      sent: previous.sent + sent.length,
    },
    coast,
    reef,
    sky: sky ?? null,
    leaf,
    sent,
    settled,
  };
}
