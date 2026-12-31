import type { Circle, Point } from '@holobiont/rules';

/** Whole-number geometry, so every device agrees on where things are. */
export const distance = (a: Point, b: Point): number =>
  Math.round(Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2));

export const inside = (point: Point, circle: Circle, margin = 0): boolean =>
  distance(point, circle) <= circle.r + margin;

/** The point `length` along the way from one place to another. */
export function towards(from: Point, to: Point, length: number): Point {
  const gap = distance(from, to);
  if (gap <= length) return { x: to.x, y: to.y };
  return {
    x: from.x + Math.trunc(((to.x - from.x) * length) / gap),
    y: from.y + Math.trunc(((to.y - from.y) * length) / gap),
  };
}
