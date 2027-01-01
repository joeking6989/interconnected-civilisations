import source from '../../../rules/tide-family-v1.json';
import { tideFamilySchema, type TideFamily } from './schema';

export {
  MECHANICS,
  REEF_MECHANICS,
  SKY_MECHANICS,
  LEAF_MECHANICS,
  tideFamilySchema,
  type TideFamily,
} from './schema';

export type TideName = keyof TideFamily['tides'];
export type BedName = keyof TideFamily['coast']['beds'];
export type BoatName = keyof TideFamily['coast']['boats'];
export type Mechanic = TideFamily['lessons']['nights'][number]['uses'][number];
export type LessonName = TideFamily['lessons']['nights'][number]['name'];
export type HomeName = keyof TideFamily['reef']['homes'];
export type ReefMechanic = TideFamily['reef']['lessons'][number]['uses'][number];
export type ReefLessonName = TideFamily['reef']['lessons'][number]['name'];
export type GardenName = keyof TideFamily['sky']['gardens'];
export type SkyMechanic = TideFamily['sky']['lessons'][number]['uses'][number];
export type SkyLessonName = TideFamily['sky']['lessons'][number]['name'];
export type BudName = keyof TideFamily['leaf']['buds'];
export type LeafMechanic = TideFamily['leaf']['lessons'][number]['uses'][number];
export type LeafLessonName = TideFamily['leaf']['lessons'][number]['name'];
export type RouteName = keyof TideFamily['routes'];
/** Routes a keeper opens by hand, in holds of a few beats. */
export type HeldRoute = Extract<RouteName, 'surface-light' | 'reef-rain'>;
export type UnitName = keyof TideFamily['units'];
export type Point = TideFamily['coast']['lighthouse'];
export type Circle = TideFamily['coast']['harbour'];

/** SHA-256 of rules/tide-family-v1.json. A test fails if the file changes without this changing too. */
export const TIDE_FAMILY_HASH = 'c9722e2f2ac240671a78ee59a096db5d06d9f0f4426578a5db171b58c87c36aa';

export const tideFamily: TideFamily = tideFamilySchema.parse(source);
