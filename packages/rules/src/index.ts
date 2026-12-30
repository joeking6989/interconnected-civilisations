import source from '../../../rules/tide-family-v1.json';
import { tideFamilySchema, type TideFamily } from './schema';

export { MECHANICS, tideFamilySchema, type TideFamily } from './schema';

export type TideName = keyof TideFamily['tides'];
export type BedName = keyof TideFamily['coast']['beds'];
export type BoatName = keyof TideFamily['coast']['boats'];
export type Mechanic = TideFamily['lessons']['nights'][number]['uses'][number];
export type LessonName = TideFamily['lessons']['nights'][number]['name'];
export type RouteName = keyof TideFamily['routes'];
export type UnitName = keyof TideFamily['units'];
export type Point = TideFamily['coast']['lighthouse'];
export type Circle = TideFamily['coast']['harbour'];

/** SHA-256 of rules/tide-family-v1.json. A test fails if the file changes without this changing too. */
export const TIDE_FAMILY_HASH = 'b0d0c9b24b1bf815dc6ab8e9df1aa0d8a96a37598edd671cb15f91d4a6fc9b99';

export const tideFamily: TideFamily = tideFamilySchema.parse(source);
