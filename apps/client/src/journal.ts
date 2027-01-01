import type { Sighting } from '@holobiont/scientist';
import type { Side } from '@holobiont/simulation';
import { push, text } from './page';

/** Beats in one mark: sixteen seconds, long enough for two short flashes and whatever followed. */
const SPAN = 32;
const MARKS_KEPT = 12;
const LONGEST_NOTE = 80;

/** One stretch of time a keeper thought worth writing down, and what they took it to mean. */
export interface Mark {
  readonly id: number;
  /** One digit a beat. 1 for the west, 2 for the east, 4 for something this keeper sent. */
  readonly beats: string;
  readonly note: string;
  /** The keeper no longer believes it. It stays, crossed out, because a wrong idea is worth remembering. */
  readonly struck: boolean;
}

const ROWS: Record<Side, readonly [string, number][]> = {
  coast: [
    ['Rain, west', 1],
    ['Rain, east', 2],
    ['You lit the deep', 4],
  ],
  reef: [
    ['Light, west', 1],
    ['Light, east', 2],
    ['You pushed a vent', 4],
  ],
  sky: [
    ['Warm air, west', 1],
    ['Warm air, east', 2],
    ['You let something fall', 4],
  ],
  leaf: [
    ['Rain', 1],
    ['Light', 2],
    ['The leaf shone', 4],
  ],
};

const key = (side: Side) => `holobiont.journal.${side}`;
const isMark = (one: unknown): one is Mark => {
  const { id, beats, note, struck } = (one ?? {}) as Partial<Mark>;
  return (
    Number.isInteger(id) &&
    typeof beats === 'string' &&
    /^[0-7]{1,32}$/.test(beats) &&
    typeof note === 'string' &&
    typeof struck === 'boolean'
  );
};

function load(side: Side): Mark[] {
  try {
    const marks: unknown = JSON.parse(localStorage.getItem(key(side)) ?? '[]');
    return Array.isArray(marks) ? marks.filter(isMark).slice(-MARKS_KEPT) : [];
  } catch {
    return [];
  }
}

/** A keeper's own record of what they think the patterns mean. It stays on their device, and nothing else reads it. */
export class Journal {
  private recent = '';
  private marks: Mark[];

  constructor(private readonly side: Side) {
    this.marks = load(side);
  }

  get all(): readonly Mark[] {
    return this.marks;
  }

  observe({ seen: [west, east], sent }: Sighting): void {
    this.recent = (this.recent + (Number(west) + Number(east) * 2 + Number(sent) * 4)).slice(-SPAN);
  }

  /** Starts a new keeper's journal, with one of the old marks in it or none. */
  handOn(kept: number | null): void {
    this.recent = '';
    this.change(this.marks.filter(({ id }) => id === kept));
  }

  private change(marks: Mark[]): void {
    this.marks = marks.slice(-MARKS_KEPT);
    try {
      localStorage.setItem(key(this.side), JSON.stringify(this.marks));
    } catch {
      // A private window may refuse. The marks still last until the page closes.
    }
  }

  private edit(id: number, to: Partial<Mark>): void {
    this.change(this.marks.map((mark) => (mark.id === id ? { ...mark, ...to } : mark)));
  }

  /** The journal's part of the notebook page. */
  section(redraw: () => void): Node[] {
    const write = push('Write down the last 16 seconds', () => {
      const id = Math.max(0, ...this.marks.map((mark) => mark.id)) + 1;
      this.change([...this.marks, { id, beats: this.recent, note: '', struck: false }]);
      redraw();
    });
    write.disabled = this.recent.length === 0;
    const list = text('ul', '', 'passages');
    for (const mark of [...this.marks].reverse()) list.append(this.row(mark, redraw));
    return [
      text('h3', 'Your own marks'),
      text('small', 'What they mean is up to you. They stay on this device.'),
      write,
      ...(this.marks.length > 0 ? [list] : []),
    ];
  }

  private row(mark: Mark, redraw: () => void): HTMLElement {
    const row = text('li', '', mark.struck ? 'struck' : '');
    const note = document.createElement('input');
    note.value = mark.note;
    note.maxLength = LONGEST_NOTE;
    note.placeholder = 'What do you think it means?';
    note.setAttribute('aria-label', `What mark ${mark.id} means`);
    note.addEventListener('change', () => this.edit(mark.id, { note: note.value }));
    const buttons = text('div', '', 'pair');
    buttons.append(
      push(mark.struck ? 'I believe it again' : 'I was wrong', () => {
        this.edit(mark.id, { struck: !mark.struck });
        redraw();
      }),
      push('Tear it out', () => {
        this.change(this.marks.filter(({ id }) => id !== mark.id));
        redraw();
      }),
    );
    row.append(drawMark(mark, this.side), note, buttons);
    return row;
  }
}

/** Draws a mark as three short strips of dashes. */
export function drawMark({ beats }: Mark, side: Side): HTMLElement {
  const figure = text('div', '', 'mark');
  for (const [label, bit] of ROWS[side]) {
    const strip = text('span', '');
    const on = [...beats].map((beat) => (Number(beat) & bit) !== 0);
    for (const one of on) strip.append(text('i', '', one ? 'on' : ''));
    const count = on.filter(Boolean).length;
    strip.setAttribute('role', 'img');
    strip.setAttribute('aria-label', `${label}: ${count} of ${on.length} beats`);
    figure.append(text('small', label), strip);
  }
  return figure;
}
