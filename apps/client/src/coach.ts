import { focusWorld } from './page';
import type { Guide } from './scene/guide';
import type { WorldEvent } from './session';
import type { World } from './world';

export interface Card {
  readonly small?: string;
  readonly title: string;
  readonly lines: readonly string[];
  readonly button: string;
}

const GRADUATED = {
  coast: 'holobiont.graduated',
  reef: 'holobiont.graduated.reef',
  leaf: 'holobiont.graduated.leaf',
  sky: 'holobiont.graduated.sky',
};

/** Remembers on this device that a world's lessons are done. Private windows may refuse, which is fine. */
export function hasGraduated(side: World['side']): boolean {
  try {
    return localStorage.getItem(GRADUATED[side]) === 'yes';
  } catch {
    return false;
  }
}

function rememberGraduation(side: World['side']): void {
  try {
    localStorage.setItem(GRADUATED[side], 'yes');
  } catch {
    // Nothing is lost except the shortcut on the title screen.
  }
}

const root = document.getElementById('card') as HTMLElement;
const button = root.querySelector('button') as HTMLButtonElement;
root.inert = true;

/** Teaches one thing at a time. Time stands still whenever there is something to read. */
export class Coach {
  /** What the scene should point at during the first lesson. */
  guide: Guide | null = null;

  private readonly seen = new Set<string>();
  private next: () => void = () => {};
  private waitingForTouch = false;

  /** A card is up, so labels on the world should stay out of its way. */
  get reading(): boolean {
    return root.classList.contains('on');
  }

  constructor(private readonly world: World) {
    button.onclick = () => {
      this.dismiss();
      this.next();
    };
  }

  /** Puts the card away without doing what its button does. */
  dismiss(): void {
    root.classList.remove('on');
    if (root.contains(document.activeElement)) focusWorld();
    root.inert = true;
    this.waitingForTouch = false;
    this.world.session.paused = false;
  }

  begin(lessons: boolean): void {
    const { solo, script } = this.world;
    solo.begin(lessons);
    if (lessons) this.teach();
    else this.show(script.fullTides(), () => {});
  }

  /** The first thing a new keeper reads. */
  welcome(season: number): void {
    const card = {
      small: `Season ${season}`,
      title: 'A new keeper',
      lines: [
        'The waters are not the ones you knew, and nobody in town has met you.',
        'The last keeper left you one thing at most. The rules have not changed. What you make of them can.',
      ],
      button: 'Start night 1',
    };
    this.show(card, () => {});
  }

  /** Called every frame, so the first lesson can wait for a finger. */
  update(): void {
    const { session } = this.world;
    if (this.waitingForTouch && session.touch) {
      this.waitingForTouch = false;
      session.paused = false;
    }
  }

  tell(events: readonly WorldEvent[]): void {
    const { session, script, solo } = this.world;
    this.guide = script.guide();
    for (const event of events) {
      if (event.kind === 'tide-turned') return this.afterTide(event);
      const card = script.mishap(event);
      if (card && !this.seen.has(card.title)) {
        this.seen.add(card.title);
        this.show(card, () => {});
      }
    }
    const stuck = session.state.lesson === null ? null : script.stuck();
    if (stuck) {
      this.show(stuck, () => {
        solo.retry();
        this.guide = script.guide();
      });
    }
  }

  show({ small, title, lines, button: label }: Card, next: () => void): void {
    this.next = next;
    this.world.session.paused = true;
    this.world.session.drop();
    const text = (tag: string, words: string) => {
      const node = document.createElement(tag);
      node.textContent = words;
      return node;
    };
    root
      .querySelector('div')
      ?.replaceChildren(
        ...(small ? [text('small', small)] : []),
        text('h2', title),
        ...lines.map((line) => text('p', line)),
      );
    button.textContent = label;
    root.inert = false;
    root.classList.add('on');
    button.focus({ preventScroll: true });
  }

  private afterTide(event: WorldEvent): void {
    const { session, script, side } = this.world;
    const verdict = script.verdict(event);
    if (!verdict) return this.show(script.report(event), () => {});
    if (session.state.lesson !== null) return this.teach(verdict.lead);
    rememberGraduation(side);
    this.show(script.fullTides(verdict.lead), () => {});
  }

  private teach(lead?: string): void {
    const { session, script, solo } = this.world;
    solo.checkpoint();
    this.guide = script.guide();
    this.show(script.lesson(lead), () => {
      // The first lesson does not start the clock until the player has actually touched the world.
      if (this.guide) this.waitingForTouch = session.paused = true;
    });
  }
}
