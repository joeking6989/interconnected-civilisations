import { tideFamily, type HomeName, type ReefLessonName } from '@holobiont/rules';
import {
  balance,
  BEDS,
  capacityOf,
  corals,
  currentReefLesson,
  DIVE_AIR,
  DWELLINGS,
  HOME_AIR,
  nextLight,
  reefInPlay,
  TRAP_HOLDS,
  type ReefEvent,
  type ReefView,
} from '@holobiont/simulation';
import type { Card } from '../coach';
import type { Goal } from '../readout';
import type { Guide } from '../scene/guide';
import { townStory } from '../town';
import type { Script } from '../world';
import type { ReefSession } from './session';

const law = tideFamily.reef;
const BUBBLES = HOME_AIR / law.bubble.grains;

export const HOME: Record<HomeName, string> = { nursery: 'nursery', hall: 'hall', workshop: 'workshop' };
export const DIVE_SECONDS = (law.diveBeats * tideFamily.beatMs) / 1000;

interface Lesson {
  readonly title: string;
  readonly lines: readonly string[];
  /** Said at the top of the next card once this one has been passed. */
  readonly passed: string;
}

const LESSONS: Record<ReefLessonName, Lesson> = {
  bubble: {
    title: 'Give the nursery air',
    lines: [
      `The kelp makes bubbles of air. The nursery dome needs ${BUBBLES} of them.`,
      'Press on the glowing ring, just behind the bubble. Drag along the dots and hold. The water pushes whatever is in front of your finger.',
      'The pump rests every couple of seconds. Just keep holding.',
    ],
    passed: 'The nursery can breathe.',
  },
  hall: {
    title: 'Two homes to fill',
    lines: [
      `The hall is on the right. It needs ${BUBBLES} bubbles too, and a second kelp bed grows below it.`,
      'Coral snags bubbles. Steer around it. If one gets caught, hold a current across it until it shakes loose.',
    ],
    passed: 'Both homes can breathe.',
  },
  silt: {
    title: 'Clear the silt',
    lines: [
      'Brown silt has buried the kelp. No light gets in, so there will be no new bubbles.',
      'Sweep a current across each bed until the water runs clear. Then fill both homes.',
    ],
    passed: 'The kelp is back in the light.',
  },
  warmth: {
    title: "Don't run cold",
    lines: [
      'Every current now uses warmth from the spring. A long drag is strong and turns orange. A short one is gentle and costs half as much.',
      'If a home is in trouble, tap Open the reserve. It fills the home at once, but stirs silt over both beds.',
    ],
    passed: 'You kept the spring warm.',
  },
  dive: {
    title: 'Clear the intake',
    lines: [
      `Mud is choking the spring's intake, in the middle. Fill the workshop at the top with ${DIVE_AIR / law.bubble.grains} bubbles, then tap Send the diver.`,
      `The diver needs ${DIVE_SECONDS} seconds at the intake. Don't push water across it, or they get swept away and you need to fill the workshop again.`,
    ],
    passed: 'The intake is clear.',
  },
  trap: {
    title: 'Hang the trap',
    lines: [
      'When the river above runs brown, its soil settles on the west kelp and shuts out the light.',
      `Tap Hang the silt trap. It costs ${law.trapHeat} warmth, and catches the first of the soil. Whatever gets past still has to be swept.`,
      'Then fill both homes.',
    ],
    passed: 'The trap held its load.',
  },
};

const FIRST_CATCH: Card = {
  title: 'Caught on the coral',
  lines: ['Hold a current across the bubble until it shakes loose. Then steer around the coral.'],
  button: 'Got it',
};
const SWEPT_AWAY: Card = {
  title: 'The diver was swept away',
  lines: [
    'They are safe back in the workshop. Fill it with air again, then keep the water still while they work.',
  ],
  button: 'Got it',
};
const OUT_OF_WARMTH: Card = {
  title: 'The spring has gone cold',
  lines: [
    'There is no warmth left to move the water. Use short drags, and let go when nothing needs pushing.',
  ],
  button: 'Try again',
};

const full = (state: ReefView, home: HomeName) => balance(state.ledger, 'oxygen', home) >= capacityOf(home);

