import { decideLeaf } from '@holobiont/keepers';
import { tideFamily } from '@holobiont/rules';
import { createLeaf, stepLeaf, type LeafState, type LeafStep } from '@holobiont/simulation';

export { decideLeaf };

const law = tideFamily.leaf;
function playUntil(state: LeafState, stop: (state: LeafState, beat: number) => boolean) {
  const steps: LeafStep[] = [];
  for (let beat = 0; !stop(state, beat); beat++) {
    const step = stepLeaf(
      state,
      decideLeaf(state).map((action, i) => ({ ...action, id: `${beat}-${i}` })),
    );
    steps.push(step);
    ({ state } = step);
  }
  return steps;
}
export const playLeaf = (seed: string, nights: number) =>
  playUntil(createLeaf(seed), (_state, beat) => beat >= nights * law.beatsPerNight);
export const playLeafLessons = (seed: string, limit = 4000) =>
  playUntil(createLeaf(seed, { lessons: true }), (state, beat) => state.lesson === null || beat >= limit);
