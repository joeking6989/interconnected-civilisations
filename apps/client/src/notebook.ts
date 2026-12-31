import type { Side } from '@holobiont/simulation';
import {
  Scientist,
  type Experiment,
  type Memory,
  type Report,
  type Sighting,
  type Test,
} from '@holobiont/scientist';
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

/**
 * One keeper's private notebook. It runs on their own device, sees only what their screen shows, and is never sent
 * anywhere. Nothing is kept after the page closes unless the keeper asks for it.
 */
export class Notebook {
  private scientist: Scientist;
  private remembering: boolean;
  private on = true;

  constructor(readonly side: Side) {
    const memory = load(side);
    this.remembering = memory !== null;
    this.scientist = new Scientist(memory);
  }

  observe(sighting: Sighting): void {
    if (!this.on) return;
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
    const note = this.on ? verdictText(this.scientist.report(), this.side) : 'Turned off';
    return { key: 'notebook', title: 'Notebook', note, ready: true, press: open };
  }

  /** Fills the page and wires up its buttons. Called again after every one of them. */
  show(page: HTMLElement, close: () => void): void {
    const { side, scientist } = this;
    const again = (change: () => void) => () => {
      change();
      this.save();
      this.show(page, close);
    };
    const body: Node[] = [text('h2', 'Notebook')];
    if (this.on) {
      const report = scientist.report();
      body.push(text('p', verdictText(report, side), 'verdict'));
      body.push(
        text('small', 'It sees only what you can see, and it never leaves this device. It can be wrong.'),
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
    choices.append(
      push(
        this.remembering ? 'Stop keeping it between visits' : 'Keep it between visits',
        again(() => {
          this.remembering = !this.remembering;
        }),
      ),
      push(
        'Forget everything',
        again(() => (this.scientist = new Scientist())),
      ),
      push(
        this.on ? 'Turn it off' : 'Turn it on',
        again(() => (this.on = !this.on)),
      ),
    );
    const done = push('Close', close);
    done.className = 'done';
    page.replaceChildren(...body, choices, done);
  }

  private trial({ idea, trying }: Report, again: (change: () => void) => () => void): Node[] {
    const { scientist, side } = this;
    const words = (experiment: Experiment) => (experiment === 'dark' ? WORDS[side].dark : WORDS[side].try);
    if (trying) {
      const stop = push(
        'Never mind',
        again(() => scientist.dismiss(trying)),
      );
      return [text('h3', 'You are trying'), text('p', words(trying)), stop];
    }
    if (!idea) return [];
    const row = text('div', '', 'pair');
    row.append(
      push(
        "I'll try it",
        again(() => scientist.accept(idea)),
      ),
      push(
        'Not that one',
        again(() => scientist.dismiss(idea)),
      ),
    );
    return [text('h3', 'One thing you could try'), text('p', words(idea)), row];
  }

  private tests({ tests }: Report, again: (change: () => void) => () => void): HTMLElement {
    const list = text('ul', '');
    for (const test of tests.slice(-TESTS_SHOWN).reverse()) {
      const row = text('li', '', test.struck ? 'struck' : '');
      row.append(
        text('span', describe(test, this.side)),
        push(
          test.struck ? 'Count it' : "Don't count it",
          again(() => this.scientist.strike(test.id, !test.struck)),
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

function text(tag: string, words: string, className = ''): HTMLElement {
  const node = document.createElement(tag);
  node.textContent = words;
  node.className = className;
  return node;
}

function push(words: string, press: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = words;
  button.addEventListener('click', press);
  return button;
}
