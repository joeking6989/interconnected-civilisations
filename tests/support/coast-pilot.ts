import { decideCoast, type CoastPlan } from '@holobiont/keepers';
import { tideFamily } from '@holobiont/rules';
import { createCoast, stepCoast, type CoastStep } from '@holobiont/simulation';

export const decide = decideCoast;

/** Plays whole tides and returns every step. */
export function play(seed: string, tides: number, plan: CoastPlan = {}): CoastStep[] {
  const steps: CoastStep[] = [];
  let state = createCoast(seed);
  for (let beat = 0; beat < tides * tideFamily.beatsPerTide; beat++) {
    const step = stepCoast(
      state,
      decide(state, plan).map((action, i) => ({ ...action, id: `${beat}-${i}` })),
    );
    steps.push(step);
    state = step.state;
  }
  return steps;
}

/** Plays the lessons through and stops once every mechanic is in play. */
export function playLessons(seed: string, plan: CoastPlan = {}, limit = 4000): CoastStep[] {
  const steps: CoastStep[] = [];
  let state = createCoast(seed, { lessons: true });
  for (let beat = 0; beat < limit && state.lesson !== null; beat++) {
    const step = stepCoast(
      state,
      decide(state, plan).map((action, i) => ({ ...action, id: `${beat}-${i}` })),
    );
    steps.push(step);
    state = step.state;
  }
  return steps;
}
