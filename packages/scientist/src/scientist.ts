import { tideFamily } from '@holobiont/rules';
import guideFile from '../guide/local-ecology.json';
import {
  DELAYS,
  experience,
  fit,
  foresee,
  predict,
  THEORIES,
  type Beat,
  type Fit,
  type TheoryName,
} from './theories';
import { PLACES, type Sighting } from './watch';

/** Beats in one test. Ten to a tide. */
export const WINDOW = 24;
/** Beats of watching before the first prediction. */
const WARM_UP = 72;
/** Beats kept in memory: four tides. */
const MEMORY = tideFamily.beatsPerTide * 4;
const TESTS_KEPT = 40;
/** Odds of about 20 to 1, in the natural log. */
const CONVINCED = 3;
const RIVAL_GAP = 2;
/** The rhythm it suggests: uneven, so ordinary weather is unlikely to copy it. */
export const RHYTHM = [0, 1, 4] as const;

export interface Guide {
  readonly title: string;
  readonly version: string;
  readonly dated: string;
  readonly partsOfTide: number;
}
export const HOME_GUIDE: Guide = guideFile;

export type Experiment = 'dark' | 'signal';

/** A prediction that was written down first and then scored. */
export interface Test {
  readonly id: number;
  /** The part of the tide it covered. */
  readonly tideBeat: number;
  /** Sightings each theory called for, one beat ahead, using numbers fixed before the test began. */
  readonly expected: Readonly<Record<TheoryName, number>>;
  readonly seen: number;
  readonly sentBeats: number;
  /** How much better than plain weather each theory called it, in log odds. */
  readonly lean: Readonly<Record<TheoryName, number>>;
  /** The delay the answer theory was betting on. */
  readonly delay: number;
  readonly experiment: Experiment | null;
  /** The guide it was made with. An older one needs testing again. */
  readonly guide: string;
  /** The keeper says this one should not count. */
  readonly struck: boolean;
}

export type Verdict =
  /** Not enough tests yet. */
  | 'watching'
  /** Weather explains everything seen so far. */
  | 'weather'
  | 'cycle'
  | 'answer'
  /** Looks like an answer, but it has never been checked against a stretch with nothing sent. */
  | 'unchecked'
  /** Two theories are doing about as well as each other. */
  | 'torn';

export interface Report {
  readonly verdict: Verdict;
  readonly evidence: Readonly<Record<TheoryName, number>>;
  readonly tests: readonly Test[];
  /** Tests that went against the leading theory. */
  readonly against: readonly number[];
  /** Tests lost because part of them went unwatched. */
  readonly gaps: number;
  /** Tests made with an older guide, which no longer count. */
  readonly outdated: number;
  readonly delay: readonly [number, number] | null;
  readonly period: number | null;
  /** What each theory expects of the test now running. */
  readonly expecting: Readonly<Record<TheoryName, number>> | null;
  /** Something small to try next, or null while there is trouble to deal with. */
  readonly idea: Experiment | null;
  readonly trying: Experiment | null;
  readonly guide: Guide;
}

/** All that is ever written down. It holds one keeper's own sightings and nothing else. */
export interface Memory {
  readonly format: 1;
  readonly clock: number;
  readonly beats: readonly Beat[];
  readonly tests: readonly Test[];
  readonly gaps: number;
  readonly dismissed: Experiment | null;
}

interface Running {
  readonly id: number;
  readonly start: number;
  readonly tideBeat: number;
  readonly fits: Readonly<Record<TheoryName, Fit>>;
  readonly experiment: Experiment | null;
}

const each = <Value>(make: (theory: TheoryName) => Value) =>
  Object.fromEntries(THEORIES.map((theory) => [theory, make(theory)])) as Record<TheoryName, Value>;

/**
 * One keeper's scientist. It watches what they can see, writes a prediction down before each test, scores it, and
 * suggests whichever small experiment would best tell its theories apart. It never acts, and never says who or why.
 */
export class Scientist {
  private clock = 0;
  private lastBeat: number | null = null;
  private history = new Map<number, Beat>();
  private tests: Test[] = [];
  private gaps = 0;
  private running: Running | null = null;
  private trying: Experiment | null = null;
  private dismissed: Experiment | null = null;
  private calm = false;

