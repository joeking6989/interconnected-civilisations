import type { BedName, RouteName } from '@holobiont/rules';
import { createCoast, stepCoast, type CoastState, type CoastStep, type Intent } from './coast';
import { createReef, stepReef, type ReefIntent, type ReefState, type ReefStep } from './reef';
import type { Legacy } from './town';
import { arrivalBeat } from './transfer';

export type Side = 'coast' | 'reef';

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

/**
 * Two worlds and the weather between them. This is the whole exchange: it carries bounded quantities of
 * light, water and soil, and nothing else. Neither world's state holds anything about the other.
 */
export interface LinkState {
  beat: number;
  /** Once cut, a link never reopens. Both worlds carry on alone. */
  open: boolean;
  coast: CoastState;
  reef: ReefState;
  moving: Transfer[];
  sent: number;
}

export interface LinkStep {
  readonly state: LinkState;
  /** Null for a keeper who was away. Their world shelters and does not move. */
  readonly coast: CoastStep | null;
  readonly reef: ReefStep | null;
  readonly sent: readonly Transfer[];
  readonly settled: readonly SettledTransfer[];
}

const LANDS_ON: Record<RouteName, Side> = {
  'reef-rain': 'coast',
  'surface-light': 'reef',
  'river-silt': 'reef',
};

/** What two keepers bring with them when they begin again together. */
export interface Terms {
  readonly season: number;
  readonly legacies: Readonly<Record<Side, Legacy | null>>;
}
export const FIRST_TIME: Terms = { season: 1, legacies: { coast: null, reef: null } };
export const termsOf = ({ coast, reef }: LinkState): Terms => ({
  season: coast.season,
  legacies: { coast: coast.legacy, reef: reef.legacy },
});

export function createLink(seed: string, { season, legacies }: Terms = FIRST_TIME): LinkState {
  return {
    beat: 0,
    open: true,
    coast: createCoast(`${seed}/coast`, { waters: seed, season, legacy: legacies.coast }),
    reef: createReef(`${seed}/reef`, { waters: seed, season, legacy: legacies.reef }),
    moving: [],
    sent: 0,
  };
}

/** Ends the exchange. Anything on its way is lost, and nothing can be sent again. */
export function cutLink(previous: LinkState): { state: LinkState; settled: SettledTransfer[] } {
  return {
    state: { ...previous, open: false, moving: [] },
    settled: previous.moving.map((transfer) => ({ ...transfer, end: 'blocked' as const })),
  };
}

/**
 * Advances both worlds by one shared beat. Pass null for a keeper who is away.
 *
 * A transfer lands on exactly the beat it is due or not at all. Delivering late ones together would turn a dropped
 * connection into a burst that looks like somebody signalling.
 */
export function stepLink(
  previous: LinkState,
  intents: { readonly coast: readonly Intent[] | null; readonly reef: readonly ReefIntent[] | null },
): LinkStep {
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

  const coast = intents.coast && stepCoast(previous.coast, intents.coast, arriving('reef-rain'));
  const reef =
    intents.reef && stepReef(previous.reef, intents.reef, arriving('surface-light'), arriving('river-silt'));

  const outbound = previous.open ? [...(coast?.outbound ?? []), ...(reef?.outbound ?? [])] : [];
  const sent = outbound.map(({ route, place, grains }, i): Transfer => ({
    id: previous.sent + i,
    route,
    place,
    grains,
    sent: beat,
    due: arrivalBeat(route, beat),
  }));
  return {
    state: {
      beat: beat + 1,
      open: previous.open,
      coast: coast?.state ?? previous.coast,
      reef: reef?.state ?? previous.reef,
      moving: [...previous.moving.filter((transfer) => transfer.due > beat), ...sent],
      sent: previous.sent + sent.length,
    },
    coast,
    reef,
    sent,
    settled,
  };
}
