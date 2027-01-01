import { tideFamily } from '@holobiont/rules';
import type { Action, Gauge, Goal, Readout, Tag } from './readout';
import type { WorldState } from './session';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  parent: HTMLElement,
  className = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  parent.append(node);
  return node;
}

/** Only touches the page when something changed, so a quiet frame costs nothing. */
function write(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

interface GaugeView {
  readonly root: HTMLElement;
  readonly value: HTMLElement;
  readonly fill: HTMLElement;
}
interface ActionView {
  readonly button: HTMLButtonElement;
  readonly title: HTMLElement;
  readonly note: HTMLElement;
  press: () => void;
}

/** Draws a world's readout over the canvas: clock, goals, gauges, buttons, labels and one line of news. */
export class Hud {
  private readonly gauges = new Map<string, GaugeView>();
  private readonly actions = new Map<string, ActionView>();
  private readonly tags = new Map<string, HTMLElement>();
  private readonly line = element('say');
  private sayUntil = 0;

  say(text: string, seconds = 5): void {
    write(this.line, text);
    this.line.classList.add('on');
    this.sayUntil = performance.now() + seconds * 1000;
  }

  /** Says something only if nothing else is being said. */
  murmur(text: string): void {
    if (performance.now() >= this.sayUntil) this.say(text, 3);
  }

  hush(): void {
    this.sayUntil = 0;
  }

  /** Clears one world's controls away before another world's are drawn. */
  clear(): void {
    for (const { root } of this.gauges.values()) root.remove();
    for (const { button } of this.actions.values()) button.remove();
    for (const tag of this.tags.values()) tag.remove();
    this.gauges.clear();
    this.actions.clear();
    this.tags.clear();
    this.hush();
  }

  update(state: WorldState, readout: Readout, labels: boolean): void {
    if (performance.now() > this.sayUntil) this.line.classList.remove('on');
    write(element('tide-name'), readout.title);
    const night = readout.beats ?? tideFamily.beatsPerTide;
    const left = Math.ceil(((night - state.tideBeat) * tideFamily.beatMs) / 1000);
    write(element('tide-left'), `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    element('tide-fill').style.transform = `scaleX(${1 - state.tideBeat / night})`;
    element('tide').classList.toggle('untimed', readout.untimed);
    this.showGoals(readout.goals);
    this.showGauges(readout.gauges);
    this.showActions(readout.actions);
    element('labels').hidden = !labels;
    if (labels) this.showTags(readout.tags);
  }

  private showGoals(goals: readonly Goal[]): void {
    const list = element('goals');
    while (list.children.length < goals.length) make('li', list);
    [...list.children].forEach((node, i) => {
      const item = node as HTMLElement;
      const goal = goals[i];
      item.hidden = !goal;
      if (!goal) return;
      write(item, goal.optional ? `${goal.text} (if you can)` : goal.text);
      item.classList.toggle('done', goal.done);
    });
  }

  private showGauges(gauges: readonly Gauge[]): void {
    for (const [label, { root }] of this.gauges) root.hidden = !gauges.some((gauge) => gauge.label === label);
    for (const { label, look, amount, limit, mark, alarm } of gauges) {
      let view = this.gauges.get(label);
      if (!view) {
        const root = make('div', element('gauges'), `gauge ${look}`);
        make('span', root).textContent = label;
        const value = make('output', root);
        const track = make('div', root, 'track');
        const fill = make('i', track);
        if (mark !== undefined) make('b', track).style.left = `${(mark / limit) * 100}%`;
        this.gauges.set(label, (view = { root, value, fill }));
      }
      view.fill.style.transform = `scaleX(${amount / limit})`;
      write(view.value, String(amount));
      view.root.classList.toggle('alarm', !!alarm);
    }
  }

  private showActions(actions: readonly Action[]): void {
    for (const [key, { button }] of this.actions)
      button.hidden = !actions.some((action) => action.key === key);
    for (const { key, title, note, ready, nudge, press } of actions) {
      let view = this.actions.get(key);
      if (!view) {
        const button = make('button', element('actions'));
        button.type = 'button';
        const made: ActionView = {
          button,
          title: make('strong', button),
          note: make('small', button),
          press,
        };
        button.addEventListener('click', () => made.press());
        this.actions.set(key, (view = made));
      }
      view.press = press;
      write(view.title, title);
      write(view.note, note);
      view.button.classList.toggle('idle', !ready);
      view.button.classList.toggle('nudge', !!nudge);
    }
  }

  private showTags(tags: readonly Tag[]): void {
    for (const [key, tag] of this.tags) tag.hidden = !tags.some((one) => one.key === key);
    for (const { key, text, at } of tags) {
      let tag = this.tags.get(key);
      if (!tag) this.tags.set(key, (tag = make('span', element('labels'))));
      write(tag, text);
      // Keep a label on screen even when its place is at the very edge.
      const half = tag.offsetWidth / 2 + 6;
      const x = Math.min(Math.max(at.x, half), innerWidth - half);
      tag.style.transform = `translate(${Math.round(x)}px, ${Math.round(at.y)}px) translate(-50%, -100%)`;
    }
  }
}