  constructor(
    memory: Memory | null = null,
    private guide: Guide = HOME_GUIDE,
  ) {
    if (!memory) return;
    // Time away is unwatched time, so the clock jumps further than any theory looks back.
    this.clock = memory.clock + WINDOW * 4;
    this.history = new Map(memory.beats.map((beat) => [beat.at, beat]));
    this.tests = [...memory.tests];
    this.gaps = memory.gaps;
    this.dismissed = memory.dismissed;
  }

  observe({ beat, tideBeat, seen, sent, calm }: Sighting): void {
    if (beat === this.lastBeat) return;
    const next = this.lastBeat !== null && beat === this.lastBeat + 1;
    const missed = this.lastBeat !== null && beat > this.lastBeat ? beat - this.lastBeat : WINDOW * 4;
    this.clock += next ? 1 : missed;
    this.lastBeat = beat;
    this.calm = calm;
    if (!next && this.running) {
      this.running = null;
      this.gaps++;
    }
    // The prediction is fixed here, before this beat is looked at.
    if (!this.running && this.history.size >= WARM_UP) this.register(tideBeat);
    this.history.set(this.clock, { at: this.clock, tideBeat, seen, sent });
    if (this.running && this.clock - this.running.start === WINDOW - 1) this.score(this.running);
    for (const at of this.history.keys()) {
      if (this.history.size <= MEMORY) break;
      this.history.delete(at);
    }
  }

  private register(tideBeat: number): void {
    const { partsOfTide } = this.guide;
    this.running = {
      id: (this.tests.at(-1)?.id ?? 0) + 1,
      start: this.clock,
      tideBeat,
      fits: each((theory) => fit(theory, this.history, partsOfTide)),
      experiment: this.trying,
    };
  }

  private score({ id, start, tideBeat, fits, experiment }: Running): void {
    const { partsOfTide } = this.guide;
    const expected = each(() => 0);
    const fitted = each(() => 0);
    let [seen, sentBeats] = [0, 0];
    for (let at = start; at < start + WINDOW; at++) {
      const beat = this.history.get(at) as Beat;
      const before = this.history.get(at - 1);
      sentBeats += Number(beat.sent);
      PLACES.forEach((_, place) => {
        const falling = before?.seen[place] === true;
        const calls = each((theory) =>
          before ? predict(fits[theory], beat, this.history, place, falling, partsOfTide) : null,
        );
        const happened = beat.seen[place] === true;
        seen += Number(happened);
        // A beat one theory cannot call is left out for all of them, so none is judged on easier beats.
        if (THEORIES.some((theory) => calls[theory] === null)) return;
        for (const theory of THEORIES) {
          const call = calls[theory] as number;
          expected[theory] += call;
          fitted[theory] += Math.log(happened ? call : 1 - call);
        }
      });
    }
    const lean = each((theory) => fitted[theory] - fitted.weather);
    const delay = fits.answer.setting;
    const { version } = this.guide;
    const done = {
      id,
      tideBeat,
      expected,
      seen,
      sentBeats,
      lean,
      delay,
      experiment,
      guide: version,
      struck: false,
    };
    this.tests = [...this.tests, done].slice(-TESTS_KEPT);
    this.running = null;
    if (experiment) this.trying = null;
  }

  private get counted(): Test[] {
    return this.tests.filter(({ struck, guide }) => !struck && guide === this.guide.version);
  }

  report(): Report {
    const { counted, running, guide } = this;
    const evidence = each((theory) => counted.reduce((sum, { lean }) => sum + lean[theory], 0));
    const [best, rival] = (['cycle', 'answer'] as const).toSorted((a, b) => evidence[b] - evidence[a]) as [
      'cycle' | 'answer',
      'cycle' | 'answer',
    ];
    const checked =
      counted.some(({ sentBeats }) => sentBeats === 0) &&
      counted.filter(({ sentBeats }) => sentBeats > 0).length >= 2;
    let verdict: Verdict;
    if (counted.length < 4) verdict = 'watching';
    else if (evidence[best] < CONVINCED) verdict = counted.length < 8 ? 'watching' : 'weather';
    else if (evidence[best] - evidence[rival] < RIVAL_GAP) verdict = 'torn';
    else verdict = best === 'answer' && !checked ? 'unchecked' : best;

    const leading = verdict === 'cycle' ? 'cycle' : 'answer';
    const fits = running?.fits ?? null;
    return {
      verdict,
      evidence,
      tests: this.tests,
      against: counted.filter(({ lean }) => lean[leading] < -0.5).map(({ id }) => id),
      gaps: this.gaps,
      outdated: this.tests.filter(({ guide: made }) => made !== guide.version).length,
      delay: verdict === 'answer' || verdict === 'unchecked' ? this.delay : null,
      period: verdict === 'cycle' && fits ? fits.cycle.setting : null,
      expecting: fits && each((theory) => this.imagine(fits[theory], 'dark')),
      idea: this.calm && !this.trying && fits ? this.choose(fits) : null,
      trying: this.trying,
      guide,
    };
  }

