import source from '../../../rules/tide-family-v1.json';
import { tideFamilySchema, type TideFamily } from './schema';

export { MECHANICS, REEF_MECHANICS, SKY_MECHANICS, tideFamilySchema, type TideFamily } from './schema';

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
export type RouteName = keyof TideFamily['routes'];
/** Routes a keeper opens by hand, in holds of a few beats. */
export type HeldRoute = Extract<RouteName, 'surface-light' | 'reef-rain'>;
export type UnitName = keyof TideFamily['units'];
export type Point = TideFamily['coast']['lighthouse'];
export type Circle = TideFamily['coast']['harbour'];

/** SHA-256 of rules/tide-family-v1.json. A test fails if the file changes without this changing too. */
export const TIDE_FAMILY_HASH = '8ab5dae51715c41e1826d935366ba5b7ba66c529ee6723721d86b93f4bcb123a';

export const tideFamily: TideFamily = tideFamilySchema.parse(source);
