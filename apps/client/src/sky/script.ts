import { tideFamily, type GardenName, type SkyLessonName } from '@holobiont/rules';
import {
  balance,
  currentSkyLesson,
  GARDENS,
  isGrowing,
  isNeeded,
  skyInPlay,
  type SkyEvent,
  type SkyView,
} from '@holobiont/simulation';
import type { Card } from '../coach';
import type { Goal } from '../readout';
import type { Script } from '../world';
import type { SkySession } from './session';

const law = tideFamily.sky;
export const GARDEN: Record<GardenName, string> = {
  west: 'west garden',
  east: 'east garden',
  high: 'high garden',
};

const LESSONS: Record<SkyLessonName, { title: string; lines: readonly string[]; passed: string }> = {
  rise: {
    title: 'Float to the garden',
    lines: [
      'Hold anywhere to burn. The raft climbs while you hold, and sinks when you let go.',
      "You can't steer sideways. The wind does that, and it blows a different way at each height. Watch the wisps.",
      'Your tank is full. Drift into the glowing garden to water it.',
    ],
    passed: 'The west garden has had its rain.',
  },
  winds: {
    title: 'Two gardens',
    lines: [
      'Water both gardens tonight. They are on opposite sides, so you will need two different winds.',
      'The tank holds enough for two. It fills again down in the low cloud.',
    ],
    passed: 'You found a wind for each.',
  },
  fuel: {
    title: 'Mind the fire',
    lines: [
      'Burning uses up your warmth now. Short holds go further than long ones.',
      'Sparks rising on one side are warm air. Float through them and they lift you for nothing, and top up your fire.',
    ],
    passed: 'There is still warmth in the stove.',
  },
  thunder: {
    title: 'Keep out of the thunder',
    lines: [
      'A thunderhead is standing near the top of the sky. It shakes the water out of your tank for as long as you are in it.',
      'Go under it, or wait for the wind to carry you past.',
    ],
    passed: 'You came through dry, or dry enough.',
  },
  ballast: {
    title: 'Let some water go',
    lines: [
      'Tap Drop water to spill a little from the tank. The raft leaps up without burning anything.',
      'Water both gardens, and drop some water once.',
    ],
    passed: 'Light as a cork.',
  },
};

const FIRST_STRIKE: Card = {
  title: 'Thunder',
  lines: [
    'The raft is in the thunderhead and your water is spilling. Let it sink, or burn until you are above it.',
  ],
  button: 'Got it',
};
const COLD: Card = {
  title: 'The fire is out',
  lines: ['Nothing left to burn. Hold in short bursts, and let the winds do the work.'],
  button: 'Try again',
};

const full = ({ ledger }: SkyView, garden: GardenName) => balance(ledger, 'water', garden) >= law.gardenWater;

/** Tonight's jobs, in the order a new keeper should think about them. */
export function goals(state: SkyView): Goal[] {
  const list: Goal[] = GARDENS.filter((garden) => isGrowing(state, garden)).map((garden) => ({
    text: `Water the ${GARDEN[garden]}`,
    done: full(state, garden),
    optional: !isNeeded(state, garden),
  }));
  if (currentSkyLesson(state)?.name === 'ballast') {
    list.push({ text: 'Drop some water', done: state.dropped });
  }
  return list;
}

const fullNights = (lead?: string): Card => ({
  ...(lead && { small: lead }),
  title: 'Now keep the sky in leaf',
  lines: [
    'Each night the west and east gardens need water. One that goes without drops its leaves.',
    'Gardens give you wood for the stove. The high one gives the most, if you can spare the climb.',
    'Tap Part the clouds to clear one side for a while. Thunder on that side goes with it. So does some of your warmth.',
  ],
  button: 'Start night 1',
});

function reportCard(state: SkyView): Card {
  const bare = GARDENS.filter((garden) => state.asleep[garden]).map((garden) => GARDEN[garden]);
  const high = state.lastTide?.met.high ?? false;
  return {
    small: `Night ${state.nights} is over.`,
    title: bare.length === 0 ? 'Every garden is in leaf' : `Bare tonight: ${bare.join(', ')}`,
    lines: [
      bare.length === 0
        ? `The gardens have sent down wood for the stove${high ? ', and the high one sent plenty' : ''}.`
        : 'Water a bare garden and it comes back into leaf. Until then it sends you no wood.',
      'The winds have changed with the tide, and the thunder has moved.',
    ],
    button: `Start night ${state.nights + 1}`,
  };
}

export const skyScript = (session: SkySession): Script => ({
  lesson(lead) {
    const { state } = session;
    const lesson = currentSkyLesson(state);
    if (!lesson || state.lesson === null) throw new Error('there is no lesson tonight');
    const { title, lines } = LESSONS[lesson.name];
    const place = `Lesson ${state.lesson + 1} of ${law.lessons.length}`;
    return { small: [lead, place].filter(Boolean).join(' '), title, lines, button: 'Start' };
  },
  fullTides: fullNights,
  report: () => reportCard(session.state),
  verdict(event: SkyEvent) {
    if (event.kind !== 'tide-turned' || !event.report.lesson) return null;
    const { passed, lesson } = event.report;
    const lead = passed
      ? LESSONS[lesson as SkyLessonName].passed
      : 'The tide turned too soon. Have another go.';
    return { passed, lead };
  },
  mishap: (event: SkyEvent) => (event.kind === 'struck' ? FIRST_STRIKE : null),
  stuck() {
    const { state } = session;
    const cold = skyInPlay(state, 'fuel') && balance(state.ledger, 'heat', 'store') === 0;
    return cold && state.raft.y <= law.tank.cloudTop && !goals(state).every(({ done }) => done) ? COLD : null;
  },
  guide() {
    const { state } = session;
    if (currentSkyLesson(state)?.name !== 'rise' || full(state, 'west')) return null;
    return { route: [state.raft], target: law.gardens.west };
  },
});
