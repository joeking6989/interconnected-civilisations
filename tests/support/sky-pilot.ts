import { decideSky, type SkyPlan } from '@holobiont/keepers';
import { tideFamily } from '@holobiont/rules';
import { createSky, stepSky, type SkyState, type SkyStep } from '@holobiont/simulation';

export { decideSky };

function playUntil(state: SkyState, plan: SkyPlan, stop: (state: SkyState, beat: number) => boolean) {
  const steps: SkyStep[] = [];
  for (let beat = 0; !stop(state, beat); beat++) {
    const step = stepSky(
      state,
      decideSky(state, plan).map((action, i) => ({ ...action, id: `${beat}-${i}` })),
    );
    steps.push(step);
    ({ state } = step);
  }
  return steps;
}

export const playSky = (seed: string, tides: number, plan: SkyPlan = {}) =>
  playUntil(createSky(seed), plan, (_state, beat) => beat >= tides * tideFamily.beatsPerTide);
export const playSkyLessons = (seed: string, limit = 4000) =>
  playUntil(createSky(seed, { lessons: true }), {}, (state, beat) => state.lesson === null || beat >= limit);
