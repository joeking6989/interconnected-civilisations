import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { tideFamily } from '@holobiont/rules';
import {
  audit,
  balance,
  columnAt,
  createLink,
  createSky,
  naturalWarmth,
  skyFingerprint,
  stepLink,
  stepSky,
  viewSky,
  windLayers,
  type LinkIntents,
  type LinkState,
  type SkyIntent,
  type Transfer,
} from '@holobiont/simulation';
import { reveal, type Inputs } from '@holobiont/reveal';
import { decideSky, playSky, playSkyLessons } from '../support/sky-pilot';

const { beatsPerTide, coast: law, reef, routes, sky } = tideFamily;
const SEEDS = Array.from({ length: 40 }, (_, i) => `sky-${i}`);
const slow = { timeout: 120_000 };

describe('the sky on its own', () => {
  it('can be kept night after night by somebody who pays attention, and not by nobody', slow, () => {
    let good = 0;
    for (const seed of SEEDS) {
      const nights = playSky(seed, 4).flatMap(({ events }) =>
        events.flatMap((event) => (event.kind === 'tide-turned' ? [event.report.met] : [])),
      );
      good += nights.filter(({ west, east }) => west && east).length;
      const idle = playSky(seed, 1, { idle: true }).at(-1)?.state.lastTide;
      expect(idle?.met).toEqual({ west: false, east: false, high: false });
    }
    expect(good / (SEEDS.length * 4)).toBeGreaterThan(0.75);
  });

  it('teaches itself to the end', slow, () => {
    for (const seed of SEEDS) expect(playSkyLessons(seed).at(-1)?.state.lesson, seed).toBeNull();
  });

  it('always has a wind each way, one layer from any other', () => {
    for (const seed of SEEDS) {
      for (let tide = 0; tide < 5; tide++) {
        const winds = windLayers(seed, tide);
        winds.slice(1).forEach((wind, i) => expect(Math.sign(wind)).toBe(-Math.sign(winds[i] ?? 0)));
      }
    }
  });

  it('balances its books and replays exactly under any input', slow, () => {
    const intent: fc.Arbitrary<SkyIntent> = fc.oneof(
      { weight: 5, arbitrary: fc.record({ id: fc.uuid(), kind: fc.constant('burn' as const) }) },
      { weight: 1, arbitrary: fc.record({ id: fc.uuid(), kind: fc.constant('drop-water' as const) }) },
      {
        weight: 1,
        arbitrary: fc.record({
          id: fc.uuid(),
          kind: fc.constant('part-clouds' as const),
          side: fc.constantFrom('west' as const, 'east' as const),
        }),
      },
    );
    const warm = fc.record({ west: fc.nat(2), east: fc.nat(2) });
    const script = fc.array(fc.tuple(fc.array(intent, { maxLength: 3 }), warm), { maxLength: 500 });
    fc.assert(
      fc.property(fc.string(), script, (seed, beats) => {
        const run = () => {
          let state = createSky(seed);
          for (const [intents, received] of beats) {
            ({ state } = stepSky(state, intents, received));
            expect(audit(state.ledger)).toEqual([]);
            expect(state.raft.y).toBeGreaterThanOrEqual(0);
            expect(state.raft.y).toBeLessThanOrEqual(sky.ceiling);
            expect(Math.abs(state.raft.x)).toBeLessThanOrEqual(sky.edge);
          }
          return skyFingerprint(state);
        };
        expect(run()).toBe(run());
      }),
      { numRuns: 40 },
    );
  });
});