  private get delay(): readonly [number, number] {
    return DELAYS[this.counted.at(-1)?.delay ?? 0] ?? DELAYS[0];
  }

  /** The next test's beats, if the keeper went along with one experiment from now on. */
  private ahead(experiment: Experiment): { beats: Beat[]; history: Map<number, Beat> } {
    const history = new Map(this.history);
    const now = this.history.get(this.clock);
    const beats = Array.from({ length: WINDOW }, (_, i): Beat => {
      const at = this.clock + 1 + i;
      const tideBeat = ((now?.tideBeat ?? 0) + 1 + i) % tideFamily.beatsPerTide;
      const sent = experiment === 'signal' && RHYTHM.some((offset) => offset === i % 12);
      const beat = { at, tideBeat, seen: [false, false], sent } as const;
      history.set(at, beat);
      return beat;
    });
    return { beats, history };
  }

  /** What a theory expects on each beat ahead, for one place. */
  private lookAhead(
    theory: Fit,
    { beats, history }: ReturnType<Scientist['ahead']>,
    place: number,
  ): number[] {
    const now = this.history.get(this.clock)?.seen[place] === true;
    return foresee(theory, beats, history, place, now, this.guide.partsOfTide);
  }

  private imagine(theory: Fit, experiment: Experiment): number {
    const ahead = this.ahead(experiment);
    return PLACES.flatMap((_, place) => this.lookAhead(theory, ahead, place)).reduce(
      (sum, call) => sum + call,
      0,
    );
  }

  /** Whichever experiment the theories disagree about most, or have seen least of. */
  private choose(fits: Running['fits']): Experiment | null {
    const { partsOfTide } = this.guide;
    const worth = (experiment: Experiment) => {
      const ahead = this.ahead(experiment);
      const split = PLACES.reduce((sum, _, place) => {
        const calls = each((theory) => this.lookAhead(fits[theory], ahead, place));
        return calls.answer.reduce(
          (more, answer, i) =>
            more + (answer - (calls.weather[i] ?? 0)) ** 2 + (answer - (calls.cycle[i] ?? 0)) ** 2,
          sum,
        );
      }, 0);
      const unknown = ahead.beats.reduce(
        (sum, beat) => sum + 1 / (1 + experience(fits.answer, beat, ahead.history, partsOfTide)),
        0,
      );
      return split + unknown;
    };
    const ranked = (['dark', 'signal'] as const).toSorted((a, b) => worth(b) - worth(a));
    return ranked.find((experiment) => experiment !== this.dismissed) ?? null;
  }

  /** The keeper agrees to try something. They still have to do it themselves. */
  accept(experiment: Experiment): void {
    this.trying = experiment;
    this.dismissed = null;
    // A test already running was predicted without it, so it is dropped and a fresh one is written down.
    this.running = null;
  }

  dismiss(experiment: Experiment): void {
    this.dismissed = experiment;
    this.trying = null;
  }

  /** The keeper knows better about one test. Everything it said is taken back out. */
  strike(id: number, struck = true): void {
    this.tests = this.tests.map((test) => (test.id === id ? { ...test, struck } : test));
  }

  /** A new guide changes what counts as ordinary weather, so everything tested under the old one has to be tested again. */
  adopt(guide: Guide): void {
    if (guide.version === this.guide.version) return;
    this.guide = guide;
    this.running = null;
  }

  write(): Memory {
    const { clock, history, tests, gaps, dismissed } = this;
    return { format: 1, clock, beats: [...history.values()], tests, gaps, dismissed };
  }
}
