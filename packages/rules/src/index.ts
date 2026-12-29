import source from '../../../rules/tide-family-v1.json';
import { tideFamilySchema, type TideFamily } from './schema';

export { tideFamilySchema, type TideFamily } from './schema';

export type TideName = keyof TideFamily['tides'];
export type BedName = keyof TideFamily['coast']['beds'];
export type BoatName = keyof TideFamily['coast']['boats'];
export type RouteName = keyof TideFamily['routes'];
export type UnitName = keyof TideFamily['units'];
export type Point = TideFamily['coast']['lighthouse'];
export type Circle = TideFamily['coast']['harbour'];

/** SHA-256 of rules/tide-family-v1.json. A test fails if the file changes without this changing too. */
export const TIDE_FAMILY_HASH = '73d3838200a3392e53f073356474d045726934ae88cb3e51297481658b5774fa';

export const tideFamily: TideFamily = tideFamilySchema.parse(source);
