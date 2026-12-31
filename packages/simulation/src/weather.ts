import { tideFamily, type BedName, type TideName } from '@holobiont/rules';
import { stream } from './rng';

/** Grains of natural rain on each beat of a tide. Depends on the seed and tide number only. */
export function naturalRain(seed: string, tide: number): number[] {
  const { naturalRain: law, beatsPerTide } = tideFamily;
  const draw = stream(seed, `rain/${tide}`);
  const beats = new Array<number>(beatsPerTide).fill(0);
  const showers = draw(...law.showers);
  for (let shower = 0; shower < showers; shower++) {
    const length = draw(...law.beatsEach);
    const start = draw(0, beatsPerTide - length);
    beats.fill(law.grainsPerBeat, start, start + length);
  }
  return beats;
}

/** Sideways push on drifting boats, per beat. Holds steady for a while, then changes. */
export function wind(seed: string, tide: number, tideBeat: number): number {
  const { windMax, windHoldBeats } = tideFamily.coast.boat;
  return stream(seed, `wind/${tide}/${Math.floor(tideBeat / windHoldBeats)}`)(-windMax, windMax);
}

/** The beat a tide's storm breaks. Depends on the seed and tide number only. */
export function stormStart(seed: string, tide: number): number {
  return stream(seed, `storm/${tide}`)(...tideFamily.bank.stormStartsWithin);
}

/** The first tide is always clear water. Every later one has a silted channel, drawn once from the seed. */
export function tideName(seed: string, tide: number): TideName {
  if (tide === 0) return 'first';
  return stream(seed, `tide/${tide}`)(0, 1) === 0 ? 'silted-west' : 'silted-east';
}

/** Which beats of a tide bring a grain of natural light to a bed. Depends on the seed and tide number only. */
export function naturalLight(seed: string, tide: number, bed: BedName): ReadonlySet<number> {
  const { naturalLightUnitsPerBed, lightFallsWithinBeats } = tideFamily.reef;
  const grains = naturalLightUnitsPerBed * tideFamily.grainsPerUnit;
  const spacing = Math.floor(lightFallsWithinBeats / grains);
  const draw = stream(seed, `light/${tide}/${bed}`);
  return new Set(Array.from({ length: grains }, (_, i) => i * spacing + draw(0, spacing - 1)));
}

/** Sideways drift of loose bubbles, per beat. */
export function sway(seed: string, tide: number, tideBeat: number): number {
  const { swayMax, swayHoldBeats } = tideFamily.reef.bubble;
  return stream(seed, `sway/${tide}/${Math.floor(tideBeat / swayHoldBeats)}`)(-swayMax, swayMax);
}
