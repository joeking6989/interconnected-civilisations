import { tideFamily } from '@holobiont/rules';
import type { Difference, Gauge, Passage, Reveal } from '@holobiont/reveal';
import { text } from './page';

const seconds = (beats: number) => {
  const time = (beats * tideFamily.beatMs) / 1000;
  return `${time} ${time === 1 ? 'second' : 'seconds'}`;
};
const minutes = (beat: number) => {
  const left = Math.ceil(((tideFamily.beatsPerTide - beat) * tideFamily.beatMs) / 1000);
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
};

const GAUGE: Record<Gauge, string> = {
  barrel: 'water in the barrel',
  farm: 'water on the farm',
  bank: 'plots of the bank held',
  'west-light': 'light the west kelp could use',
  'east-light': 'light the east kelp could use',
  air: 'air on the reef',
};

function told({ route, place, beats, arrived, clock, sent, due }: Passage): string {
  const when = `Night ${clock[0]}, ${minutes(clock[1])}.`;
  const later = seconds(due - sent);
  const lost = arrived === 0;
  switch (route) {
    case 'surface-light': {
      const end = lost ? 'Nobody was there to receive it.' : `It reached the ${place} kelp ${later} later.`;
      return `${when} The lamp lit the ${place} deep for ${seconds(beats)}. ${end}`;
    }
    case 'reef-rain': {
      const end = lost
        ? 'Nobody was there to receive it.'
        : `It fell as rain on the ${place} side ${later} later.`;
      return `${when} The reef pushed warm water up the ${place} vent for ${seconds(beats)}. ${end}`;
    }
    case 'river-silt': {
      const end = lost ? 'It settled nowhere.' : `It came down on the ${place} kelp ${later} later.`;
      return `${when} A storm washed ${seconds(beats)} of soil off the bare bank. ${end}`;
    }
  }
}

const compared = ({ changed }: Difference) =>
  changed.length === 0
    ? 'It made no difference that night.'
    : `Without it: ${changed.map((one) => `${one.without} ${GAUGE[one.gauge]} instead of ${one.with}`).join(', ')}.`;

/** Everything that passed between the two worlds, newest first. */
export function revealPage({ exact, passages, differences }: Reveal): Node[] {
  if (!exact) {
    return [
      text('p', "Playing it back didn't give the same two worlds, so there is nothing here worth trusting."),
    ];
  }
  if (passages.length === 0) return [text('p', 'Nothing passed between the two worlds. It was all weather.')];
  const list = text('ul', '', 'passages');
  passages.forEach((passage, i) => {
    const row = text('li', '');
    row.append(text('p', told(passage)));
    const difference = differences.find((one) => one.passage === i);
    if (difference) row.append(text('small', compared(difference)));
    list.prepend(row);
  });
  return [
    text(
      'p',
      'This is what passed between the lighthouse and the reef. Everything else you saw was weather.',
    ),
    text('small', 'Both worlds were played again from what each keeper did, and came out exactly the same.'),
    list,
  ];
}
