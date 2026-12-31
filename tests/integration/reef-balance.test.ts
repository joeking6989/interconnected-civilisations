import { describe, expect, it } from 'vitest';
import { REEF_MECHANICS, tideFamily } from '@holobiont/rules';
import {
  audit,
  balance,
  createReef,
  DIVE_AIR,
  move,
  reefInPlay,
  stepReef,
  type ReefState,
  type ReefStep,
} from '@holobiont/simulation';
import { playReef, playReefLessons, type ReefPlan } from '../support/reef-pilot';

const SEEDS = Array.from({ length: 12 }, (_, i) => `reef-${i}`);
const slow = { timeout: 60_000 };
const law = tideFamily.reef;

const reports = (steps: readonly ReefStep[]) =>
  steps.flatMap(({ events }) =>
    events.flatMap((event) => (event.kind === 'tide-turned' ? [event.report] : [])),
  );
const last = (steps: readonly ReefStep[]): ReefState => (steps.at(-1) as ReefStep).state;
/** Warmth left just before the first tide turned, summed over every seed. */
const warmthLeft = (plan: ReefPlan) =>
  SEEDS.reduce(
    (sum, seed) => sum + balance((playReef(seed, 1, plan).at(-2) as ReefStep).state.ledger, 'heat', 'spring'),
    0,
  );

describe('the reef, played alone', () => {
  it('can be kept breathing for three tides on every seed by at least one simple plan', slow, () => {
    const plans: ReefPlan[] = [{}, { gentle: true }, { bypass: true }, { dive: true }];
    for (const seed of SEEDS) {
      const won = plans.some((plan) => reports(playReef(seed, 3, plan)).every(({ passed }) => passed));
      expect(won, seed).toBe(true);
    }
  });

  it('loses a home every time if nobody opens a sluice', slow, () => {
    for (const seed of SEEDS)
      expect(reports(playReef(seed, 1, { still: true }))[0]?.passed, seed).toBe(false);
  });

  it('can be won in different ways that cost different things', slow, () => {
    for (const plan of [{ gentle: true }, { bypass: true }] satisfies ReefPlan[]) {
      for (const seed of SEEDS) expect(reports(playReef(seed, 1, plan))[0]?.passed, seed).toBe(true);
    }
    // Short drags take longer and save warmth. The reserve saves warmth too, but it leaves silt on the beds.
    expect(warmthLeft({ gentle: true })).toBeGreaterThan(warmthLeft({}));
    expect(warmthLeft({ bypass: true })).toBeGreaterThan(warmthLeft({}));
  });

  it('wakes a home that went dark when air reaches it', slow, () => {
    for (const seed of SEEDS) {
      let state = last(playReef(seed, 1, { still: true }));
      const dark = (['nursery', 'hall'] as const).filter((home) => state.asleep[home]);
      expect(dark.length, seed).toBeGreaterThan(0);
      const home = dark[0] as 'nursery' | 'hall';
      if (balance(state.ledger, 'oxygen', 'reserve') < 8) move(state.ledger, 'oxygen', '~sea', 'reserve', 8);
      ({ state } = stepReef(state, [{ id: 'save', kind: 'open-reserve', home }]));
      expect(state.asleep[home]).toBe(false);
    }
  });
});

describe('the dive', () => {
  const ready = () => {
    const state = createReef('dive');
    state.clog = 2;
    move(state.ledger, 'oxygen', '~sea', 'workshop', DIVE_AIR);
    return stepReef(state, [{ id: 'go', kind: 'send-diver' }]).state;
  };

  it('clears the intake and lets the held-back warmth through', () => {
    let state = ready();
    const before = balance(state.ledger, 'heat', 'spring');
    for (let beat = 0; beat < law.diveBeats; beat++) ({ state } = stepReef(state, []));
    expect(state.diver.status).toBe('done');
    expect(state.clog).toBe(0);
    expect(balance(state.ledger, 'heat', 'spring')).toBe(
      Math.min(law.spring.capacity, before + 2 * law.spring.clogLoss),
    );
  });

  it('fails if a current crosses the intake, costs the air, and can be tried again', () => {
    const { x, y } = law.intake;
    const swept = stepReef(ready(), [
      { id: 'oops', kind: 'current', from: { x: x - 150, y }, to: { x: x + 150, y } },
    ]);
    expect(swept.state.diver.status).toBe('swept-away');
    expect(swept.state.clog).toBe(2);
    expect(balance(swept.state.ledger, 'oxygen', 'workshop')).toBe(0);
    move(swept.state.ledger, 'oxygen', '~sea', 'workshop', DIVE_AIR);
    const again = stepReef(swept.state, [{ id: 'again', kind: 'send-diver' }]);
    expect(again.outcomes[0]?.accepted).toBe(true);
  });
});

describe('the reef lessons', () => {
  it('teach at most two new things at a time, and everything by the end', () => {
    const known = new Set<string>();
    for (const { name, uses } of law.lessons) {
      const fresh = uses.filter((mechanic) => !known.has(mechanic));
      expect(fresh.length, name).toBeLessThanOrEqual(2);
      fresh.forEach((mechanic) => known.add(mechanic));
    }
    expect([...known].sort()).toEqual([...REEF_MECHANICS].sort());
  });

  it('can each be passed first time on every seed, with the books balanced', slow, () => {
    for (const seed of SEEDS) {
      const steps = playReefLessons(seed);
      expect(
        reports(steps).map(({ lesson, passed }) => [lesson, passed]),
        seed,
      ).toEqual(law.lessons.map(({ name }) => [name, true]));
      for (const { state } of steps) expect(audit(state.ledger)).toEqual([]);
      expect(REEF_MECHANICS.every((mechanic) => reefInPlay(last(steps), mechanic))).toBe(true);
    }
  });

  it('come round again if they are missed', () => {
    const missed = reports(playReefLessons('missed', { still: true }, 500));
    expect(missed[0]).toMatchObject({ lesson: 'bubble', passed: false });
    expect(missed[1]?.lesson).toBe('bubble');
  });
});
