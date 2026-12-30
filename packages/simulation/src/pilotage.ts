import type { Circle, Point } from '@holobiont/rules';

const CELL = 40;
const STEPS = [
  [0, 1],
  [1, 0],
  [-1, 0],
  [1, 1],
  [-1, 1],
  [0, -1],
  [1, -1],
  [-1, -1],
] as const;

const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const clearOf = (point: Point, rocks: readonly Circle[], margin: number) =>
  rocks.every((rock) => gap(point, rock) > rock.r + margin);

/** Whether a boat could sail straight from one point to the other without touching a rock. */
export function clearWater(from: Point, to: Point, rocks: readonly Circle[], margin: number): boolean {
  const steps = Math.max(1, Math.ceil(gap(from, to) / 10));
  return Array.from({ length: steps + 1 }, (_, i) => ({
    x: from.x + ((to.x - from.x) * i) / steps,
    y: from.y + ((to.y - from.y) * i) / steps,
  })).every((point) => clearOf(point, rocks, margin));
}

/** Cell by cell from a boat to the harbour mouth, over water a careful sailor would use. */
export function safeRoute(from: Point, rocks: readonly Circle[]): Point[] {
  const key = (p: Point) => `${p.x},${p.y}`;
  const start = { x: Math.round(from.x / CELL) * CELL, y: Math.round(from.y / CELL) * CELL };
  const goal = { x: 0, y: 160 };
  const cameFrom = new Map<string, Point | null>([[key(goal), null]]);
  const queue: Point[] = [goal];
  for (const cell of queue) {
    if (key(cell) === key(start)) break;
    for (const [dx, dy] of STEPS) {
      const next = { x: cell.x + dx * CELL, y: cell.y + dy * CELL };
      if (Math.abs(next.x) > 600 || next.y < 120 || next.y > 1160 || cameFrom.has(key(next))) continue;
      if (!clearOf(next, rocks, 22) && key(next) !== key(start)) continue;
      cameFrom.set(key(next), cell);
      queue.push(next);
    }
  }
  const path: Point[] = [];
  for (let at = cameFrom.get(key(start)); at; at = cameFrom.get(key(at))) path.push(at);
  return path;
}

/** The furthest point on the route a boat can be sent to in one straight, safe line. */
export function nextLight(from: Point, rocks: readonly Circle[], reach = 170): Point {
  const ahead = safeRoute(from, rocks).filter(
    (point) => gap(point, from) <= reach && clearWater(from, point, rocks, 16),
  );
  return ahead.at(-1) ?? { x: from.x, y: from.y - 30 };
}
