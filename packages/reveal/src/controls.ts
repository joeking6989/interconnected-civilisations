import { tideFamily, type BedName } from '@holobiont/rules';
import { BEDS, fingerprint, stream, type ReefIntent, type ReefState } from '@holobiont/simulation';

/**
 * What a reef keeper in a study might really be linked to. Only the study's own runner uses these. The game never
 * swaps a person for one of them, and nobody is told they had a neighbour when they had one of these.
 */
export const CONDITIONS = ['live', 'recorded', 'reactive'] as const;
export type Condition = (typeof CONDITIONS)[number];

/** Beats after it notices light before the frozen responder answers. */
const NOTICE = 5;
const VARIATION = 4;

/** Decides which condition each seat number gets. Kept apart from anything that watches or scores. */
export function assign(study: string, seat: number): Condition {
  // Every block of six holds each condition twice, in an order nobody can guess from the ones before.
  const block = [...CONDITIONS, ...CONDITIONS];
  const draw = stream(study, `block/${Math.floor(seat / block.length)}`);
  for (let i = block.length - 1; i > 0; i--) {
    const j = draw(0, i);
    [block[i], block[j]] = [block[j] as Condition, block[i] as Condition];
  }
  return block[seat % block.length] as Condition;
}

/** What a scorer is given in place of the condition. It can be checked against the assignment once scoring is done. */
export const blindLabel = (study: string, seat: number) =>
  fingerprint(`${study}/${seat}/${assign(study, seat)}`).slice(0, 8);

const pump = (bed: BedName, id: string): ReefIntent => {
  const { x, y } = tideFamily.reef.chimneys[bed];
  return { kind: 'current', from: { x, y: y - 200 }, to: { x, y }, id };
};

/** Plays back the beats on which somebody in a different pair pumped. It cannot know about this pair at all. */
export function recorded(schedule: ReadonlyMap<number, BedName>) {
  return (reef: ReefState): ReefIntent[] => {
    const bed = schedule.get(reef.beat);
    return bed ? [pump(bed, `recorded-${reef.beat}`)] : [];
  };
}

/**
 * A fixed rule that answers light with rain, for as many beats as the light lasted. Its rules were written before any
 * study and do not learn. It sees only the reef's own instruments, as a person there would.
 */
export function reactive(seed: string) {
  const due = new Map<number, BedName>();
  const lit: Record<BedName, number> = { west: 0, east: 0 };
  return (reef: ReefState): ReefIntent[] => {
    for (const bed of BEDS) {
      lit[bed] = reef.shining[bed] > 0 ? lit[bed] + 1 : 0;
      // Daylight comes a beat at a time. Two beats running stand out from it.
      if (lit[bed] < 2) continue;
      due.set(reef.beat + NOTICE + stream(seed, `answer/${reef.beat}`)(0, VARIATION), bed);
    }
    const bed = due.get(reef.beat);
    due.delete(reef.beat);
    return bed ? [pump(bed, `reactive-${reef.beat}`)] : [];
  };
}
