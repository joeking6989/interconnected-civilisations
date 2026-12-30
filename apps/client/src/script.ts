import { tideFamily, type LessonName } from '@holobiont/rules';
import { balance, currentLesson, inPlay, type CoastState, type DistrictName } from '@holobiont/simulation';

const law = tideFamily.coast;

export const DISTRICT: Record<DistrictName, string> = { quay: 'quay', lofts: 'lofts', terraces: 'farm' };
export const SCOUT_SECONDS = (law.scoutLightBeats * tideFamily.beatMs) / 1000;

export interface Card {
  readonly small?: string;
  readonly title: string;
  readonly lines: readonly string[];
  readonly button: string;
}

interface Lesson {
  readonly title: string;
  readonly lines: readonly string[];
  /** Said at the top of the next card once this one has been passed. */
  readonly passed: string;
}

export const LESSONS: Record<LessonName, Lesson> = {
  lamp: {
    title: 'Bring the skiff home',
    lines: [
      "The crew can't see in this fog. They sail to wherever your light lands.",
      'Hold your finger on the glowing ring. Follow it along the dotted path and the boat follows you in.',
      'The lamp blinks as it turns. Just keep holding.',
    ],
    passed: 'The skiff is home.',
  },
  farm: {
    title: 'Water the farm',
    lines: [
      'The crops are drying out. Tap Water the farm once tonight.',
      'Then lead the skiff in. There is no dotted path now, so keep it off the rocks, and finish before the clock runs out.',
    ],
    passed: 'The crops are standing up again.',
  },
  heat: {
    title: 'Keep the lamp cool',
    lines: [
      'The far beam heats the lens. If the heat bar fills, the lamp cuts out until it cools.',
      "Once the skiff is close, tap Far beam to change to the wide beam. It runs cooler but doesn't reach as far.",
    ],
    passed: 'The lens held.',
  },
  ferry: {
    title: 'Two boats, one lamp',
    lines: [
      'A ferry comes in on the right tonight, soon after the skiff. Bring both home.',
      "Light now burns oil, so don't shine it on empty water.",
    ],
    passed: 'Both boats are in.',
  },
  scout: {
    title: 'Mend the lofts',
    lines: [
      'A storm has smashed the lofts on the right of town. There is timber in the wreck, far out on the right.',
      `Tap Send the scout, then hold your light on the wreck for ${SCOUT_SECONDS} seconds so he can work. Then tap Repair the lofts.`,
      'The skiff still needs you too.',
    ],
    passed: 'The lofts are lit again.',
  },
  salt: {
    title: 'Clean the glass',
    lines: [
      'Sea salt has crusted the lens, so your far beam falls short.',
      'Tap Wash the lens. It takes water from the barrel, and so does the farm. If the barrel runs low, give it time to refill.',
    ],
    passed: 'The glass is clear.',
  },
};

export const FIRST_ROCK: Card = {
  title: 'Aground',
  lines: ['The boat has hit a rock. Hold your light on it until the crew work it free.'],
  button: 'Got it',
};
export const FIRST_OVERHEAT: Card = {
  title: 'The lamp is too hot',
  lines: ['Let go. It lights again once the heat bar drops to the white line.'],
  button: 'Got it',
};
export const OUT_OF_OIL: Card = {
  title: 'Out of oil',
  lines: ['Nothing left to burn. Keep the light on the boats and off empty water.'],
  button: 'Try again',
};

export function lessonCard(state: CoastState, lead?: string): Card {
  const lesson = currentLesson(state);
  if (!lesson || state.lesson === null) throw new Error('there is no lesson tonight');
  const { title, lines } = LESSONS[lesson.name];
  return {
    small: [lead, `Lesson ${state.lesson + 1} of ${tideFamily.lessons.nights.length}`]
      .filter(Boolean)
      .join(' '),
    title,
    lines,
    button: 'Start',
  };
}

export function fullNightsCard(lead?: string): Card {
  return {
    ...(lead && { small: lead }),
    title: 'Now keep the town lit',
    lines: [
      'You know everything now, and every night uses all of it.',
      'Each night the town needs 2 crates and a watered farm. The skiff carries 2 crates. The ferry brings a spare.',
      'From tonight a rock costs you a crate. Anyone who goes without goes dark until you repair them.',
    ],
    button: 'Start night 1',
  };
}

export interface Goal {
  readonly text: string;
  readonly done: boolean;
  readonly optional?: boolean;
}

/** Tonight's jobs, in the order a new keeper should think about them. */
export function goals(state: CoastState): Goal[] {
  const { boats, asleep, ledger, scout, lens } = state;
  const list: Goal[] = [];
  const add = (text: string, done: boolean, optional = false) => list.push({ text, done, optional });
  const dark = (['quay', 'lofts', 'terraces'] as const).filter((name) => asleep[name]);

  if (state.lesson !== null) {
    if (inPlay(state, 'salt')) add('Wash the lens', lens.salt === 0);
    add('Bring the skiff home', boats.skiff.status === 'moored');
    if (inPlay(state, 'ferry')) add('Bring the ferry home', boats.ferry.status === 'moored');
    if (inPlay(state, 'scout')) {
      add('Light the wreck', scout.status === 'done');
      add('Repair the lofts', !asleep.lofts);
    }
  } else {
    const need = (['quay', 'lofts'] as const).filter((name) => !asleep[name]).length;
    const landed = Math.min(need, balance(ledger, 'cargo', 'store'));
    if (need > 0) add(`Land crates: ${landed} of ${need}`, landed >= need);
    for (const name of dark) add(`Repair the ${DISTRICT[name]}`, false, true);
  }
  if (inPlay(state, 'farm') && !asleep.terraces) {
    add('Water the farm', balance(ledger, 'water', 'terraces') >= law.terraceWater);
  }
  return list;
}
