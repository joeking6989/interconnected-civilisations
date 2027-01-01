import source from '../../../rules/tide-family-v1.json';
import { tideFamilySchema, type TideFamily } from './schema';

export { MECHANICS, REEF_MECHANICS, tideFamilySchema, type TideFamily } from './schema';

export type TideName = keyof TideFamily['tides'];
export type BedName = keyof TideFamily['coast']['beds'];
export type BoatName = keyof TideFamily['coast']['boats'];
export type Mechanic = TideFamily['lessons']['nights'][number]['uses'][number];
export type LessonName = TideFamily['lessons']['nights'][number]['name'];
export type HomeName = keyof TideFamily['reef']['homes'];
export type ReefMechanic = TideFamily['reef']['lessons'][number]['uses'][number];
export type ReefLessonName = TideFamily['reef']['lessons'][number]['name'];
export type RouteName = keyof TideFamily['routes'];
/** Routes a keeper opens by hand, in holds of a few beats. */
export type HeldRoute = Exclude<RouteName, 'river-silt'>;
export type UnitName = keyof TideFamily['units'];
export type Point = TideFamily['coast']['lighthouse'];
export type Circle = TideFamily['coast']['harbour'];

/** SHA-256 of rules/tide-family-v1.json. A test fails if the file changes without this changing too. */
export const TIDE_FAMILY_HASH = '1e938dc1c21cba8ca9fb3ff73ca6ad45cc43c4f31a24fd3ff20c4d26489f802e';

export const tideFamily: TideFamily = tideFamilySchema.parse(source);
