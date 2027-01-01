import { describe, expect, it } from 'vitest';
import { tideFamily } from '@holobiont/rules';
import { HOME_GUIDE, Scientist, watchCoast, watchReef, WINDOW, type Sighting } from '@holobiont/scientist';
import {
  createCoast,
  createLink,
  naturalRain,
  stream,
  viewCoast,
  viewReef,
  stepCoast,
} from '@holobiont/simulation';

const { beatsPerTide } = tideFamily;
const SEEDS = Array.from({ length: 40 }, (_, i) => `science-${i}`);
const TIDES = 5;

type Answer = (sent: readonly boolean[], beat: number) => boolean;
const slow = { timeout: 60_000 };
const never: Answer = () => false;
/** A neighbour who answers most signals 9 beats later. This stands in for a person, and is only a test fixture. */
const nineLater =
  (seed: string): Answer =>
  (sent, beat) =>
    sent[beat - 9] === true && stream(seed, `reply/${beat}`)(0, 9) < 8;

/** Real natural rain over a coast, plus whatever a fixture sends back. */
function watch(seed: string, signals: (beat: number) => boolean, answer: Answer, tides = TIDES) {
  const scientist = new Scientist();
  const sent: boolean[] = [];
  const sightings: Sighting[] = [];
  const rain = Array.from({ length: tides }, (_, tide) => naturalRain(seed, tide)).flat();
  for (let beat = 0; beat < tides * beatsPerTide; beat++) {
    sent.push(signals(beat));
    const wet = (rain[beat] ?? 0) > 0;
    const sighting = {
      beat,
      tideBeat: beat % beatsPerTide,
      seen: [wet || answer(sent, beat), wet],
      sent: sent[beat] === true,
      calm: true,
    } as const;
    sightings.push(sighting);
    scientist.observe(sighting);
  }
  return { scientist, sightings };
}
/** Uneven bursts in about half of the stretches, chosen by the seed, so there are quiet ones to compare with. */
const bursts = (seed: string) => (beat: number) =>
  stream(seed, `burst/${Math.floor(beat / WINDOW)}`)(0, 1) === 1 && stream(seed, `send/${beat}`)(0, 5) === 0;

describe('a scientist watching nothing but weather', () => {
  it('almost never mistakes it for an answer, however busy its keeper is', slow, () => {
    const fooled = SEEDS.filter((seed) => {
      const { verdict } = watch(seed, bursts(seed), never).scientist.report();
      return verdict === 'answer' || verdict === 'unchecked';
    });
    console.info(`weather only: ${fooled.length} of ${SEEDS.length} mistaken`);
    expect(fooled.length).toBeLessThanOrEqual(SEEDS.length * 0.05);
  });
});

describe('a scientist whose signals are answered', () => {
  it('works it out from predictions it made first, and not from one lucky streak', slow, () => {
    const found = SEEDS.filter((seed) => {
      const report = watch(seed, bursts(seed), nineLater(seed)).scientist.report();
      return report.verdict === 'answer' && report.delay !== null;
    });
    console.info(`answered: ${found.length} of ${SEEDS.length} worked out`);
    expect(found.length).toBeGreaterThanOrEqual(SEEDS.length * 0.8);
  });

  it('calls sightings better than a plain list of what has been seen so far', slow, () => {
    let [science, notebook, tests] = [0, 0, 0];
    for (const seed of SEEDS) {
      const { scientist, sightings } = watch(seed, bursts(seed), nineLater(seed));
      let hits = 0;
      const running = sightings.map(({ seen }) => (hits += Number(seen[0]) + Number(seen[1])));
      for (const { id, expected, seen } of scientist.report().tests) {
        const start = 72 + (id - 1) * WINDOW;
        const share = (running[start - 1] ?? 0) / start;
        science += Math.abs(expected.answer - seen);
        notebook += Math.abs(share * WINDOW - seen);
        tests++;
      }
    }
    console.info(
      `mean miss per test over ${tests} tests: scientist ${(science / tests).toFixed(2)}, list ${(notebook / tests).toFixed(2)}`,
    );
    expect(science).toBeLessThan(notebook);
  });

  it('will not call it an answer until it has also watched a stretch with nothing sent', slow, () => {
    const always = (beat: number) => beat % 7 === 0 || beat % 11 === 0;
    for (const seed of SEEDS) {
      const { verdict } = watch(seed, always, nineLater(seed)).scientist.report();
      expect(verdict, seed).not.toBe('answer');
    }
  });
});

