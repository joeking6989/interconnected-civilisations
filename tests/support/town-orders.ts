import * as fc from 'fast-check';
import { JOBS, NAMES } from '@holobiont/simulation';

/** Anything a keeper could tell their town, sensible or not. */
export const townOrder = (id: fc.Arbitrary<string>) =>
  fc.oneof(
    fc.record({
      id,
      kind: fc.constant('assign' as const),
      hand: fc.constantFrom(...NAMES.coast, ...NAMES.reef),
      job: fc.constantFrom(...JOBS),
    }),
    fc.record({ id, kind: fc.constant('start-tool' as const) }),
    fc.record({
      id,
      kind: fc.constant('agree' as const),
      offer: fc.constantFrom('2-planks', '2-meals', '2-herbs'),
    }),
  );
