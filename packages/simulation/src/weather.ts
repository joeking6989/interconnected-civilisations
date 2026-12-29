import { tideFamily, type TideName } from '@holobiont/rules';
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

/** The first tide is always clear water. Every later one has a silted channel, drawn once from the seed. */
export function tideName(seed: string, tide: number): TideName {
  if (tide === 0) return 'first';
  return stream(seed, `tide/${tide}`)(0, 1) === 0 ? 'silted-west' : 'silted-east';
}
