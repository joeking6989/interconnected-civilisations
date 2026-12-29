import { tideFamily, type Circle, type Point } from '@holobiont/rules';
import {
  balance,
  BOATS,
  createCoast,
  shoals,
  stepCoast,
  type CoastAction,
  type CoastState,
  type CoastStep,
} from '@holobiont/simulation';

const CELL = 40;
const law = tideFamily.coast;

export interface Plan {
  /** Send the scout and spend lamp power on the wreck whenever no boat needs it. */
  readonly scout?: boolean;
  /** Wash the salt off before anything else. */
  readonly washFirst?: boolean;
  /** Leave the ferry to find its own way. */
  readonly skipFerry?: boolean;
  /** Never touch the lamp. */
  readonly dark?: boolean;
  /** Use one beam setting only. */
  readonly only?: 'narrow' | 'broad';
}

const clear = (point: Point, rocks: readonly Circle[], margin: number) =>
  rocks.every((rock) => Math.hypot(point.x - rock.x, point.y - rock.y) > rock.r + margin);

function clearLine(from: Point, to: Point, rocks: readonly Circle[], margin: number): boolean {
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 10);
  return Array.from({ length: steps + 1 }, (_, i) => ({
    x: from.x + ((to.x - from.x) * i) / Math.max(1, steps),
    y: from.y + ((to.y - from.y) * i) / Math.max(1, steps),
  })).every((point) => clear(point, rocks, margin));
}

/** Breadth-first route from the harbour mouth back to the boat, over water a careful sailor would use. */
function route(from: Point, rocks: readonly Circle[]): Point[] {
  const key = (p: Point) => `${p.x},${p.y}`;
  const start = { x: Math.round(from.x / CELL) * CELL, y: Math.round(from.y / CELL) * CELL };
  const goal = { x: 0, y: 160 };
  const cameFrom = new Map<string, Point | null>([[key(goal), null]]);
  const queue: Point[] = [goal];
  for (const cell of queue) {
    if (key(cell) === key(start)) break;
    for (const [dx, dy] of [
      [0, 1],
      [1, 0],
      [-1, 0],
      [1, 1],
      [-1, 1],
      [0, -1],
      [1, -1],
      [-1, -1],
    ] as const) {
      const next = { x: cell.x + dx * CELL, y: cell.y + dy * CELL };
      if (Math.abs(next.x) > 600 || next.y < 120 || next.y > 1160 || cameFrom.has(key(next))) continue;
      if (!clear(next, rocks, 22) && key(next) !== key(start)) continue;
      cameFrom.set(key(next), cell);
      queue.push(next);
    }
  }
  const path: Point[] = [];
  for (let at = cameFrom.get(key(start)); at; at = cameFrom.get(key(at))) path.push(at);
  return path;
}

/** Plays the coast using only what a keeper can see on screen: boat, rocks, lamp, heat, cistern. */
export function decide(state: CoastState, plan: Plan = {}): CoastAction[] {
  const actions: CoastAction[] = [];
  const water = balance(state.ledger, 'water', 'cistern');
  const thirsty = balance(state.ledger, 'water', 'terraces') < law.terraceWater && !state.asleep.terraces;
  if (plan.washFirst && state.lens.salt > 0 && water >= law.lens.clearSaltWater) {
    actions.push({ kind: 'wash-lens' });
  } else if (thirsty && water >= law.terraceWater) {
    actions.push({ kind: 'water-terraces' });
  }
  const sleeping = (['quay', 'lofts', 'terraces'] as const).find((name) => state.asleep[name]);
  if (sleeping && balance(state.ledger, 'timber', 'yard') > 0) {
    actions.push({ kind: 'repair', district: sleeping });
  }
  if (plan.dark) return actions;

  const { scout } = state;
  const boat = BOATS.map((name) => state.boats[name]).find(
    ({ status }, i) => (status === 'underway' || status === 'grounded') && !(plan.skipFerry && i === 1),
  );
  if (boat) {
    let aim: Point = boat;
    if (boat.status === 'underway') {
      const rocks = shoals(state);
      const reachable = route(boat, rocks).filter(
        (p) => Math.hypot(p.x - boat.x, p.y - boat.y) <= 170 && clearLine(boat, p, rocks, 16),
      );
      aim = reachable.at(-1) ?? { x: boat.x, y: boat.y - 30 };
    }
    const inBroad = Math.hypot(aim.x, aim.y) < law.lens.broad.reach;
    const mode = plan.only ?? (inBroad ? 'broad' : 'narrow');
    actions.push({ kind: 'beam', aim: { x: Math.round(aim.x), y: Math.round(aim.y) }, mode });
  } else if (plan.scout) {
    if (scout.status === 'home') actions.push({ kind: 'send-scout' });
    if (scout.status !== 'done') {
      actions.push({ kind: 'beam', aim: { x: law.wreck.x, y: law.wreck.y }, mode: 'narrow' });
    }
  }
  return actions;
}

/** Plays whole tides and returns every step. */
export function play(seed: string, tides: number, plan: Plan = {}): CoastStep[] {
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
