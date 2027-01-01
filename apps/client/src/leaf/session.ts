import { tideFamily, type Point } from '@holobiont/rules';
import type { LeafAction, LeafEvent, LeafView } from '@holobiont/simulation';
import { Session, type Touch } from '../session';

const MOST = tideFamily.leaf.roll.leanMost;
/** How far a finger moves, in the leaf's own units, for each step of lean. */
const STEP = 55;

/** Press anywhere and drag: the leaf leans the way the finger has gone, and levels out when it is let go. */
export class LeafSession extends Session<LeafView, LeafAction, LeafEvent> {
  readonly able = true;

  protected hand(touch: Touch): LeafAction {
    return { kind: 'lean', ...leanOf(touch) };
  }

  protected acted({ lean }: LeafView): boolean {
    return lean.x !== 0 || lean.y !== 0;
  }

  /** The lean being asked for now, before the beat lands. */
  get drawn(): Point {
    return this.touch ? leanOf(this.touch) : { x: 0, y: 0 };
  }
}

function leanOf({ from, to }: Touch): Point {
  const step = (gone: number) => Math.max(-MOST, Math.min(MOST, Math.round(gone / STEP))) || 0;
  return { x: step(to.x - from.x), y: step(to.y - from.y) };
}
