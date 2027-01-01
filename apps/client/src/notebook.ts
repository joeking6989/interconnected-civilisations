import type { Side } from '@holobiont/simulation';
import type { NotebookOrder } from '@holobiont/protocol';
import {
  HOME_GUIDE,
  Scientist,
  type Experiment,
  type Guide,
  type Memory,
  type Report,
  type Sighting,
  type Test,
} from '@holobiont/scientist';
import { Journal } from './journal';
import { fill, push, sheet, text } from './page';
import type { Action } from './readout';

const WORDS = {
  coast: {
    falling: 'rain',
    signal: 'lit deep water',
    dark: 'Keep your light off the deep water at both edges for 12 seconds.',
    try: 'Light the deep water at one edge in an uneven rhythm: two short flashes, a gap, then one more. Do it twice.',
  },
  reef: {
    falling: 'light',
    signal: 'pushed water up a vent',
    dark: 'Push nothing up the tall vents for 12 seconds.',
    try: 'Push water up one tall vent in an uneven rhythm: two short bursts, a gap, then one more. Do it twice.',
  },
  sky: {
    falling: 'warm air',
    signal: 'dropped water or parted the clouds',
    dark: 'Drop no water and leave the clouds alone for 12 seconds.',
    try: 'Drop water, wait, then part the clouds on the same side. Do it twice.',
  },
  leaf: {
    falling: 'rain or light',
    signal: 'let drops gather and shine',
    dark: 'Tip every drop off the leaf and keep it bare for 12 seconds.',
    try: 'Let four drops gather, tip them off, and let four more gather. Do it twice.',
  },
} as const;
const TESTS_SHOWN = 6;
const seconds = (beats: number) => beats / 2;

/** One line for the button, and the first line of the page. */
export function verdictText({ verdict, delay, period }: Report, side: Side): string {
  const { falling, signal } = WORDS[side];
  const between = delay && `${seconds(delay[0])} to ${seconds(delay[1])} seconds`;
  switch (verdict) {
    case 'watching':
      return 'Still watching. Too little to go on yet.';
    case 'weather':
      return 'Weather explains everything so far.';
    case 'cycle':
      return `The ${falling} seems to come round every ${seconds(period ?? 0)} seconds.`;
    case 'answer':
      return `The ${falling} tends to change ${between} after you have ${signal}.`;
    case 'unchecked':
      return `The ${falling} may be following you, but you have never stopped for long enough to check.`;
    case 'torn':
      return 'Two explanations fit equally well. It needs another test.';
  }
}

const key = (side: Side) => `holobiont.notebook.${side}`;

function load(side: Side): Memory | null {
  try {
    const memory = JSON.parse(localStorage.getItem(key(side)) ?? 'null') as Memory | null;
    return memory?.format === 1 ? memory : null;
  } catch {
    return null;
  }
}

/** A scientist that runs on the server, for a shared world. This is what it last said and how to talk to it. */
export interface RemoteAgent {
  report: Report | null;
  order(order: NotebookOrder): void;
}

/**
 * One keeper's private notebook. Playing alone, its scientist runs on their own device and nothing is sent anywhere or
 * kept after the page closes unless they ask. In a shared world the scientist runs on the server beside the world.
 */
export class Notebook {
  private scientist: Scientist;
  private guide: Guide = HOME_GUIDE;
  readonly journal: Journal;
  private remembering: boolean;
  private on = true;
  private remote: RemoteAgent | null = null;
  /** Draws the page again while it is open. */
  private redraw: (() => void) | null = null;

  constructor(readonly side: Side) {
    const memory = load(side);
    this.journal = new Journal(side);
    this.remembering = memory !== null;
    this.scientist = new Scientist(memory);
  }

  /** Hands the notebook over to a scientist on the server, or back to the one on this device. */
  follow(remote: RemoteAgent | null): void {
    this.remote = remote;
    this.redraw = null;
  }

  /** The server's scientist has something new to say. */
  refresh(): void {
    // The sheet is shared, and something else may be written on it by now. Nor is a half-written note thrown away.
    if (document.activeElement instanceof HTMLInputElement) return;
    if (!sheet.hidden && sheet.getAttribute('aria-label') === 'Notebook') this.redraw?.();
  }

  adopt(guide: Guide): void {
    this.guide = guide;
    this.scientist.adopt(guide);
  }

  private get report(): Report | null {
    if (this.remote) return this.remote.report;
    return this.on ? this.scientist.report() : null;
  }

  private order(order: NotebookOrder): void {
    if (this.remote) return this.remote.order(order);
    if (order.kind === 'forget') this.scientist = new Scientist(null, this.guide);
    else if (order.kind === 'watch') this.on = order.on;
    else if (order.kind === 'strike') this.scientist.strike(order.test, order.struck);
    else this.scientist[order.kind](order.experiment);
    this.save();
  }

