import * as fc from 'fast-check';
import { townOrder } from '../support/town-orders';
import { describe, expect, it } from 'vitest';
import { tideFamily } from '@holobiont/rules';
import {
  audit,
  balance,
  coastFingerprint,
  createCoast,
  createLedger,
  move,
  stepCoast,
  type CoastState,
  type Intent,
} from '@holobiont/simulation';

const coordinate = fc.integer({ min: -2000, max: 2000 });
const id = fc.integer({ min: 0, max: 400 }).map(String);
const intent: fc.Arbitrary<Intent> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      id,
      kind: fc.constant('beam' as const),
      mode: fc.constantFrom('narrow' as const, 'broad' as const),
      aim: fc.record({ x: coordinate, y: coordinate }),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      id,
      kind: fc.constantFrom(
        'water-terraces',
        'wash-lens',
        'send-scout',
        'fell-willow',
        'salvage-pier',
        'mend-ferry',
        'plant-reeds',
      ),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      id,
      kind: fc.constant('repair' as const),
      district: fc.constantFrom('quay' as const, 'lofts' as const, 'terraces' as const),
    }),
  },
  { weight: 1, arbitrary: townOrder(id) },
);
const script = fc.array(fc.array(intent, { maxLength: 4 }), { minLength: 1, maxLength: 520 });

function run(seed: string, beats: readonly Intent[][], check?: (state: CoastState) => void): CoastState {
  let state = createCoast(seed);
  for (const intents of beats) {
    ({ state } = stepCoast(state, intents));
    check?.(state);
  }
  return state;
}

describe('coast under any input', () => {
  it('keeps every book balanced, every stock at zero or above and every tank within its limit', () => {
    fc.assert(
      fc.property(fc.string(), script, (seed, beats) => {
        const { lamp, cistern, storeCapacity } = tideFamily.coast;
        run(seed, beats, ({ ledger }) => {
          expect(audit(ledger)).toEqual([]);
          expect(balance(ledger, 'light', 'lamp')).toBeLessThanOrEqual(lamp.capacity);
          expect(balance(ledger, 'water', 'cistern')).toBeLessThanOrEqual(cistern.capacity);
          expect(balance(ledger, 'cargo', 'store')).toBeLessThanOrEqual(storeCapacity);
        });
      }),
      { numRuns: 60 },
    );
  });

  it('replays to the same fingerprint', () => {
    fc.assert(
      fc.property(fc.string(), script, (seed, beats) => {
        expect(coastFingerprint(run(seed, beats))).toBe(coastFingerprint(run(seed, beats)));
      }),
      { numRuns: 25 },
    );
  });

  it('charges a repeated intent once and returns its first answer', () => {
    fc.assert(
      fc.property(script, (beats) => {
        const twice = beats.map((intents) => intents.flatMap((one) => [one, one]));
        expect(coastFingerprint(run('retry', twice))).toBe(coastFingerprint(run('retry', beats)));
      }),
      { numRuns: 25 },
    );
  });

  it('never edits the state it was given', () => {
    const state = createCoast('frozen');
    const before = structuredClone(state);
    stepCoast(state, [{ id: '1', kind: 'water-terraces' }]);
    expect(state).toEqual(before);
  });

  it('refuses malformed input without crashing or changing anything', () => {
    const state = createCoast('hostile');
    const bad = [
      { id: 'a', kind: 'beam' },
      { id: 'b', kind: 'beam', mode: 'laser', aim: { x: 0, y: 0 } },
      { id: 'c', kind: 'beam', mode: 'narrow', aim: { x: 0.5, y: NaN } },
      { id: 'd', kind: 'beam', mode: 'narrow', aim: { x: 1e9, y: 0 } },
      { id: 'e', kind: 'make-it-rain' },
      { id: 'constructor', kind: 'repair', district: '__proto__' },
    ] as unknown as Intent[];
    const step = stepCoast(state, bad);
    expect(step.outcomes.map(({ reason }) => reason)).toEqual(bad.map(() => 'malformed'));
    expect(step.outbound).toEqual([]);
    expect(step.state.ledger).toEqual(stepCoast(state, []).state.ledger);
  });
});

describe('ledger', () => {
  it('refuses overdrafts, fractions and negative moves', () => {
    const ledger = createLedger();
    expect(() => move(ledger, 'timber', 'yard', 'boat', 1)).toThrow(/short by 1/);
    expect(() => move(ledger, 'timber', '~forest', 'yard', 0.5)).toThrow();
    expect(() => move(ledger, 'timber', '~forest', 'yard', -1)).toThrow();
    expect(audit(ledger)).toEqual([]);
  });
});
