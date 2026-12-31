import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { tideFamily } from '@holobiont/rules';
import {
  audit,
  balance,
  canonical,
  createLink,
  cutLink,
  stepLink,
  viewCoast,
  viewReef,
  type Intent,
  type LinkState,
  type LinkStep,
  type ReefIntent,
} from '@holobiont/simulation';
import { decideReef, playReef } from '../support/reef-pilot';
import { decide } from '../support/coast-pilot';

const beam = (beat: number, bed: 'west' | 'east' = 'west'): Intent => {
  const { x, y } = tideFamily.coast.beds[bed];
  return { id: `beam-${beat}`, kind: 'beam', mode: 'narrow', aim: { x, y } };
};
const pump = (beat: number, side: 'west' | 'east' = 'east'): ReefIntent => {
  const { x, y } = tideFamily.reef.chimneys[side];
  return { id: `pump-${beat}`, kind: 'current', from: { x, y: y - 200 }, to: { x, y } };
};

interface Hands {
  readonly beam?: readonly number[];
  readonly pump?: readonly number[];
  readonly bed?: 'west' | 'east';
  readonly coastAway?: readonly number[];
  readonly reefAway?: readonly number[];
  readonly cutAt?: number;
}

function run(seed: string, beats: number, hands: Hands) {
  let state: LinkState = createLink(seed);
  const steps: LinkStep[] = [];
  const cut: ReturnType<typeof cutLink>['settled'] = [];
  for (let beat = 0; beat < beats; beat++) {
    if (beat === hands.cutAt) {
      const ended = cutLink(state);
      cut.push(...ended.settled);
      ({ state } = ended);
    }
    const step = stepLink(state, {
      coast: hands.coastAway?.includes(beat)
        ? null
        : hands.beam?.includes(beat)
          ? [beam(beat, hands.bed)]
          : [],
      reef: hands.reefAway?.includes(beat) ? null : hands.pump?.includes(beat) ? [pump(beat)] : [],
    });
    steps.push(step);
    ({ state } = step);
  }
  return { state, steps, cut };
}

/** Beats on which one run received more than another run that differs only in what was sent. */
const extraLight = (sent: LinkStep[], quiet: LinkStep[], bed: 'west' | 'east' = 'west') =>
  sent.flatMap((step, beat) =>
    (step.reef?.state.shining[bed] ?? 0) > (quiet[beat]?.reef?.state.shining[bed] ?? 0) ? [beat] : [],
  );
const extraRain = (sent: LinkStep[], quiet: LinkStep[]) =>
  sent.flatMap((step, beat) =>
    (step.coast?.state.raining.east ?? 0) > (quiet[beat]?.coast?.state.raining.east ?? 0) ? [beat] : [],
  );

describe('the weather between two worlds', () => {
  it('matches the blueprint example in both directions', () => {
    const quiet = run('example', 30, {}).steps;
    const { steps } = run('example', 30, { beam: [0, 1, 4], pump: [10, 11, 14] });
    expect(extraLight(steps, quiet)).toEqual([4, 5, 8]);
    expect(extraRain(steps, quiet)).toEqual([16, 17, 20]);
  });

  it('keeps any legal rhythm exactly, whoever plays it', () => {
    const rhythm = fc.uniqueArray(fc.integer({ min: 0, max: 60 }), { maxLength: 20 });
    fc.assert(
      fc.property(fc.string(), rhythm, rhythm, (seed, beamed, pumped) => {
        const quiet = run(seed, 80, {}).steps;
        const { steps } = run(seed, 80, { beam: beamed, pump: pumped });
        const accepted = (side: 'coast' | 'reef') =>
          steps.flatMap((step, beat) => (step[side]?.outcomes.some((one) => one.accepted) ? [beat] : []));
        const { routes } = tideFamily;
        expect(extraLight(steps, quiet)).toEqual(
          accepted('coast').map((b) => b + routes['surface-light'].delayBeats),
        );
        expect(extraRain(steps, quiet)).toEqual(
          accepted('reef').map((b) => b + routes['reef-rain'].delayBeats),
        );
      }),
      { numRuns: 40 },
    );
  });

  it('sends light to the bed it was steered to and nowhere else', () => {
    const quiet = run('steer', 20, {}).steps;
    const { steps } = run('steer', 20, { beam: [2], bed: 'east' });
    expect(extraLight(steps, quiet, 'east')).toEqual([6]);
    expect(extraLight(steps, quiet, 'west')).toEqual([]);
  });

  it('never answers by itself', () => {
    const { steps } = run('silence', 200, { beam: Array.from({ length: 100 }, (_, i) => i) });
    expect(steps.flatMap(({ sent }) => sent).every(({ route }) => route === 'surface-light')).toBe(true);
    const quiet = run('silence', 200, {}).steps;
    expect(extraRain(steps, quiet)).toEqual([]);
  });

  it('replays exactly', () => {
    const hands = { beam: [3, 4, 9, 30], pump: [5, 12, 13] };
    expect(canonical(run('again', 60, hands).state)).toBe(canonical(run('again', 60, hands).state));
  });
});

