import { tideFamily, type BudName, type LeafLessonName } from '@holobiont/rules';
import {
  balance,
  BUDS,
  currentLeafLesson,
  isBudding,
  type LeafEvent,
  type LeafView,
} from '@holobiont/simulation';
import type { Card } from '../coach';
import type { Goal } from '../readout';
import type { Script } from '../world';
import type { LeafSession } from './session';

const law = tideFamily.leaf;
export const BUD: Record<BudName, string> = { near: 'low bud', west: 'left bud', east: 'right bud' };

const LESSONS: Record<LeafLessonName, { title: string; lines: readonly string[]; passed: string }> = {
  lean: {
    title: 'Lean the leaf',
    lines: [
      'You live on one leaf. Press anywhere and drag, and the whole leaf leans that way. Let go and it levels out.',
      'Everything loose on it rolls. Bring two drops of dew down to the bud without tipping them off the edge.',
    ],
    passed: 'The bud is open.',
  },
  holes: {
    title: 'Something has been eating',
    lines: [
      'There are holes in the leaf tonight, and three buds to water. A drop that reaches a hole is gone.',
      'All the drops move together. Look after one and let the others take their chance.',
    ],
    passed: 'Three buds open, and nobody fell through.',
  },
  curl: {
    title: 'Curl the edges',
    lines: [
      `Light soaks into the leaf and is stored. ${law.curl.light} of it will curl the edges up, and then nothing can roll off them.`,
      'Roll a drop right down to the stem and it will drink it, and give you light back.',
    ],
    passed: 'You have the run of the whole leaf.',
  },
};
const FIRST_LOSS: Card = {
  title: 'Gone',
  lines: [
    'That drop is off the leaf. More dew will settle. Small drags are easier to take back than long ones.',
  ],
  button: 'Got it',
};

const open = ({ ledger }: LeafView, bud: BudName) => balance(ledger, 'water', bud) >= law.budWater;

export const goals = (state: LeafView): Goal[] =>
  BUDS.filter((bud) => isBudding(state, bud)).map((bud) => ({
    text: `Water the ${BUD[bud]}`,
    done: open(state, bud),
  }));

const fullNights = (lead?: string): Card => ({
  ...(lead && { small: lead }),
  title: 'Now keep the leaf awake',
  lines: [
    'Every night the three buds need two drops each. Nights are short at this size.',
    'Sometimes rain lands, or light comes from nowhere. Something very big is out there, and it is not thinking about you.',
  ],
  button: 'Start night 1',
});

function reportCard(state: LeafView): Card {
  const shut = BUDS.filter((bud) => state.asleep[bud]).map((bud) => BUD[bud]);
  return {
    small: `Night ${state.nights} is over.`,
    title: shut.length === 0 ? 'Every bud is open' : `Shut tonight: ${shut.join(', ')}`,
    lines: [
      shut.length === 0
        ? 'There is a light in all three.'
        : 'Whoever lives there has shut the door to save water. Give them two drops and they will open it.',
      'The holes are somewhere else tonight.',
    ],
    button: `Start night ${state.nights + 1}`,
  };
}

export const leafScript = (session: LeafSession): Script => ({
  lesson(lead) {
    const { state } = session;
    const lesson = currentLeafLesson(state);
    if (!lesson || state.lesson === null) throw new Error('there is no lesson tonight');
    const { title, lines } = LESSONS[lesson.name];
    const place = `Lesson ${state.lesson + 1} of ${law.lessons.length}`;
    return { small: [lead, place].filter(Boolean).join(' '), title, lines, button: 'Start' };
  },
  fullTides: fullNights,
  report: () => reportCard(session.state),
  verdict(event: LeafEvent) {
    if (event.kind !== 'tide-turned' || !event.report.lesson) return null;
    const { passed, lesson } = event.report;
    const lead = passed
      ? LESSONS[lesson as LeafLessonName].passed
      : 'Morning came too soon. Have another go.';
    return { passed, lead };
  },
  mishap: (event: LeafEvent) => (event.kind === 'drop-lost' ? FIRST_LOSS : null),
  stuck: () => null,
  guide() {
    const { state } = session;
    if (currentLeafLesson(state)?.name !== 'lean' || open(state, 'near')) return null;
    return { route: [{ x: 0, y: 800 }], target: { x: 0, y: 690 } };
  },
});
