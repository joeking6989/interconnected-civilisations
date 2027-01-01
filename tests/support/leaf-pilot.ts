import { tideFamily, type BudName, type Circle } from '@holobiont/rules';
import {
  balance,
  BUDS,
  createLeaf,
  halfWidth,
  isBudding,
  leafInPlay,
  stepLeaf,
  type Drop,
  type LeafAction,
  type LeafState,
  type LeafStep,
  type LeafView,
} from '@holobiont/simulation';

const law = tideFamily.leaf;
const MOST = law.roll.leanMost;
const LEANS = Array.from({ length: 2 * MOST + 1 }, (_, i) => i - MOST);
/** Beats it thinks ahead. */
const AHEAD = 7;

/** Where a drop would be after leaning one way for a while, or null if it would be lost. */
function ahead({ holes }: LeafView, drop: Drop, lean: { x: number; y: number }, bud: Circle) {
  const { push, slipTenths, fastest } = law.roll;
  const next = (v: number, n: number) =>
    Math.max(-fastest, Math.min(fastest, Math.trunc((v * slipTenths) / 10) + n * push));
  let { x, y, vx, vy } = drop;
  let best = Infinity;
  for (let beat = 0; beat < AHEAD; beat++) {
    [vx, vy] = [next(vx, lean.x), next(vy, lean.y)];
    [x, y] = [x + vx, y + vy];
    best = Math.min(best, Math.hypot(bud.x - x, bud.y - y) + beat * 4);
    if (best < bud.r) return best;
    if (y < law.blade.stem || y > law.blade.tip || Math.abs(x) > halfWidth(y) - 12) return null;
    if (holes.some((hole) => Math.hypot(hole.x - x, hole.y - y) < hole.r + 12)) return null;
  }
  return best;
}

/** Plays the leaf using only what a keeper can see on screen: it looks after one drop and lets the others take their chance. */
export function decideLeaf(state: LeafView): LeafAction[] {
  const thirsty = BUDS.filter(
    (bud: BudName) => isBudding(state, bud) && balance(state.ledger, 'water', bud) < law.budWater,
  );
  const pairs = state.drops.flatMap((drop) =>
    thirsty.map((bud) => ({
      drop,
      bud: law.buds[bud],
      gap: Math.hypot(law.buds[bud].x - drop.x, law.buds[bud].y - drop.y),
    })),
  );
  const plans = pairs.flatMap(({ drop, bud, gap }) =>
    LEANS.flatMap((x) => LEANS.map((y) => ({ x, y }))).flatMap((lean) => {
      const reached = ahead(state, drop, lean, bud);
      // A drop with no safe way on is left where it is, and another one gets the attention.
      return reached !== null && reached < gap ? [{ lean, score: reached }] : [];
    }),
  );
  const lean = plans.sort((a, b) => a.score - b.score)[0]?.lean ?? { x: 0, y: 0 };
  const curl =
    leafInPlay(state, 'curl') && !state.curled && balance(state.ledger, 'light', 'store') >= law.curl.light;
  return [{ kind: 'lean', ...lean }, ...(curl ? [{ kind: 'curl' as const }] : [])];
}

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