/** This tide's jobs, in the order a new keeper should think about them. */
export function goals(state: ReefView): Goal[] {
  const list: Goal[] = [];
  const lesson = currentReefLesson(state)?.name;
  if (lesson === 'dive') {
    list.push({ text: 'Fill the workshop', done: full(state, 'workshop') || state.diver.status !== 'home' });
    list.push({ text: 'Clear the intake', done: state.clog === 0 });
    return list;
  }
  if (lesson === 'trap') {
    list.push({ text: 'Fill the silt trap', done: balance(state.ledger, 'soil', 'trap') >= TRAP_HOLDS });
  }
  if (lesson === 'silt') {
    const buried = BEDS.some((bed) => balance(state.ledger, 'soil', `silt-${bed}`) > 0);
    list.push({ text: 'Clear the kelp beds', done: !buried });
  }
  for (const home of DWELLINGS) {
    if (home === 'hall' && !reefInPlay(state, 'hall')) continue;
    list.push({ text: `Fill the ${HOME[home]}`, done: full(state, home) });
  }
  if (state.lesson === null && state.clog > 0) {
    list.push({ text: 'Clear the intake', done: false, optional: true });
  }
  return list;
}

function fullTidesCard(lead?: string): Card {
  return {
    ...(lead && { small: lead }),
    title: 'Now keep the reef breathing',
    lines: [
      `Each night the nursery and the hall need ${BUBBLES} bubbles each. A home that goes without falls dark until you fill it again.`,
      'Mud builds up in the intake a little every night and the spring runs cooler. Once it is fully choked, nothing reaches the vents. Send the diver when you can spare the air.',
      'Water pushed up into the tall vents on either side leaves the reef.',
    ],
    button: 'Start night 1',
  };
}

function reportCard(state: ReefView): Card {
  const dark = DWELLINGS.filter((home) => state.asleep[home]).map((home) => HOME[home]);
  const silted = tideFamily.tides[state.tideName].siltedBed;
  return {
    small: `Night ${state.nights} is over.`,
    title: dark.length === 0 ? 'Every home can breathe' : `Dark tonight: ${dark.join(', ')}`,
    lines: [
      dark.length === 0
        ? 'The lights are on in both domes.'
        : 'Everyone is sheltering in the workshop. Fill a dark home and they move back in.',
      ...townStory('reef', state.lastTown),
      `The tide has moved the coral. ${silted ? `Silt has come down on the ${silted} kelp.` : 'Both beds are clear.'}`,
    ],
    button: `Start night ${state.nights + 1}`,
  };
}

/** Where to press and drag to send the first bubbles home. */
function guide(state: ReefView): Guide | null {
  if (currentReefLesson(state)?.name !== 'bubble' || full(state, 'nursery')) return null;
  const bubble = state.bubbles[0];
  if (!bubble) return null;
  const goal = nextLight(bubble, corals(state), 240, law.homes.nursery);
  const gap = Math.max(1, Math.hypot(goal.x - bubble.x, goal.y - bubble.y));
  const along = (length: number) => ({
    x: Math.round(bubble.x + ((goal.x - bubble.x) / gap) * length),
    y: Math.round(bubble.y + ((goal.y - bubble.y) / gap) * length),
  });
  return { route: [along(-55)], target: along(200) };
}

export const reefScript = (session: ReefSession): Script => ({
  lesson(lead) {
    const { state } = session;
    const lesson = currentReefLesson(state);
    if (!lesson || state.lesson === null) throw new Error('there is no lesson tonight');
    const { title, lines } = LESSONS[lesson.name];
    const place = `Lesson ${state.lesson + 1} of ${law.lessons.length}`;
    return { small: [lead, place].filter(Boolean).join(' '), title, lines, button: 'Start' };
  },
  fullTides: fullTidesCard,
  report: () => reportCard(session.state),
  verdict(event: ReefEvent) {
    if (event.kind !== 'tide-turned' || !event.report.lesson) return null;
    const { lesson, passed } = event.report;
    return { passed, lead: passed ? LESSONS[lesson].passed : 'The tide turned too soon. Have another go.' };
  },
  mishap(event: ReefEvent) {
    if (event.kind === 'bubble-caught') return FIRST_CATCH;
    return event.kind === 'dive-failed' ? SWEPT_AWAY : null;
  },
  stuck() {
    const { state } = session;
    const cold = reefInPlay(state, 'warmth') && balance(state.ledger, 'heat', 'spring') === 0;
    return cold && !goals(state).every(({ done }) => done) ? OUT_OF_WARMTH : null;
  },
  guide: () => guide(session.state),
});
