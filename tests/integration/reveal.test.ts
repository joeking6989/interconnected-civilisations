import { describe, expect, it } from 'vitest';
import { tideFamily, type BedName } from '@holobiont/rules';
import { assign, blindLabel, CONDITIONS, reactive, recorded, reveal, type Inputs } from '@holobiont/reveal';
import { Scientist, watchCoast } from '@holobiont/scientist';
import {
  createLink,
  cutLink,
  stepLink,
  stream,
  viewCoast,
  type Intent,
  type LinkState,
  type ReefIntent,
  JOBS,
  type Job,
  type ReefState,
  type TownAction,
} from '@holobiont/simulation';
import { decide } from '../support/coast-pilot';
import { decideReef } from '../support/reef-pilot';

const { beatsPerTide, coast: law } = tideFamily;
const slow = { timeout: 120_000 };
const beam = (bed: BedName, id: string): Intent => {
  const { x, y } = law.beds[bed];
  return { kind: 'beam', mode: 'narrow', aim: { x, y }, id };
};

/** Plays a pair and keeps what was done, the way the server does. */
function record(
  seed: string,
  beats: number,
  coast: (state: LinkState) => Inputs['coast'],
  reef: (state: LinkState) => Inputs['reef'],
  cutAt: number | null = null,
) {
  let state = createLink(seed);
  const inputs: Inputs[] = [];
  const seen: LinkState[] = [];
  for (let beat = 0; beat < beats; beat++) {
    if (beat === cutAt) ({ state } = cutLink(state));
    const taken = { coast: coast(state), reef: reef(state) };
    inputs.push(taken);
    ({ state } = stepLink(state, taken));
    seen.push(state);
  }
  if (cutAt === beats) ({ state } = cutLink(state));
  return { recording: { seed, inputs, cutAt }, state, seen };
}
const quiet = () => [];
/** A keeper who changes their town round every night and takes whatever a boat offers. */
const townDay = ({ tideBeat, town }: Pick<LinkState['coast'], 'tideBeat' | 'town'>): TownAction[] =>
  tideBeat !== 10
    ? []
    : [
        ...town.hands.map(({ name }, i) => ({
          kind: 'assign' as const,
          hand: name,
          job: JOBS[(i + town.trips) % JOBS.length] as Job,
        })),
        ...town.offers.slice(0, 1).map(({ id }) => ({ kind: 'agree' as const, offer: id })),
        { kind: 'start-tool' as const },
      ];

describe('the reveal', () => {
  it('plays a busy pair again exactly, with somebody away for part of it', slow, () => {
    const id = <T>(action: T, i: number) => ({ ...action, id: `a-${i}` });
    const { recording, state } = record(
      'busy',
      beatsPerTide * 2 + 50,
      ({ beat, coast }) =>
        beat > 300 && beat < 340 ? null : [...decide(coast, { wood: 'willows' }), ...townDay(coast)].map(id),
      ({ reef }) => [...decideReef(reef), ...townDay(reef)].map(id),
      beatsPerTide * 2 + 50,
    );
    const told = reveal(recording, state);
    expect(told.exact).toBe(true);
    expect(told.beats).toBe(beatsPerTide * 2 + 50);
  });

  it('says so when the saved worlds do not match what was recorded', () => {
    const { recording, state } = record('forged', 60, quiet, quiet);
    expect(reveal(recording, state).exact).toBe(true);
    expect(reveal(recording, { ...state, coast: { ...state.coast, nights: 9 } }).exact).toBe(false);
  });

  it('shows what one hold of the lamp did, by taking only that hold away', () => {
    const holding = (beat: number) => (beat >= 130 && beat < 134) || (beat >= 160 && beat < 164);
    const { recording, state } = record(
      'light',
      beatsPerTide - 1,
      ({ beat }) => (holding(beat) ? [beam('west', `${beat}`)] : []),
      quiet,
    );
    const { passages, differences } = reveal(recording, state);
    expect(passages).toMatchObject([
      { route: 'surface-light', place: 'west', sent: 130, due: 134, beats: 4, arrived: 4, clock: [1, 130] },
      { route: 'surface-light', place: 'west', sent: 160, due: 164, beats: 4, arrived: 4, clock: [1, 160] },
    ]);
    for (const { side, changed } of differences) {
      expect(side).toBe('reef');
      const light = changed.find(({ gauge }) => gauge === 'west-light');
      expect((light?.with ?? 0) - (light?.without ?? 0)).toBe(4);
      expect(changed.some(({ gauge }) => gauge === 'east-light')).toBe(false);
    }
    expect(differences).toHaveLength(2);
  });

  it('shows that light nobody received changed nothing', () => {
    const { recording, state } = record(
      'missed',
      60,
      ({ beat }) => (beat >= 20 && beat < 24 ? [beam('east', `${beat}`)] : []),
      ({ beat }) => (beat >= 24 && beat < 40 ? null : []),
    );
    const { passages, differences, exact } = reveal(recording, state);
    expect(exact).toBe(true);
    expect(passages).toMatchObject([{ beats: 4, arrived: 0 }]);
    expect(differences).toEqual([]);
  });

  it('includes what the river did, though nobody meant it', () => {
    const fell = [{ kind: 'fell-willow' as const, id: 'w' }];
    const { recording, state } = record(
      'river',
      beatsPerTide - 1,
      ({ beat }) => (beat === 0 ? fell : []),
      quiet,
    );
    const { passages, differences } = reveal(recording, state);
    expect(passages).toMatchObject([{ route: 'river-silt', beats: 8, arrived: 8 }]);
    const light = differences[0]?.changed.find(({ gauge }) => gauge === 'west-light');
    expect((light?.without ?? 0) - (light?.with ?? 0)).toBe(8);
  });
});

