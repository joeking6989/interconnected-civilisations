import * as fc from 'fast-check';
import { townOrder } from '../support/town-orders';
import { describe, expect, it } from 'vitest';
import { tideFamily, type Point } from '@holobiont/rules';
import {
  audit,
  balance,
  createReef,
  flowsOver,
  HOME_AIR,
  HOMES,
  capacityOf,
  reefFingerprint,
  RESERVE_AIR,
  shapeCurrent,
  stepReef,
  type ReefIntent,
  type ReefState,
} from '@holobiont/simulation';

const place: fc.Arbitrary<Point> = fc.record({
  x: fc.integer({ min: -700, max: 700 }),
  y: fc.integer({ min: 0, max: 1250 }),
});
const id = fc.integer({ min: 0, max: 400 }).map(String);
const intent: fc.Arbitrary<ReefIntent> = fc.oneof(
  { weight: 5, arbitrary: fc.record({ id, kind: fc.constant('current' as const), from: place, to: place }) },
  {
    weight: 1,
    arbitrary: fc.record({
      id,
      kind: fc.constant('open-reserve' as const),
      home: fc.constantFrom('nursery', 'hall'),
    }),
  },
  { weight: 1, arbitrary: fc.record({ id, kind: fc.constant('send-diver' as const) }) },
  { weight: 1, arbitrary: townOrder(id) },
);
const light = fc.record({ west: fc.integer({ min: 0, max: 2 }), east: fc.integer({ min: 0, max: 2 }) });
const script = fc.array(fc.tuple(fc.array(intent, { maxLength: 3 }), light), {
  minLength: 1,
  maxLength: 520,
});

function run(
  seed: string,
  beats: readonly (readonly [ReefIntent[], { west: number; east: number }])[],
  check?: (state: ReefState) => void,
): ReefState {
  let state = createReef(seed);
  for (const [intents, received] of beats) {
    ({ state } = stepReef(state, intents, received));
    check?.(state);
  }
  return state;
}

describe('reef under any input', () => {
  it('keeps every book balanced, and every home, tank and spring within its limit', () => {
    fc.assert(
      fc.property(fc.string(), script, (seed, beats) => {
        run(seed, beats, ({ ledger, bubbles }) => {
          expect(audit(ledger)).toEqual([]);
          for (const home of HOMES)
            expect(balance(ledger, 'oxygen', home)).toBeLessThanOrEqual(capacityOf(home));
          expect(balance(ledger, 'oxygen', 'reserve')).toBeLessThanOrEqual(RESERVE_AIR);
          expect(balance(ledger, 'heat', 'spring')).toBeLessThanOrEqual(tideFamily.reef.spring.capacity);
          const inBubbles = bubbles.reduce((sum, { grains }) => sum + grains, 0);
          expect(balance(ledger, 'oxygen', 'afloat')).toBe(inBubbles);
        });
      }),
      { numRuns: 60 },
    );
  });

  it('replays to the same fingerprint, and charges a repeated intent once', () => {
    fc.assert(
      fc.property(fc.string(), script, (seed, beats) => {
        const once = reefFingerprint(run(seed, beats));
        const twice = beats.map(([intents, received]) => [intents.flatMap((i) => [i, i]), received] as const);
        expect(reefFingerprint(run(seed, beats))).toBe(once);
        expect(reefFingerprint(run(seed, twice))).toBe(once);
      }),
      { numRuns: 25 },
    );
  });

  it('refuses malformed input and leaves the state it was given alone', () => {
    const state = createReef('hostile');
    const before = structuredClone(state);
    const bad = [
      { id: 'a', kind: 'current' },
      { id: 'b', kind: 'current', from: { x: 0, y: 0 }, to: { x: 0.5, y: 1 } },
      { id: 'c', kind: 'current', from: { x: 1e9, y: 0 }, to: { x: 0, y: 0 } },
      { id: 'd', kind: 'open-reserve', home: 'workshop' },
      { id: 'e', kind: 'drain-the-sea' },
      { id: '', kind: 'send-diver' },
    ] as unknown as ReefIntent[];
    const step = stepReef(state, bad);
    expect(step.outcomes.map(({ reason }) => reason)).toEqual(bad.map(() => 'malformed'));
    expect(state).toEqual(before);
    expect(step.state.ledger).toEqual(stepReef(state, []).state.ledger);
  });
});

describe('a drag', () => {
  it('always makes a current of legal length pointing the way it was drawn', () => {
    fc.assert(
      fc.property(place, place, (from, to) => {
        const current = shapeCurrent(from, to);
        const length = Math.hypot(current.to.x - from.x, current.to.y - from.y);
        const { shortest, longest, strongFrom } = tideFamily.reef.current;
        // Whole-number distances bend a very short drag by up to a tenth, and each end is cut to a whole unit.
        expect(length).toBeGreaterThan(shortest * 0.9 - 2);
        expect(length).toBeLessThan(longest + 4);
        expect(current.strength).toBe(length >= strongFrom - 1 ? current.strength : 'gentle');
        expect((current.to.x - from.x) * (to.x - from.x)).toBeGreaterThanOrEqual(0);
        expect((current.to.y - from.y) * (to.y - from.y)).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  it('touches what lies along it and nothing beside it', () => {
    const current = shapeCurrent({ x: 0, y: 100 }, { x: 0, y: 300 });
    expect(flowsOver(current, { x: 50, y: 200 }, 80)).toBe(true);
    expect(flowsOver(current, { x: 120, y: 200 }, 80)).toBe(false);
    expect(flowsOver(current, { x: 0, y: 420 }, 80)).toBe(false);
  });
});

it('gives each home half of what the town breathes in a tide', () => {
  const { townOxygenUnits } = tideFamily.reef;
  expect(HOME_AIR * 2).toBe(townOxygenUnits * tideFamily.grainsPerUnit);
});
