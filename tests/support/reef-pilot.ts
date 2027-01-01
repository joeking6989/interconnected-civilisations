import { decideReef, type ReefPlan } from '@holobiont/keepers';
import { tideFamily } from '@holobiont/rules';
import { createReef, stepReef, type ReefState, type ReefStep } from '@holobiont/simulation';

export { decideReef, type ReefPlan };

function playUntil(
  state: ReefState,
  plan: ReefPlan,
  stop: (state: ReefState, beat: number) => boolean,
): ReefStep[] {
  const steps: ReefStep[] = [];
  for (let beat = 0; !stop(state, beat); beat++) {
    const step = stepReef(
      state,
      decideReef(state, plan).map((action, i) => ({ ...action, id: `${beat}-${i}` })),
    );
    steps.push(step);
    state = step.state;
  }
  return steps;
}

export const playReef = (seed: string, tides: number, plan: ReefPlan = {}, waters = seed) =>
  playUntil(createReef(seed, { waters }), plan, (_state, beat) => beat >= tides * tideFamily.beatsPerTide);

export const playReefLessons = (seed: string, plan: ReefPlan = {}, limit = 4000) =>
  playUntil(
    createReef(seed, { lessons: true }),
    plan,
    (state, beat) => state.lesson === null || beat >= limit,
  );
