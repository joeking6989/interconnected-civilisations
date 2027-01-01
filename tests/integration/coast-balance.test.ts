import { describe, expect, it } from 'vitest';
import { tideFamily } from '@holobiont/rules';
import { balance, createCoast, stepCoast, type CoastStep } from '@holobiont/simulation';
import { play } from '../support/coast-pilot';

const SEEDS = Array.from({ length: 12 }, (_, i) => `balance-${i}`);
const TIDES = 3;

const reports = (steps: readonly CoastStep[]) =>
  steps.flatMap(({ events }) =>
    events.flatMap((event) => (event.kind === 'tide-turned' ? [event.report] : [])),
  );
const count = (steps: readonly CoastStep[], kind: string) =>
  steps.flatMap(({ events }) => events).filter((event) => event.kind === kind).length;

describe('the coast, played alone', () => {
  it('can keep every district awake for three tides on every seed', { timeout: 60_000 }, () => {
    for (const seed of SEEDS) {
      const kept = reports(play(seed, TIDES)).map(({ met }) => Object.values(met).every(Boolean));
      expect(kept, seed).toEqual([true, true, true]);
    }
  });

  it('brings nobody home if the lamp stays dark', { timeout: 60_000 }, () => {
    for (const seed of SEEDS) {
      const steps = play(seed, 1, { dark: true });
      expect(count(steps, 'moored'), seed).toBe(0);
      expect(reports(steps)[0]?.met, seed).toEqual({ quay: false, lofts: false, terraces: true });
    }
  });

  it('makes ferry and scout compete for lamp power', { timeout: 60_000 }, () => {
    const left = (scout: boolean) =>
      SEEDS.map((seed) => balance(play(seed, 2, { scout }).at(-2)?.state.ledger ?? never(), 'light', 'lamp'));
    expect(Math.max(...left(true))).toBeLessThan(Math.min(...left(false)));
  });

  it('gives narrow and broad beams different results', { timeout: 60_000 }, () => {
    const moored = (only: 'narrow' | 'broad') =>
      SEEDS.reduce((sum, seed) => sum + count(play(seed, 1, { only }), 'moored'), 0);
    expect(moored('narrow')).toBeGreaterThan(moored('broad'));
  });

  it('recovers from a lost tide without any help', { timeout: 60_000 }, () => {
    for (const seed of SEEDS) {
      let state = play(seed, 1, { dark: true }).at(-1)?.state ?? never();
      expect(state.asleep.quay).toBe(true);
      const timber = balance(state.ledger, 'timber', 'yard');
      ({ state } = stepCoast(state, [{ id: 'fix', kind: 'repair', district: 'quay' }]));
      expect(state.asleep.quay).toBe(false);
      expect(balance(state.ledger, 'timber', 'yard')).toBe(timber - 1);
    }
  });

  it('refuses the beam while the lens is too hot, then lets it relight', () => {
    let state = createCoast('heat');
    const refusals = new Set<string | undefined>();
    let relit = false;
    for (let beat = 0; beat < tideFamily.beatsPerTide; beat++) {
      const aim = { x: 0, y: 1000 };
      const step = stepCoast(state, [{ id: `${beat}`, kind: 'beam', mode: 'narrow', aim }]);
      step.outcomes.forEach(({ reason }) => refusals.add(reason));
      relit ||= step.events.some(({ kind }) => kind === 'lens-relit');
      state = step.state;
    }
    expect(refusals).toContain('lens-too-hot');
    expect(relit).toBe(true);
  });

  it('counts each crate once, however the tide goes', { timeout: 60_000 }, () => {
    for (const seed of SEEDS) {
      const { ledger } = play(seed, TIDES, { only: 'broad' }).at(-1)?.state ?? never();
      const places = ['skiff', 'ferry', 'store', '~used', '~overboard', '~traded'];
      const crates = places.reduce((sum, place) => sum + balance(ledger, 'cargo', place), 0);
      expect(crates, seed).toBe(-balance(ledger, 'cargo', '~mainland'));
    }
  });
});

function never(): never {
  throw new Error('the pilot produced no steps');
}