describe('three worlds together', () => {
  interface Keepers {
    coast?: (state: LinkState) => LinkIntents['coast'];
    reef?: (state: LinkState) => LinkIntents['reef'];
    sky?: (state: LinkState) => LinkIntents['sky'];
  }
  function play(seed: string, beats: number, { coast, reef: below, sky: above }: Keepers, start?: LinkState) {
    let state = start ?? createLink(seed);
    const sent: Transfer[] = [];
    const inputs: Inputs[] = [];
    for (let beat = 0; beat < beats; beat++) {
      const taken = {
        coast: coast?.(state) ?? [],
        reef: below?.(state) ?? [],
        sky: above ? (above(state) ?? null) : null,
      };
      inputs.push(taken);
      const step = stepLink(state, taken);
      ({ state } = step);
      sent.push(...step.sent);
      for (const world of [state.coast, state.reef, state.sky]) expect(audit(world.ledger)).toEqual([]);
    }
    return { state, sent, inputs };
  }
  const here = () => [];
  const pump: Keepers['reef'] = ({ beat }) => {
    const { x, y } = reef.chimneys.west;
    return [{ kind: 'current', from: { x, y: y - 200 }, to: { x, y }, id: `pump-${beat}` }];
  };
  const shine: Keepers['coast'] = ({ beat }) => {
    const { x, y } = law.beds.west;
    return [{ kind: 'beam', mode: 'narrow', aim: { x, y }, id: `beam-${beat}` }];
  };
  /** A raft held in the western column, to catch what rises there. */
  const hovering = (seed: string) => {
    const state = createLink(seed);
    state.sky.raft = { x: -270, y: 500, rise: 0 };
    state.sky.winds = [0, 0, 0, 0];
    return state;
  };
  const hover: Keepers['sky'] = ({ beat, sky: { raft } }) =>
    raft.y < 500 ? [{ kind: 'burn', id: `burn-${beat}` }] : [];

  it('sends nothing up until somebody is up there', () => {
    const { sent } = play('empty', 60, { coast: shine, reef: pump });
    expect(new Set(sent.map(({ route }) => route))).toEqual(new Set(['surface-light', 'reef-rain']));
  });

  it('shares the reef’s warm water between the sky and the coast, and makes none', () => {
    const without = play('share', 60, { reef: pump }, hovering('share')).sent;
    const withSky = play('share', 60, { reef: pump, sky: hover }, hovering('share')).sent;
    const count = (sent: Transfer[], route: string) => sent.filter((one) => one.route === route).length;
    const all = count(without, 'reef-rain');
    const rain = count(withSky, 'reef-rain');
    const caught = count(withSky, 'vent-warmth');
    expect(rain + caught).toBe(all);
    expect(caught).toBeGreaterThan(0);
    // It can never take more than its share, so the coast is never cut off.
    expect(rain).toBeGreaterThanOrEqual(Math.floor(all / sky.catchOneIn));
  });

  it('gives the raft lift and warmth from the lamp, and nothing it has not got', () => {
    const lit = play('lamp', 40, { coast: shine, sky: hover }, hovering('lamp'));
    const dark = play('lamp', 40, { coast: here, sky: hover }, hovering('lamp'));
    const store = (run: typeof lit) => balance(run.state.sky.ledger, 'heat', 'store');
    expect(store(lit)).toBeGreaterThan(store(dark));
    const given = lit.sent.filter(({ route }) => route === 'lamp-warmth').length;
    expect(-balance(lit.state.sky.ledger, 'heat', '~below')).toBeLessThanOrEqual(given);
  });

  it('turns dropped water into rain on the same side, a grain for a grain', () => {
    const once: Keepers['sky'] = ({ beat }) => (beat === 50 ? [{ kind: 'drop-water', id: 'drop' }] : []);
    const start = createLink('drop');
    move(start, 16);
    const { state, sent } = play('drop', 70, { sky: once }, start);
    const rain = sent.filter(({ route }) => route === 'cloud-rain');
    expect(rain).toHaveLength(sky.ballast);
    expect(rain.every(({ due, sent: at }) => due === at + routes['cloud-rain'].delayBeats)).toBe(true);
    expect(balance(state.sky.ledger, 'water', '~below')).toBe(sky.ballast);
  });
  function move({ sky: world }: LinkState, water: number) {
    world.ledger.water = { '~cloud': -water, tank: water };
  }

  it('brings moonlight to the kelp under parted clouds', () => {
    const part: NonNullable<Keepers['sky']> = ({ beat }) =>
      beat === 5 ? [{ kind: 'part-clouds', side: 'east', id: 'part' }] : [];
    const landed = (above: NonNullable<Keepers['sky']>) =>
      play('moon', 60, { sky: above }).state.reef.lit.east.landed;
    expect(landed(part) - landed(here)).toBe(sky.part.beats / sky.part.moonEvery);
  });

  it('changes what each keeper can do with the night, depending on where the raft goes', () => {
    const rainAt = (x: number) => {
      const start = hovering('choice');
      start.sky.raft = { x, y: 500, rise: 0 };
      const { state, sent } = play('choice', 120, { reef: pump, sky: hover }, start);
      return {
        rain: sent.filter(({ route }) => route === 'reef-rain').length,
        store: balance(state.sky.ledger, 'heat', 'store'),
      };
    };
    const [over, away] = [rainAt(-270), rainAt(0)];
    expect(columnAt({ x: 0, y: 500 })).toBeNull();
    expect(over.store).toBeGreaterThan(away.store);
    expect(over.rain).toBeLessThan(away.rain);
  });

  it('replays all three exactly', slow, () => {
    const fly: Keepers['sky'] = ({ beat, sky: world }) =>
      beat > 90 && beat < 120
        ? null
        : decideSky(viewSky(world)).map((action, i) => ({ ...action, id: `${beat}-${i}` }));
    const { state, inputs } = play('three', 300, { coast: shine, reef: pump, sky: fly });
    const told = reveal({ seed: 'three', inputs, cutAt: null }, state);
    expect(told.exact).toBe(true);
    expect(told.passages.length).toBeGreaterThan(3);
  });

  it('warms the air by itself whatever anybody does', () => {
    for (const side of ['west', 'east'] as const) {
      for (const seed of SEEDS) {
        const beats = naturalWarmth(seed, 1, side);
        expect(beats.size).toBeGreaterThan(0);
        expect(Math.max(...beats)).toBeLessThan(beatsPerTide);
      }
    }
  });
});
