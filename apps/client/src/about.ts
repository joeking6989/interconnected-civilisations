import { text } from './page';

const SECTIONS: readonly (readonly [heading: string, lines: readonly string[]])[] = [
  [
    'Playing alone',
    [
      'Everything stays on this device. All that is kept is which lessons you have done, and your notebook and marks if you ask for them to be.',
    ],
  ],
  [
    'Sharing your weather',
    [
      'The server keeps both worlds, what each of you pressed, what passed between them, and a notebook of what your own screen showed. It keeps no name, address, account or message, because there is nowhere to give one.',
      'It is all deleted 14 days after either of you last played. Stopping the sharing stops anything more from passing at once.',
      'Whoever hosts the server can see the network address you connect from, as with any website. The game does not write it down.',
    ],
  ],
  [
    'Without a pointer',
    [
      'Press Tab until the world is outlined. The arrow keys move a marker, and holding the space bar is the same as holding a finger there.',
      'Every sound has something to see as well. If your device asks for less motion, the worlds move slowly.',
    ],
  ],
  ['Who made it', ['A Noct-Tech game. Concept by Joe Carter.']],
];

/** What the game keeps and how to play it without a pointer, in plain words. */
export const aboutPage = (): Node[] =>
  SECTIONS.flatMap(([heading, lines]) => [text('h3', heading), ...lines.map((line) => text('p', line))]);
