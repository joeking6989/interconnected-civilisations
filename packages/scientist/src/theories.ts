import { tideFamily } from '@holobiont/rules';
import { PLACES } from './watch';

/** What the scientist remembers of one beat. `at` is its own clock, which jumps over any time it was not watching. */
export interface Beat {
  readonly at: number;
  readonly tideBeat: number;
  readonly seen: readonly [boolean, boolean];
  readonly sent: boolean;
}

export const THEORIES = ['weather', 'cycle', 'answer'] as const;
/**
 * `weather`: it comes and goes with the part of the tide, and nothing else matters.
 * `cycle`: it repeats after a fixed number of beats.
 * `answer`: it comes more often, or less often, a while after this keeper sent something out.
 */
export type TheoryName = (typeof THEORIES)[number];

/** Beats after a signal in which an answer would count, as [first, last]. */
export const DELAYS = [
  [4, 6],
  [6, 8],
  [8, 10],
  [10, 13],
  [13, 17],
  [17, 23],
  [23, 31],
] as const;
const PERIODS = Array.from({ length: 28 }, (_, i) => i + 5);

/** Everything watched so far, by its own clock. Beats nobody watched are missing, which is not the same as quiet. */
export type History = ReadonlyMap<number, Beat>;

type Cell = (beat: Beat, history: History) => number | null;
interface Counts {
  readonly hits: number;
  readonly beats: number;
}

/** A theory with its numbers filled in from the past. It cannot see the beats it will be judged on. */
export interface Fit {
  readonly theory: TheoryName;
  /** The period, or which delay. For weather, whether the part of the tide matters. */
  readonly setting: number;
  readonly cells: ReadonlyMap<number, Counts>;
}

/** Whether anything was sent in the window before a beat, or null if some of that window went unwatched. */
function sentBefore(
  { at }: Beat,
  [first, last]: readonly [number, number],
  history: History,
): boolean | null {
  let sent = false;
  for (let back = first; back <= last; back++) {
    const then = history.get(at - back);
    if (!then) return null;
    sent ||= then.sent;
  }
  return sent;
}

/** Which pigeonhole a beat falls in under each theory. Beats in the same one are expected to behave the same. */
function cellOf(theory: TheoryName, setting: number, partsOfTide: number): Cell {
  if (theory === 'weather') {
    return ({ tideBeat }) => setting * Math.floor((tideBeat * partsOfTide) / tideFamily.beatsPerTide);
  }
  if (theory === 'cycle') return ({ at }) => at % setting;
  return (beat, history) => {
    const sent = sentBefore(beat, DELAYS[setting] ?? DELAYS[0], history);
    return sent === null ? null : Number(sent);
  };
}

/** Showers last a while, so every theory also knows whether it was already falling on the beat before. */
const key = (cell: number, place: number, before: boolean) =>
  (cell * PLACES.length + place) * 2 + Number(before);

/** Half a sighting each way before any data, so nothing is ever thought impossible or certain. */
const chance = ({ hits, beats }: Counts) => (hits + 0.5) / (beats + 1);
const NOTHING: Counts = { hits: 0, beats: 0 };

/**
 * Learns one setting from the past. Its score is how well it would have called each beat from the ones before, so a
 * setting with many pigeonholes pays for every one it has to learn.
 */
function learn(
  theory: TheoryName,
  setting: number,
  history: History,
  parts: number,
): Fit & { score: number } {
  const cell = cellOf(theory, setting, parts);
  const cells = new Map<number, Counts>();
  let score = 0;
  for (const beat of history.values()) {
    const found = cell(beat, history);
    const before = history.get(beat.at - 1);
    if (found === null || !before) continue;
    PLACES.forEach((_, place) => {
      const slot = key(found, place, before.seen[place] === true);
      const counts = cells.get(slot) ?? NOTHING;
      const seen = beat.seen[place] === true;
      score += Math.log(seen ? chance(counts) : 1 - chance(counts));
      cells.set(slot, { hits: counts.hits + Number(seen), beats: counts.beats + 1 });
    });
  }
  return { theory, setting, cells, score };
}

/** The best setting of one theory for everything seen so far. */
export function fit(theory: TheoryName, history: History, parts: number): Fit {
  const settings = { weather: [0, 1], cycle: PERIODS, answer: DELAYS.map((_, i) => i) }[theory];
  const [best] = settings
    .map((setting) => learn(theory, setting, history, parts))
    .sort((a, b) => b.score - a.score);
  if (!best) throw new Error('every theory has at least one setting');
  return best;
}

/** How likely a theory thinks a sighting is, given the beat before it, or null where it has nothing to go on. */
export function predict(
  { theory, setting, cells }: Fit,
  beat: Beat,
  history: History,
  place: number,
  before: boolean,
  parts: number,
): number | null {
  const found = cellOf(theory, setting, parts)(beat, history);
  return found === null ? null : chance(cells.get(key(found, place, before)) ?? NOTHING);
}

/** How likely a theory thinks a sighting is on each of these beats, looking ahead from what was seen last. */
export function foresee(
  theory: Fit,
  beats: readonly Beat[],
  history: History,
  place: number,
  now: boolean,
  parts: number,
): number[] {
  let falling = Number(now);
  return beats.map((beat) => {
    const start = predict(theory, beat, history, place, false, parts) ?? 0;
    const carryOn = predict(theory, beat, history, place, true, parts) ?? 0;
    return (falling = falling * carryOn + (1 - falling) * start);
  });
}

/** How many times a theory has seen beats like this one, when nothing was falling just before. */
export function experience(
  { theory, setting, cells }: Fit,
  beat: Beat,
  history: History,
  parts: number,
): number {
  const found = cellOf(theory, setting, parts)(beat, history);
  return found === null ? 0 : (cells.get(key(found, 0, false)) ?? NOTHING).beats;
}