describe('when somebody is away', () => {
  it('drops what lands while they are gone, and never delivers it late in a burst', () => {
    const { steps } = run('gap', 30, { beam: [0, 1, 2, 3], reefAway: [4, 5] });
    const settled = steps.flatMap(({ settled: list }) => list);
    expect(settled.map(({ end }) => end)).toEqual(['missed', 'missed', 'arrived', 'arrived']);
    expect(settled.filter(({ end }) => end === 'arrived').map(({ due }) => due)).toEqual([6, 7]);
  });

  it('shelters their world without moving it', () => {
    const before = run('shelter', 10, {}).state;
    let state = before;
    for (let beat = 0; beat < 50; beat++) ({ state } = stepLink(state, { coast: [], reef: null }));
    expect(state.reef).toEqual(before.reef);
    expect(state.coast.beat).toBe(before.coast.beat + 50);
  });

  it('cuts the link for good, loses what was on its way, and lets both worlds carry on', () => {
    const { steps, cut, state } = run('cut', 40, { beam: [0, 1, 2, 3, 6, 7, 20], cutAt: 6 });
    expect(cut.map(({ end }) => end)).toEqual(['blocked', 'blocked']);
    expect(steps.slice(6).flatMap(({ settled, sent }) => [...settled, ...sent])).toEqual([]);
    expect(state.reef.beat).toBe(40);
  });
});

describe('what each keeper can see', () => {
  it('holds nothing about the other world, the future or where anything came from', () => {
    const { state } = run('private', 60, { beam: [0, 1, 4], pump: [2, 3] });
    const quiet = run('private', 60, {}).state;
    for (const view of [viewCoast(state.coast), viewReef(state.reef)]) {
      const text = JSON.stringify(view);
      expect(text).not.toContain('private');
      expect(text).not.toMatch(/"~|seed|outcomes|due|received|natural|transfer/);
    }
    expect(Object.keys(viewReef(state.reef)).sort()).toEqual(Object.keys(viewReef(quiet.reef)).sort());
  });

  it('leaves a linked world exactly as playable alone as an unlinked one', { timeout: 60_000 }, () => {
    let state = createLink('solo');
    for (let beat = 0; beat < 480; beat++) {
      const reef = decideReef(state.reef).map((action, i) => ({ ...action, id: `${beat}-${i}` }));
      ({ state } = stepLink(state, { coast: null, reef }));
    }
    const alone = playReef('solo/reef', 2, {}, 'solo').at(-1)?.state;
    expect(state.reef).toEqual(alone);
  });
});

describe('what the neighbour changes', () => {
  it('turns light from the coast into air that would not otherwise exist', () => {
    const sent = run('gift', 60, { beam: Array.from({ length: 40 }, (_, i) => i) }).state.reef;
    const quiet = run('gift', 60, {}).state.reef;
    const made = (reef: typeof sent) => -balance(reef.ledger, 'oxygen', '~kelp');
    const arrived = -balance(sent.ledger, 'light', '~sun') + balance(quiet.ledger, 'light', '~sun');
    expect(arrived).toBeGreaterThan(20);
    expect(made(sent) - made(quiet)).toBe(arrived);
  });

  it('keeps both ledgers balanced while two scripted keepers play at once', { timeout: 60_000 }, () => {
    let state = createLink('busy');
    for (let beat = 0; beat < 480; beat++) {
      const id = <T>(action: T, i: number) => ({ ...action, id: `${beat}-${i}` });
      ({ state } = stepLink(state, {
        coast: decide(state.coast, { scout: true }).map(id),
        reef: beat % 9 < 3 ? [pump(beat, 'west')] : decideReef(state.reef).map(id),
      }));
      expect([...audit(state.coast.ledger), ...audit(state.reef.ledger)]).toEqual([]);
    }
  });
});
