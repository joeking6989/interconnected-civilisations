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
export type UnitName = keyof TideFamily['units'];
export type Point = TideFamily['coast']['lighthouse'];
export type Circle = TideFamily['coast']['harbour'];

/** SHA-256 of rules/tide-family-v1.json. A test fails if the file changes without this changing too. */
export const TIDE_FAMILY_HASH = '48587e6f6cc1a6e029c80aae0426418cb62f7e494cdf6d6fec9a010c01bbb795';

export const tideFamily: TideFamily = tideFamilySchema.parse(source);
