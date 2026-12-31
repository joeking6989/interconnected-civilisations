import { describe, expect, it } from 'vitest';
import { tideFamily, type BedName } from '@holobiont/rules';
import {
  audit,
  createCoast,
  createLink,
  createReef,
  stepLink,
  viewCoast,
  viewReef,
  type LinkState,
} from '@holobiont/simulation';
import { decide, play } from '../support/coast-pilot';
import { decideReef, playReef, type ReefPlan } from '../support/reef-pilot';

const { beatsPerTide, grainsPerUnit: UNIT, coast: law } = tideFamily;
/** The recorded set. Every seed in it counts, and none is ever swapped for a kinder one. */
const SEEDS = Array.from({ length: 100 }, (_, i) => `sweep-${i}`);
const PAIRS = SEEDS.slice(0, 25);
const slow = { timeout: 300_000 };
const other = (bed: BedName): BedName => (bed === 'west' ? 'east' : 'west');

/** Answers with the same steady rhythm of light on one bed, every tide, as a keeper would who had found it worked. */
function answerWith(seed: string, bedOn: (tide: number) => BedName, tides: number) {
  let state: LinkState = createLink(seed);
  const usable: Record<BedName, number>[] = [];
  let sent = 0;
  while (state.coast.tide < tides) {
    const { tide, tideBeat, beat } = state.coast;
    const { x, y } = law.beds[bedOn(tide)];
    const holding = tideBeat % 24 < 4 && tideBeat < 100;
    if (tideBeat === beatsPerTide - 1) {
      const { west, east } = state.reef.lit;
      usable.push({ west: west.landed - west.blocked, east: east.landed - east.blocked });
    }
    const step = stepLink(state, {
      coast: holding ? [{ kind: 'beam', mode: 'narrow', aim: { x, y }, id: `${beat}` }] : [],
      reef: [],
    });
    sent += step.sent.filter(({ route }) => route === 'surface-light').length;
    ({ state } = step);
  }
  return { usable, sent };
}

describe('the second tide', () => {
  it('silts the same side in both linked worlds, and says so', () => {
    for (const seed of SEEDS) {
      const link = createLink(seed);
      expect(link.coast.waters).toBe(link.reef.waters);
      expect(link.coast.seed).not.toBe(link.reef.seed);
      expect(JSON.stringify([viewCoast(link.coast), viewReef(link.reef)])).not.toContain(seed);
    }
    for (const { siltedBed, reefSiltUnits } of Object.values(tideFamily.tides).slice(1)) {
      expect(reefSiltUnits[siltedBed as BedName]).toBeGreaterThan(0);
      expect(reefSiltUnits[other(siltedBed as BedName)]).toBe(0);
    }
  });

  it('gives different seeds different second tides, and the same seed the same one', () => {
    const second = (seed: string) => play(seed, 1, { dark: true }).at(-1)?.state.tideName;
    const names = SEEDS.map(second);
    expect(names).toEqual(SEEDS.map(second));
    const west = names.filter((name) => name === 'silted-west').length;
    expect(west).toBeGreaterThan(30);
    expect(west).toBeLessThan(70);
  });

  it('takes the good out of an answer that worked, and gives it back to one that changes', slow, () => {
    let harder = 0;
    for (const seed of PAIRS) {
      const silted = tideFamily.tides[createLinkAfterOneTide(seed)].siltedBed as BedName;
      const kept = answerWith(seed, () => silted, 2);
      const changed = answerWith(seed, (tide) => (tide === 0 ? silted : other(silted)), 2);
      expect(kept.sent).toBe(changed.sent);
      const [first, second] = kept.usable;
      // The same light on the same bed, and the bed gets less out of it, because of silt both keepers can see.
      const lost = (first?.[silted] ?? 0) - (second?.[silted] ?? 0);
      const saved = (changed.usable[1]?.[other(silted)] ?? 0) - (second?.[silted] ?? 0);
      expect(saved, seed).toBe(tideFamily.tides['silted-west'].reefSiltUnits.west * UNIT);
      if (lost > 0) harder++;
    }
    expect(harder).toBe(PAIRS.length);
  });
});

function createLinkAfterOneTide(seed: string) {
  let state = createLink(seed);
  for (let beat = 0; beat < beatsPerTide; beat++) ({ state } = stepLink(state, { coast: [], reef: [] }));
  expect(state.coast.tideName).toBe(state.reef.tideName);
  return state.coast.tideName;
}

describe('the recorded sweep', () => {
  it('leaves the coast winnable alone for three nights on every seed', slow, () => {
    const lost = SEEDS.filter((seed) => !wins(play(seed, 3)));
    expect(lost).toEqual([]);
  });

  it('leaves the reef winnable alone for three nights on every seed', slow, () => {
    const plans: ReefPlan[] = [{}, { gentle: true }, { bypass: true }, { dive: true }, { trap: true }];
    const lost = SEEDS.filter((seed) => !plans.some((plan) => wins(playReef(seed, 3, plan))));
    expect(lost).toEqual([]);
  });

  it('keeps every linked pair balanced while both keepers play with the bank bare', slow, () => {
    for (const seed of PAIRS) {
      let state = createLink(seed);
      let nights = 0;
      for (let beat = 0; beat < beatsPerTide * 3; beat++) {
        const id = <T>(action: T, i: number) => ({ ...action, id: `${beat}-${i}` });
        const step = stepLink(state, {
          coast: decide(state.coast, { wood: 'willows' }).map(id),
          reef: decideReef(state.reef, { trap: true, dive: true }).map(id),
        });
        ({ state } = step);
        nights += step.coast?.events.filter(({ kind }) => kind === 'tide-turned').length ?? 0;
      }
      expect(nights).toBe(3);
      expect([...audit(state.coast.ledger), ...audit(state.reef.ledger)], seed).toEqual([]);
      expect(state.coast.lastTide?.passed, seed).toBe(true);
    }
  });

  it('starts every world the same way twice', () => {
    for (const seed of SEEDS) {
      expect(createCoast(seed)).toEqual(createCoast(seed));
      expect(createReef(seed)).toEqual(createReef(seed));
    }
  });
});

const wins = (steps: readonly { readonly events: readonly { readonly kind: string }[] }[]) => {
  const turns = steps.flatMap(({ events }) => events).filter(({ kind }) => kind === 'tide-turned');
  return (turns as unknown as { report: { passed: boolean } }[]).every(({ report }) => report.passed);
};
