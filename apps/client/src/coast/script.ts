import { tideFamily, type LessonName } from '@holobiont/rules';
import {
  balance,
  currentLesson,
  DISTRICTS,
  inPlay,
  nextLight,
  safeRoute,
  shoals,
  type CoastEvent,
  type CoastView,
  type DistrictName,
} from '@holobiont/simulation';
import type { Card } from '../coach';
import type { Goal } from '../readout';
import type { Guide } from '../scene/guide';
import { townStory } from '../town';
import type { Script } from '../world';
import type { CoastSession } from './session';

const law = tideFamily.coast;

export const DISTRICT: Record<DistrictName, string> = { quay: 'quay', lofts: 'lofts', terraces: 'farm' };
export const SCOUT_SECONDS = (law.scoutLightBeats * tideFamily.beatMs) / 1000;

interface Lesson {
  readonly title: string;
  readonly lines: readonly string[];
  /** Said at the top of the next card once this one has been passed. */
  readonly passed: string;
}

const LESSONS: Record<LessonName, Lesson> = {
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
  bank: {
    title: 'The leaking ferry',
    lines: [
      `The ferry won't sail with a hole in her. It takes ${law.timberToMendFerry} timber to mend.`,
      'Fell two willows on the river bank, on the left, or break up the old pier on the right. The pier only works once, and boats can tie up there while it stands.',
      'Willow roots hold the bank together. Where they are gone, storms wash the soil out to sea. Reeds will hold it again.',
    ],
    passed: 'Both boats are home.',
  },
};

const FIRST_ROCK: Card = {
  title: 'Aground',
  lines: ['The boat has hit a rock. Hold your light on it until the crew work it free.'],
  button: 'Got it',
};
const FIRST_OVERHEAT: Card = {
  title: 'The lamp is too hot',
  lines: ['Let go. It lights again once the heat bar drops to the white line.'],
  button: 'Got it',
};
const OUT_OF_OIL: Card = {
  title: 'Out of oil',
  lines: ['Nothing left to burn. Keep the light on the boats and off empty water.'],
  button: 'Try again',
};

function lessonCard(state: CoastView, lead?: string): Card {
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

function fullNightsCard(lead?: string): Card {
  return {
    ...(lead && { small: lead }),
    title: 'Now keep the town lit',
    lines: [
      'You know everything now, and every night uses all of it.',
      'Each night the town needs 2 crates and a watered farm. The skiff carries 2 crates. The ferry brings a spare.',
      'From tonight a rock costs you a crate. Anyone who goes without goes dark until you repair them.',
      'Light sent into the deep, dark water on either side sinks out of sight.',
    ],
    button: 'Start night 1',
  };
}

/** Tonight's jobs, in the order a new keeper should think about them. */
export function goals(state: CoastView): Goal[] {
  const { boats, asleep, ledger, scout, lens } = state;
  const list: Goal[] = [];
  const add = (text: string, done: boolean, optional = false) => list.push({ text, done, optional });
  const dark = DISTRICTS.filter((name) => asleep[name]);

  if (state.lesson !== null) {
    if (inPlay(state, 'salt')) add('Wash the lens', lens.salt === 0);
    add('Bring the skiff home', boats.skiff.status === 'moored');
    if (inPlay(state, 'ferry')) add('Bring the ferry home', boats.ferry.status === 'moored');
    if (inPlay(state, 'scout')) {
      add('Light the wreck', scout.status === 'done');
      add('Repair the lofts', !asleep.lofts);
    }
    if (inPlay(state, 'bank')) add('Mend the ferry', !state.holed);
  } else {
    const need = (['quay', 'lofts'] as const).filter((name) => !asleep[name]).length;
    const landed = Math.min(need, balance(ledger, 'cargo', 'store'));
    if (need > 0) add(`Land crates: ${landed} of ${need}`, landed >= need);
    if (state.holed) add('Mend the ferry', false, true);
    const bare = state.bank.plots.filter((plot) => plot === 'bare').length;
    if (bare > 0) add(`Plant the bare bank: ${bare} left`, false, true);
    for (const name of dark) add(`Repair the ${DISTRICT[name]}`, false, true);
  }
  if (inPlay(state, 'farm') && !asleep.terraces) {
    add('Water the farm', balance(ledger, 'water', 'terraces') >= law.terraceWater);
  }
  return list;
}

function reportCard(state: CoastView): Card {
  const missed = DISTRICTS.filter((name) => state.asleep[name]).map((name) => DISTRICT[name]);
  return {
    small: `Night ${state.nights} is over.`,
    title: missed.length === 0 ? 'Every window is lit' : `Dark tonight: ${missed.join(', ')}`,
    lines: [
      missed.length === 0
        ? 'The town is fed and the crops are watered.'
        : 'Repairs take 1 timber each. The scout can fetch more from the wreck.',
      ...townStory('coast', state.lastTown),
      `The rocks have shifted with the tide. ${tideFamily.tides[state.tideName].clue}`,
    ],
    button: `Start night ${state.nights + 1}`,
  };
}

function guide(state: CoastView): Guide | null {
  const { skiff } = state.boats;
  if (currentLesson(state)?.name !== 'lamp' || skiff.status === 'moored') return null;
  const rocks = shoals(state);
  const target = skiff.status === 'grounded' ? { x: skiff.x, y: skiff.y } : nextLight(skiff, rocks, 150);
  return { route: safeRoute(skiff, rocks), target };
}

function outOfOil(state: CoastView): boolean {
  const afloat = Object.values(state.boats).some(
    ({ status }) => status === 'underway' || status === 'grounded',
  );
  return balance(state.ledger, 'light', 'lamp') === 0 && (afloat || state.scout.status === 'searching');
}

export const coastScript = (session: CoastSession): Script => ({
  lesson: (lead) => lessonCard(session.state, lead),
  fullTides: fullNightsCard,
  report: () => reportCard(session.state),
  verdict(event: CoastEvent) {
    if (event.kind !== 'tide-turned' || !event.report.lesson) return null;
    const { lesson, passed } = event.report;
    return { passed, lead: passed ? LESSONS[lesson].passed : 'The tide turned too soon. Have another go.' };
  },
  mishap(event: CoastEvent) {
    if (event.kind === 'grounded') return FIRST_ROCK;
    return event.kind === 'lens-overheated' ? FIRST_OVERHEAT : null;
  },
  stuck: () => (outOfOil(session.state) ? OUT_OF_OIL : null),
  guide: () => guide(session.state),
});
