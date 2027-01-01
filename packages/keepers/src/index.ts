import type {
  CoastAction,
  CoastView,
  LeafAction,
  LeafView,
  ReefAction,
  ReefView,
  Side,
  SkyAction,
  SkyView,
} from '@holobiont/simulation';
import { decideCoast } from './coast';
import { decideLeaf } from './leaf';
import { decideReef } from './reef';
import { decideSky } from './sky';
import { tendTown } from './town';

export { decideCoast, type CoastPlan } from './coast';
export { decideLeaf } from './leaf';
export { decideReef, type ReefPlan } from './reef';
export { decideSky, type SkyPlan } from './sky';
export { tendTown } from './town';

/**
 * Keepers that are machines. Each is given exactly what a person in its seat would be shown, and answers with the same
 * actions a person could press. They follow fixed rules, do not learn, and never stand in for a person without saying so.
 */
export const MACHINES = {
  coast: (view: CoastView): CoastAction[] => [
    ...decideCoast(view, { scout: true, reeds: true }),
    ...tendTown(view),
  ],
  reef: (view: ReefView): ReefAction[] => [
    ...decideReef(view, { dive: true, rescue: true }),
    ...tendTown(view),
  ],
  sky: (view: SkyView): SkyAction[] => decideSky(view, { high: true }),
  leaf: (view: LeafView): LeafAction[] => decideLeaf(view),
} as const satisfies Record<Side, unknown>;
