import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { tideFamily } from '@holobiont/rules';
import {
  audit,
  balance,
  createLeaf,
  createLink,
  cutLink,
  halfWidth,
  leafFingerprint,
  leafHoles,
  stepLeaf,
  stepLink,
  viewLeaf,
  type LeafIntent,
  type LinkIntents,
  type LinkState,
  type Transfer,
} from '@holobiont/simulation';
import { reveal, type Inputs } from '@holobiont/reveal';
import { decideLeaf, playLeaf, playLeafLessons } from '../support/leaf-pilot';

const { leaf: law, coast } = tideFamily;
const SEEDS = Array.from({ length: 40 }, (_, i) => `leaf-${i}`);
const slow = { timeout: 120_000 };

describe('the leaf on its own', () => {
  it('can be kept night after night by somebody who pays attention, and not by nobody', slow, () => {
    let good = 0;
    for (const seed of SEEDS) {
      const nights = playLeaf(seed, 4).flatMap(({ events }) =>
        events.flatMap((event) => (event.kind === 'tide-turned' ? [event.report.met] : [])),
      );
      good += nights.filter((met) => Object.values(met).every(Boolean)).length;
      let idle = createLeaf(seed);
      for (let beat = 0; beat < law.beatsPerNight; beat++) ({ state: idle } = stepLeaf(idle, []));
      expect(Object.values(idle.lastTide?.met ?? {})).toEqual([false, false, false]);
    }
    expect(good / (SEEDS.length * 4)).toBeGreaterThan(0.8);
  });

  it('teaches itself to the end', slow, () => {
    for (const seed of SEEDS) expect(playLeafLessons(seed).at(-1)?.state.lesson, seed).toBeNull();
  });

  it('never has a hole under a bud, or off the leaf', () => {
    for (const seed of SEEDS) {
      for (let night = 0; night < 6; night++) {
        for (const { x, y, r } of leafHoles(seed, night)) {
          expect(Math.abs(x) + r).toBeLessThanOrEqual(halfWidth(y) + 1);
          for (const bud of Object.values(law.buds))
            expect(Math.hypot(bud.x - x, bud.y - y)).toBeGreaterThan(bud.r + r);
        }
      }
    }
  });

  it('balances its books and replays exactly under any input', slow, () => {
    const lean = fc.integer({ min: -law.roll.leanMost, max: law.roll.leanMost });
    const intent: fc.Arbitrary<LeafIntent> = fc.oneof(
      {
        weight: 6,
        arbitrary: fc.record({ id: fc.uuid(), kind: fc.constant('lean' as const), x: lean, y: lean }),
      },
      { weight: 1, arbitrary: fc.record({ id: fc.uuid(), kind: fc.constant('curl' as const) }) },
    );
    const above = fc.record({ rain: fc.nat(1), light: fc.nat(1) });
    const script = fc.array(fc.tuple(fc.array(intent, { maxLength: 2 }), above), { maxLength: 400 });
    fc.assert(
      fc.property(fc.string(), script, (seed, beats) => {
        const run = () => {
          let state = createLeaf(seed);
          for (const [intents, received] of beats) {
            ({ state } = stepLeaf(state, intents, received));
            expect(audit(state.ledger)).toEqual([]);
            const loose = state.drops.reduce((sum, { grains }) => sum + grains, 0);
            expect(balance(state.ledger, 'water', 'drops')).toBe(loose);
          }
          return leafFingerprint(state);
        };
        expect(run()).toBe(run());
      }),
      { numRuns: 40 },
    );
  });
});

