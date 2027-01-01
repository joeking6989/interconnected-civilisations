import { tideFamily, type GardenName, type Point } from '@holobiont/rules';
import {
  balance,
  createSky,
  GARDENS,
  isGrowing,
  isNeeded,
  layerAt,
  skyInPlay,
  stepSky,
  type SkyAction,
  type SkyState,
  type SkyStep,
  type SkyView,
} from '@holobiont/simulation';

const law = tideFamily.sky;
const layerHeight = law.ceiling / law.layers;

export interface SkyPlan {
  /** Never burn. */
  readonly idle?: boolean;
  /** Go for the high garden once the others are done. */
  readonly high?: boolean;
}

/** The height to make for: the garden's own if its wind would carry the raft there, and a layer that blows back if not. */
function heightFor({ raft, winds, thunder, parted }: SkyView, garden: Point): number {
  const away = garden.x - raft.x;
  const good = (layer: number) => Math.sign(winds[layer] ?? 0) === Math.sign(away);
  const home = layerAt(garden.y);
  if (Math.abs(away) < 70 || good(home)) return garden.y;
  const near = [home - 1, home + 1].filter((layer) => layer >= 0 && layer < law.layers && good(layer));
  const clear = (layer: number) => {
    const y = (layer + 0.5) * layerHeight;
    return parted || Math.abs(y - thunder.y) > thunder.r || Math.sign(thunder.x) !== Math.sign(raft.x);
  };
  const layer = near.find(clear) ?? near[0] ?? home;
  return (layer + 0.5) * layerHeight;
}

/** Plays the sky using only what a keeper can see on screen. */
export function decideSky(state: SkyView, plan: SkyPlan = {}): SkyAction[] {
  if (plan.idle) return [];
  const { raft, ledger } = state;
  const water = (name: GardenName) => balance(ledger, 'water', name);
  const wanting = GARDENS.filter(
    (garden) =>
      isGrowing(state, garden) && (isNeeded(state, garden) || plan.high) && water(garden) < law.gardenWater,
  );
  const actions: SkyAction[] = [];
  const tank = balance(ledger, 'water', 'tank');
  const done = wanting.length === 0;
  const showing = state.lesson !== null && skyInPlay(state, 'ballast') && !skyInPlay(state, 'clouds');
  if (done && showing && tank >= law.ballast && !state.falling) actions.push({ kind: 'drop-water' });
  if (done && !showing) return actions;
  const [next] = [...wanting].sort(
    (a, b) =>
      Number(isNeeded(state, b)) - Number(isNeeded(state, a)) ||
      Math.abs(law.gardens[a].x - raft.x) - Math.abs(law.gardens[b].x - raft.x),
  );
  const dry = tank < (next ? law.gardenWater - water(next) : law.ballast);
  const target = dry ? law.tank.cloudTop / 2 : next ? heightFor(state, law.gardens[next]) : raft.y;
  // Aim a little ahead, because the raft keeps moving after the fire goes out.
  if (raft.y + raft.rise * 3 < target) actions.push({ kind: 'burn' });
  return actions;
}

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
