import { tideFamily } from '@holobiont/rules';
import { BEDS, type CoastView, type LeafView, type ReefView, type SkyView } from '@holobiont/simulation';

/** The two places each keeper can see weather over, west then east. */
export const PLACES = BEDS;

/** One beat, as one keeper's own instruments showed it. Nothing here says where any weather came from. */
export interface Sighting {
  readonly beat: number;
  readonly tideBeat: number;
  /** Whether rain, or light, was falling on each place. */
  readonly seen: readonly [boolean, boolean];
  /** Whether this keeper lit deep water, or pushed warm water up a vent. */
  readonly sent: boolean;
  /** Nobody is in trouble, so there is time to read. */
  readonly calm: boolean;
}

const within = (at: { x: number; y: number }, place: { x: number; y: number; r: number }) =>
  Math.hypot(at.x - place.x, at.y - place.y) <= place.r;

export function watchCoast(state: CoastView): Sighting {
  const { lens, raining, boats, beat, tideBeat } = state;
  const { beds } = tideFamily.coast;
  return {
    beat,
    tideBeat,
    seen: [raining.west > 0, raining.east > 0],
    sent: lens.lit && PLACES.some((place) => within(lens.aim, beds[place])),
    calm: !lens.tooHot && Object.values(boats).every(({ status }) => status !== 'grounded'),
  };
}

export function watchReef(state: ReefView): Sighting {
  const { shining, current, clog, diver, asleep, beat, tideBeat } = state;
  const { chimneys, spring } = tideFamily.reef;
  return {
    beat,
    tideBeat,
    seen: [shining.west > 0, shining.east > 0],
    sent:
      current !== null &&
      clog < spring.clogMax &&
      PLACES.some((place) => within(current.to, chimneys[place])),
    calm: diver.status !== 'working' && !asleep.nursery && !asleep.hall,
  };
}

export function watchSky(state: SkyView): Sighting {
  const { warm, falling, parted, struck, beat, tideBeat } = state;
  return {
    beat,
    tideBeat,
    seen: [warm.west > 0, warm.east > 0],
    sent: falling !== null || parted !== null,
    calm: !struck,
  };
}

/** On a leaf the two kinds of weather are wet and bright, and what it sends is the shine of the drops lying on it. */
export function watchLeaf(state: LeafView): Sighting {
  const { rained, sunlit, drops, beat, tideBeat } = state;
  return {
    beat,
    tideBeat,
    seen: [rained > 0, sunlit > 0],
    sent: drops.length >= tideFamily.leaf.shinesAt,
    calm: true,
  };
}
