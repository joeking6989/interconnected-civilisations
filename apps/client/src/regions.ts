import type { Band, RegionsReply } from '@holobiont/protocol';
import type { Side } from '@holobiont/simulation';
import { text } from './page';

const PLACE: Record<Side, readonly [name: string, home: string]> = {
  coast: ['The lighthouse', 'parts of town'],
  reef: ['The reef', 'homes'],
  sky: ['The sky', 'gardens'],
  leaf: ['The leaf', 'buds'],
};
const COUNT: Record<Band, string> = {
  none: 'None',
  'under ten': 'Fewer than ten',
  'under a hundred': 'Fewer than a hundred',
  'a hundred or more': 'A hundred or more',
};

/** What is going on in the places without people, and only a rough idea of how busy the others are. */
export function regionsPage({ people, besideMachines, machinesOnly }: RegionsReply): Node[] {
  const list = text('ul', '', 'passages');
  for (const { side, nights, homes, lit } of machinesOnly.worlds) {
    const row = text('li', '');
    const [name, what] = PLACE[side];
    const state = `${nights} ${nights === 1 ? 'night' : 'nights'} kept. ${lit} of ${homes} ${what} doing well.`;
    row.append(text('strong', name), text('p', state));
    list.append(row);
  }
  return [
    text('p', 'Four linked worlds, each kept by a machine. Nobody is in them, and nobody can join them.'),
    list,
    text('p', `${machinesOnly.crossed} grains of light, water, soil and warmth have passed between them.`),
    text(
      'small',
      'They stop when nobody is looking, and start again from the beginning when the server does.',
    ),
    text('h3', 'Elsewhere'),
    text('p', `${COUNT[people]} shared by people. ${COUNT[besideMachines]} beside a machine.`),
    text('small', 'That is as closely as anybody is told.'),
  ];
}