  /** A new keeper starts with an empty notebook, and at most one mark from the last one. */
  handOn(mark: number | null): void {
    this.journal.handOn(mark);
    if (!this.remote) this.order({ kind: 'forget' });
  }

  observe(sighting: Sighting): void {
    this.journal.observe(sighting);
    if (!this.on || this.remote) return;
    this.scientist.observe(sighting);
    if (sighting.tideBeat === 0) this.save();
  }

  private save(): void {
    try {
      if (this.remembering) localStorage.setItem(key(this.side), JSON.stringify(this.scientist.write()));
      else localStorage.removeItem(key(this.side));
    } catch {
      // A private window may refuse. The notebook still works until the page closes.
    }
  }

  action(open: () => void): Action {
    const { report } = this;
    const note = report ? verdictText(report, this.side) : 'Turned off';
    return { key: 'notebook', title: 'Notebook', note, ready: true, press: open };
  }

  /** Fills the sheet and wires up its buttons. Called again after every one of them. */
  show(close: () => void): void {
    const { side, remote, report } = this;
    const shut = () => {
      this.redraw = null;
      close();
    };
    this.redraw = () => this.show(close);
    const again = (order: NotebookOrder) => () => {
      this.order(order);
      this.redraw?.();
    };
    const body: Node[] = [];
    if (report) {
      body.push(text('p', verdictText(report, side), 'verdict'));
      body.push(
        text(
          'small',
          remote
            ? 'It runs on the game server for you alone. It sees only what you can see, and it can be wrong.'
            : 'It sees only what you can see, and it never leaves this device. It can be wrong.',
        ),
        text('small', `Working from: ${report.guide.title}, version ${report.guide.version}.`),
      );
      if (report.outdated > 0) {
        body.push(text('p', `${report.outdated} older tests used an old field guide and need doing again.`));
      }
      body.push(...this.trial(report, again));
      if (report.tests.length > 0) body.push(text('h3', 'Tests'), this.tests(report, again));
      if (report.gaps > 0)
        body.push(text('small', `${report.gaps} tests thrown out because part went unwatched.`));
    } else {
      body.push(text('p', 'It is off. It is not watching, and nothing is being written.'));
    }
    const choices = text('nav', '');
    if (!remote) {
      const keep = () => {
        this.remembering = !this.remembering;
        this.save();
        this.show(close);
      };
      choices.append(
        push(this.remembering ? 'Stop keeping it between visits' : 'Keep it between visits', keep),
      );
    }
    choices.append(
      push('Forget everything', again({ kind: 'forget' })),
      push(report ? 'Turn it off' : 'Turn it on', again({ kind: 'watch', on: !report })),
    );
    const marks = this.journal.section(() => this.redraw?.());
    fill('Notebook', [...body, choices, ...marks], shut);
  }

  private trial({ idea, trying }: Report, again: (order: NotebookOrder) => () => void): Node[] {
    const { side } = this;
    const words = (experiment: Experiment) => (experiment === 'dark' ? WORDS[side].dark : WORDS[side].try);
    if (trying) {
      const stop = push('Never mind', again({ kind: 'dismiss', experiment: trying }));
      return [text('h3', 'You are trying'), text('p', words(trying)), stop];
    }
    if (!idea) return [];
    const row = text('div', '', 'pair');
    row.append(
      push("I'll try it", again({ kind: 'accept', experiment: idea })),
      push('Not that one', again({ kind: 'dismiss', experiment: idea })),
    );
    return [text('h3', 'One thing you could try'), text('p', words(idea)), row];
  }

  private tests({ tests }: Report, again: (order: NotebookOrder) => () => void): HTMLElement {
    const list = text('ul', '');
    for (const test of tests.slice(-TESTS_SHOWN).reverse()) {
      const row = text('li', '', test.struck ? 'struck' : '');
      row.append(
        text('span', describe(test, this.side)),
        push(
          test.struck ? 'Count it' : "Don't count it",
          again({ kind: 'strike', test: test.id, struck: !test.struck }),
        ),
      );
      list.append(row);
    }
    return list;
  }
}

function describe({ id, expected, seen, sentBeats, lean, experiment }: Test, side: Side): string {
  const closer =
    lean.answer > 0.5 ? 'Favours an answer.' : lean.answer < -0.5 ? 'Favours weather.' : 'Settles nothing.';
  const what = experiment === 'dark' ? ', sent nothing on purpose' : experiment ? ', sent the rhythm' : '';
  const sent = sentBeats === 0 ? 'nothing sent' : `sent for ${seconds(sentBeats)}s`;
  return (
    `Test ${id}, ${sent}${what}. Beats of ${WORDS[side].falling}: weather called for ${Math.round(expected.weather)}, ` +
    `an answer for ${Math.round(expected.answer)}, and there were ${seen}. ${closer}`
  );
}