describe('a world inside another', () => {
  interface Keepers {
    coast?: (state: LinkState) => NonNullable<LinkIntents['coast']>;
    reef?: (state: LinkState) => NonNullable<LinkIntents['reef']>;
    leaf?: (state: LinkState) => NonNullable<LinkIntents['leaf']>;
  }
  function play(seed: string, beats: number, keepers: Keepers, start = createLink(seed)) {
    let state = start;
    const sent: Transfer[] = [];
    const inputs: Inputs[] = [];
    for (let beat = 0; beat < beats; beat++) {
      const taken = {
        coast: keepers.coast?.(state) ?? [],
        reef: keepers.reef?.(state) ?? [],
        leaf: keepers.leaf?.(state) ?? null,
      };
      inputs.push(taken);
      const step = stepLink(state, taken);
      ({ state } = step);
      sent.push(...step.sent);
      for (const world of [state.coast, state.reef, state.leaf]) expect(audit(world.ledger)).toEqual([]);
    }
    return { state, sent, inputs };
  }
  const routes = ({ sent }: { sent: Transfer[] }) => new Set(sent.map(({ route }) => route));
  const still = () => [];
  const level: Keepers['leaf'] = ({ beat }) => [{ kind: 'lean', x: 0, y: 0, id: `l-${beat}` }];
  const tipOff: Keepers['leaf'] = ({ beat }) => [{ kind: 'lean', x: 2, y: 0, id: `l-${beat}` }];
  const shine: Keepers['coast'] = ({ beat }) => [
    { kind: 'beam', mode: 'narrow', aim: { x: -300, y: 600 }, id: `b-${beat}` },
  ];

  /*
   * Two interventions that have nothing to do with each other, one from each side. Neither keeper is shown either.
   */
  it('lets each side move the other, one intervention at a time', () => {
    const quiet = play('nest', 90, { leaf: level });
    const lit = play('nest', 90, { leaf: level, coast: shine });
    expect(routes(quiet).has('bank-light')).toBe(false);
    expect(routes(lit).has('bank-light')).toBe(true);
    const store = ({ state }: typeof lit) => balance(state.leaf.ledger, 'light', 'store');
    expect(store(lit)).toBeGreaterThan(store(quiet));

    const gathered = play('nest', 90, { leaf: level });
    const bare = play('nest', 90, { leaf: tipOff });
    expect(routes(gathered).has('leaf-glint')).toBe(true);
    expect(routes(bare).has('leaf-glint')).toBe(false);
    const back = ({ state }: typeof lit) => -balance(state.coast.ledger, 'light', '~glint');
    expect(back(gathered)).toBeGreaterThan(back(bare));
  });

  it('does nothing of the kind when nothing may pass, so a theory of it would fail', () => {
    const apart = () => cutLink(createLink('nest')).state;
    const lit = play('nest', 90, { leaf: level, coast: shine }, apart());
    const dark = play('nest', 90, { leaf: level }, apart());
    expect(lit.sent).toEqual([]);
    expect(leafFingerprint(lit.state.leaf)).toBe(leafFingerprint(dark.state.leaf));
  });

  it('only ever passes averages: a moment is too short to notice', () => {
    const flash: Keepers['coast'] = (state) =>
      state.beat % 16 < 2 ? (shine as NonNullable<typeof shine>)(state) : [];
    expect(routes(play('blink', 96, { leaf: level, coast: flash })).has('bank-light')).toBe(false);
    const { sent } = play('steady', 96, { leaf: level, coast: shine });
    const light = sent.filter(({ route }) => route === 'bank-light');
    expect(light.length).toBeLessThanOrEqual(96 / law.sampling.beats);
    expect(light.every(({ grains }) => grains === 1)).toBe(true);
  });

  it('keeps its own time', () => {
    const { state } = play('time', tideFamily.beatsPerTide, { leaf: level });
    expect(state.coast.nights).toBe(1);
    expect(state.leaf.nights).toBe(tideFamily.beatsPerTide / law.beatsPerNight);
  });

  it('survives the tree: felling it stops what passes and takes nothing from whoever lives there', () => {
    const before = play('axe', 130, { leaf: level });
    expect(before.state.leaf.nights).toBe(1);
    const felled = stepLink(before.state, {
      // The leaf is on the first willow, which is the last one anybody fells.
      coast: [1, 2, 3, 4].map((n) => ({ kind: 'fell-willow' as const, id: `axe-${n}` })),
      reef: [],
      leaf: [],
    }).state;
    expect(felled.coast.bank.plots[0]).toBe('bare');
    const after = play('axe', 130, { leaf: level, coast: shine }, felled);
    expect([...routes(after)].filter((route) => /^(leaf|bank)-/.test(route))).toEqual([]);
    expect(after.state.leaf.nights).toBe(2);
    expect(after.state.leaf.beat).toBe(before.state.leaf.beat + 131);
  });

  it('replays exactly with everybody in it', slow, () => {
    const live: Keepers['leaf'] = ({ beat, leaf }) =>
      decideLeaf(viewLeaf(leaf)).map((action, i) => ({ ...action, id: `${beat}-${i}` }));
    const { state, inputs } = play('all', 200, { coast: shine, reef: still, leaf: live });
    const told = reveal({ seed: 'all', inputs, cutAt: null }, state);
    expect(told.exact).toBe(true);
    expect(told.passages.some(({ route }) => route.startsWith('bank-'))).toBe(true);
    expect(coast.beds.west.x).toBeLessThan(0);
  });
});
