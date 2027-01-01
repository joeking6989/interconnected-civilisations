import { legaciesOf, type Legacy, type Side } from '@holobiont/simulation';
import { drawMark, type Journal } from './journal';
import { push, text } from './page';
import { CRAFT, TOOL, type TownDesk, type TownSide } from './town';

/** What a keeper chose to hand on: something the town has, a mark from their own journal, or nothing. */
export interface Bequest {
  readonly legacy: Legacy | null;
  readonly mark: number | null;
}

const legacyText = (legacy: Legacy, side: TownSide) =>
  legacy.kind === 'tool'
    ? `The ${TOOL[side].name}, with ${legacy.uses} uses left`
    : `${legacy.hand}'s craft as a ${CRAFT[legacy.job]}`;

/** Offers everything that could be handed on. Pressing one of them is the choice. */
export function handOnPage(
  side: Side,
  desk: TownDesk | null,
  journal: Journal,
  choose: (bequest: Bequest) => void,
): Node[] {
  const nodes: Node[] = [
    text(
      'p',
      'A new keeper takes over, with new waters and a new town. You can leave them one thing. Everything else ends here, your marks and the notebook too.',
    ),
  ];
  for (const legacy of desk ? legaciesOf(desk.town) : []) {
    nodes.push(push(legacyText(legacy, (desk as TownDesk).side), () => choose({ legacy, mark: null })));
  }
  for (const mark of journal.all.filter(({ note, struck }) => note !== '' && !struck)) {
    const button = push('', () => choose({ legacy: null, mark: mark.id }));
    button.append(text('span', `Your mark: ${mark.note}`), drawMark(mark, side));
    nodes.push(button);
  }
  nodes.push(push('Nothing. Let them find out for themselves', () => choose({ legacy: null, mark: null })));
  return nodes;
}