describe('the study controls', () => {
  const SEEDS = Array.from({ length: 12 }, (_, i) => `control-${i}`);
  const TIDES = 5;
  /** A coast keeper who sends uneven bursts in about half of the stretches. */
  const bursts = (seed: string) => (beat: number) =>
    stream(seed, `stretch/${Math.floor(beat / 24)}`)(0, 1) === 1 && beat % 12 < 3 ? 'west' : null;
  const pair = (
    seed: string,
    sends: (beat: number) => BedName | null,
    reef: (state: ReefState) => ReefIntent[],
  ) =>
    record(
      seed,
      TIDES * beatsPerTide,
      ({ beat }) => {
        const bed = sends(beat);
        return bed ? [beam(bed, `${beat}`)] : [];
      },
      (state) => reef(state.reef),
    );
  const pumped = (inputs: readonly Inputs[]) =>
    inputs.flatMap(({ reef }, beat) => (reef && reef.length > 0 ? [beat] : []));
  const verdict = ({ seen }: ReturnType<typeof pair>) => {
    const scientist = new Scientist();
    for (const { coast } of seen) scientist.observe(watchCoast(viewCoast(coast)));
    return scientist.report().verdict;
  };

  it('gives each condition out equally, in an order set beforehand, under a label that hides it', () => {
    const given = Array.from({ length: 60 }, (_, seat) => assign('pilot', seat));
    for (const condition of CONDITIONS) expect(given.filter((one) => one === condition)).toHaveLength(20);
    expect(given).toEqual(Array.from({ length: 60 }, (_, seat) => assign('pilot', seat)));
    const labels = given.map((_, seat) => blindLabel('pilot', seat));
    expect(new Set(labels).size).toBe(60);
    expect(labels.join()).not.toMatch(/live|recorded|reactive/);
  });

  it('has a recorded neighbour who cannot respond, and a reactive one who does nothing else', slow, () => {
    const results = { recorded: 0, reactive: 0 };
    const pumps = { recorded: 0, reactive: 0 };
    for (const seed of SEEDS) {
      const other = pair(`${seed}/elsewhere`, bursts(`${seed}/elsewhere`), reactive(seed));
      const schedule = new Map(pumped(other.recording.inputs).map((beat) => [beat, 'west' as const]));

      const busy = pair(seed, bursts(seed), recorded(schedule));
      const still = pair(seed, () => null, recorded(schedule));
      expect(pumped(busy.recording.inputs)).toEqual(pumped(still.recording.inputs));

      const answered = pair(seed, bursts(seed), reactive(seed));
      const ignored = pair(seed, () => null, reactive(seed));
      expect(pumped(ignored.recording.inputs).length).toBeLessThan(
        pumped(answered.recording.inputs).length / 4,
      );

      pumps.recorded += pumped(busy.recording.inputs).length;
      pumps.reactive += pumped(answered.recording.inputs).length;
      results.recorded += Number(verdict(busy) === 'answer');
      results.reactive += Number(verdict(answered) === 'answer');
    }
    console.info(
      `called an answer: ${JSON.stringify(results)} of ${SEEDS.length}, pumps ${JSON.stringify(pumps)}`,
    );
    // Neither is busier than the other, so how much it rains gives nothing away.
    expect(Math.abs(pumps.recorded / pumps.reactive - 1)).toBeLessThan(0.25);
    expect(results.recorded).toBeLessThanOrEqual(1);
    expect(results.reactive).toBeGreaterThanOrEqual(SEEDS.length * 0.75);
  });
});
