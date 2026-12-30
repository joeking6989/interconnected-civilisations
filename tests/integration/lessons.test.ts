import { describe, expect, it } from 'vitest';
import { MECHANICS, tideFamily } from '@holobiont/rules';
import { audit, balance, createCoast, inPlay, stepCoast, type CoastStep } from '@holobiont/simulation';
import { playLessons } from '../support/coast-pilot';

const SEEDS = Array.from({ length: 12 }, (_, i) => `lesson-${i}`);
const reports = (steps: readonly CoastStep[]) =>
  steps.flatMap(({ events }) =>
    events.flatMap((event) => (event.kind === 'tide-turned' ? [event.report] : [])),
  );

describe('the lessons', () => {
  it('teach one or two new things a night, and everything by the end', () => {
    const known = new Set<string>();
    for (const { name, uses } of tideFamily.lessons.nights) {
      const fresh = uses.filter((mechanic) => !known.has(mechanic));
      expect(fresh.length, name).toBeLessThanOrEqual(2);
      fresh.forEach((mechanic) => known.add(mechanic));
    }
    expect([...known].sort()).toEqual([...MECHANICS].sort());
  });

  it('can each be passed first time on every seed, with the books balanced', { timeout: 60_000 }, () => {
    const names = tideFamily.lessons.nights.map(({ name }) => name);
    for (const seed of SEEDS) {
      const steps = playLessons(seed, { scout: true });
      expect(
        reports(steps).map(({ lesson, passed }) => [lesson, passed]),
        seed,
      ).toEqual(names.map((name) => [name, true]));
      for (const { state } of steps) expect(audit(state.ledger)).toEqual([]);
      const { state } = steps.at(-1) as CoastStep;
      expect(state.lesson).toBeNull();
      expect(state.asleep).toEqual({ quay: false, lofts: false, terraces: false });
      expect(MECHANICS.every((mechanic) => inPlay(state, mechanic))).toBe(true);
    }
  });

  it('come round again if they are missed, and never put the town out', () => {
    const steps = playLessons('missed', { dark: true }, 500);
    expect(reports(steps).map(({ lesson, passed }) => [lesson, passed])).toEqual([
      ['lamp', false],
      ['lamp', false],
    ]);
    expect(steps.at(-1)?.state.asleep).toEqual({ quay: false, lofts: false, terraces: false });
  });

  it('keep an untaught mechanic from helping or hurting', () => {
    let state = createCoast('first-night', { lessons: true });
    const oil = balance(state.ledger, 'light', 'lamp');
    for (const kind of ['water-terraces', 'wash-lens', 'send-scout'] as const) {
      expect(stepCoast(state, [{ id: 'x', kind }]).outcomes[0]?.reason).toBe('not-taught-yet');
    }
    for (let beat = 0; beat < 200; beat++) {
      const aim = { x: 0, y: 700 };
      ({ state } = stepCoast(state, [{ id: `${beat}`, kind: 'beam', mode: 'narrow', aim }]));
    }
    expect(balance(state.ledger, 'light', 'lamp')).toBe(oil);
    expect(balance(state.ledger, 'heat', 'lens')).toBe(0);
    expect(state.boats.ferry.status).toBe('waiting');
  });

  it('record what the light was spent on each night', { timeout: 60_000 }, () => {
    const used = Object.fromEntries(
      reports(playLessons('spent', { scout: true })).map(({ lesson, lightUsed }) => [lesson, lightUsed]),
    );
    expect(used.lamp?.ferry).toBe(0);
    expect(used.ferry?.ferry).toBeGreaterThan(0);
    expect(used.scout?.wreck).toBe(tideFamily.coast.scoutLightBeats);
  });
});