describe('a scientist who has been misled', () => {
  /** Showers that happen to follow the keeper's signals for three tides, and then carry on without any. */
  const showers = (beat: number) => [30, 90, 150].includes(beat % 180) || [31, 92, 153].includes(beat % 180);
  const run = (tides: number, sendUntil: number) => {
    const scientist = new Scientist();
    for (let beat = 0; beat < tides * beatsPerTide; beat++) {
      const wet = showers(beat - 9);
      const sent = beat < sendUntil && showers(beat);
      scientist.observe({ beat, tideBeat: beat % beatsPerTide, seen: [wet, wet], sent, calm: true });
    }
    return scientist.report().evidence.answer;
  };

  it('changes its mind once the keeper goes dark and the showers keep coming', () => {
    const before = run(4, Infinity);
    const after = run(7, 4 * beatsPerTide);
    expect(before).toBeGreaterThan(0);
    expect(after).toBeLessThan(before);
  });
});

describe('what it writes down', () => {
  const quiet = (beat: number, change: Partial<Sighting> = {}): Sighting => ({
    beat,
    tideBeat: beat % beatsPerTide,
    seen: [false, false],
    sent: false,
    calm: true,
    ...change,
  });
  const busy = () => {
    const scientist = new Scientist();
    for (let beat = 0; beat < 300; beat++) scientist.observe(quiet(beat, { sent: beat % 13 === 0 }));
    return scientist;
  };

  it('throws away a test it did not see the whole of, and never counts the gap as silence', () => {
    const scientist = busy();
    const { tests, gaps } = scientist.report();
    scientist.observe(quiet(340));
    expect(scientist.report().gaps).toBe(gaps + 1);
    expect(scientist.report().tests).toEqual(tests);
    const [before, after] = scientist.write().beats.slice(-2);
    expect((after?.at ?? 0) - (before?.at ?? 0)).toBe(41);
  });

  it('takes back everything a struck test said, and can put it back', () => {
    const scientist = busy();
    const before = scientist.report().evidence;
    const [first] = scientist.report().tests;
    scientist.strike(first?.id ?? 0);
    expect(scientist.report().evidence.answer).toBeCloseTo(before.answer - (first?.lean.answer ?? 0), 9);
    scientist.strike(first?.id ?? 0, false);
    expect(scientist.report().evidence).toEqual(before);
  });

  it('survives being put away and picked up again, corrections and all', () => {
    const scientist = busy();
    scientist.strike(2);
    const again = new Scientist(JSON.parse(JSON.stringify(scientist.write())));
    expect(again.report().tests).toEqual(scientist.report().tests);
    expect(again.report().evidence).toEqual(scientist.report().evidence);
    again.observe(quiet(0));
    for (let beat = 1; beat <= WINDOW; beat++) again.observe(quiet(beat));
    expect(again.report().tests.length).toBe(scientist.report().tests.length + 1);
  });

  it('tests everything again when the field guide changes', () => {
    const scientist = busy();
    const { tests } = scientist.report();
    scientist.adopt({ ...HOME_GUIDE, version: '1.1.0', partsOfTide: 12 });
    expect(scientist.report()).toMatchObject({ outdated: tests.length, verdict: 'watching' });
    expect(scientist.report().evidence.answer).toBe(0);
  });

  it('suggests one thing at a time, takes no for an answer, and says nothing while there is trouble', () => {
    const scientist = busy();
    const { idea } = scientist.report();
    expect(idea).not.toBeNull();
    scientist.dismiss(idea ?? 'dark');
    expect(scientist.report().idea).not.toBe(idea);
    scientist.observe(quiet(300, { calm: false }));
    expect(scientist.report().idea).toBeNull();
    scientist.accept('dark');
    for (let beat = 301; beat < 301 + WINDOW; beat++) scientist.observe(quiet(beat));
    expect(scientist.report().tests.at(-1)?.experiment).toBe('dark');
    expect(scientist.report().trying).toBeNull();
  });
});

describe('what it is allowed to see', () => {
  it('is only what one keeper sees, so two scientists share nothing', () => {
    const link = createLink('private-seed');
    const [coast, reef] = [new Scientist(), new Scientist()];
    coast.observe(watchCoast(viewCoast(link.coast)));
    const untouched = JSON.stringify(reef.write());
    for (let i = 0; i < 5; i++) coast.observe({ ...watchCoast(viewCoast(link.coast)), beat: i + 1 });
    expect(JSON.stringify(reef.write())).toBe(untouched);
    reef.observe(watchReef(viewReef(link.reef)));
    expect(JSON.stringify([coast.write(), reef.write()])).not.toMatch(/private-seed|silt|route|bank|storm/);
  });

  it('knows its own signals only by what its own lamp did', () => {
    let state = createCoast('lamp');
    const { west } = tideFamily.coast.beds;
    ({ state } = stepCoast(state, [
      { id: 'a', kind: 'beam', mode: 'narrow', aim: { x: west.x, y: west.y } },
    ]));
    expect(watchCoast(viewCoast(state)).sent).toBe(true);
    ({ state } = stepCoast(state, [{ id: 'b', kind: 'beam', mode: 'narrow', aim: { x: 0, y: 600 } }]));
    expect(watchCoast(viewCoast(state)).sent).toBe(false);
  });
});
