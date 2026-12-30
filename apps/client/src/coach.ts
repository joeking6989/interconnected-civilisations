import type { Point } from '@holobiont/rules';
import {
  balance,
  currentLesson,
  DISTRICTS,
  nextLight,
  safeRoute,
  shoals,
  type CoastEvent,
  type TideReport,
} from '@holobiont/simulation';
import {
  DISTRICT,
  FIRST_OVERHEAT,
  FIRST_ROCK,
  fullNightsCard,
  lessonCard,
  LESSONS,
  OUT_OF_OIL,
  type Card,
} from './script';
import type { Session } from './session';

const GRADUATED = 'holobiont.graduated';

/** Remembers on this device that the lessons are done. Private windows may refuse, which is fine. */
export function hasGraduated(): boolean {
  try {
    return localStorage.getItem(GRADUATED) === 'yes';
  } catch {
    return false;
  }
}

function rememberGraduation(): void {
  try {
    localStorage.setItem(GRADUATED, 'yes');
  } catch {
    // Nothing is lost except the shortcut on the title screen.
  }
}

export interface Guide {
  readonly route: readonly Point[];
  readonly target: Point;
}

/** Teaches one thing at a time. Time stands still whenever there is something to read. */
export class Coach {
  /** The path and ring drawn on the water during the first lesson. */
  guide: Guide | null = null;

  private readonly card = document.getElementById('card') as HTMLElement;
  private readonly button = this.card.querySelector('button') as HTMLButtonElement;
  private readonly seen = new Set<Card>();
  private next: () => void = () => {};
  private waitingForTouch = false;

  /** A card is up, so labels on the water should stay out of its way. */
  get reading(): boolean {
    return this.card.classList.contains('on');
  }

  constructor(private readonly session: Session) {
    this.button.addEventListener('click', () => {
      this.card.classList.remove('on');
      this.card.inert = true;
      session.paused = false;
      this.next();
    });
    this.card.inert = true;
  }

  begin(lessons: boolean): void {
    this.session.begin(lessons);
    if (lessons) this.teach();
    else this.show(fullNightsCard(), () => {});
  }

  /** Called every frame, so the first lesson can wait for a finger. */
  update(): void {
    if (this.waitingForTouch && this.session.aim) {
      this.waitingForTouch = false;
      this.session.paused = false;
    }
  }

  tell(events: readonly CoastEvent[]): void {
    const { state } = this.session;
    this.plotGuide();
    for (const event of events) {
      if (event.kind === 'tide-turned') return this.afterNight(event.report);
      if (event.kind === 'grounded') this.once(FIRST_ROCK);
      if (event.kind === 'lens-overheated') this.once(FIRST_OVERHEAT);
    }
    const afloat = Object.values(state.boats).some(
      ({ status }) => status === 'underway' || status === 'grounded',
    );
    const empty = balance(state.ledger, 'light', 'lamp') === 0;
    if (state.lesson !== null && empty && (afloat || state.scout.status === 'searching')) {
      this.show(OUT_OF_OIL, () => {
        this.session.retry();
        this.plotGuide();
      });
    }
  }

  private afterNight(report: TideReport): void {
    // Every night opens with a boat far out, which only the far beam can reach.
    this.session.mode = 'narrow';
    const { state } = this.session;
    if (report.lesson) {
      const lead = report.passed
        ? LESSONS[report.lesson].passed
        : 'The tide turned too soon. Have another go.';
      if (state.lesson !== null) return this.teach(lead);
      rememberGraduation();
      return this.show(fullNightsCard(lead), () => {});
    }
    const missed = DISTRICTS.filter((name) => state.asleep[name]).map((name) => DISTRICT[name]);
    this.show(
      {
        small: `Night ${state.nights} is over.`,
        title: missed.length === 0 ? 'Every window is lit' : `Dark tonight: ${missed.join(', ')}`,
        lines: [
          missed.length === 0
            ? 'The town is fed and the crops are watered.'
            : 'Repairs take 1 timber each. The scout can fetch more from the wreck.',
          'The rocks have shifted with the tide.',
        ],
        button: `Start night ${state.nights + 1}`,
      },
      () => {},
    );
  }

  private teach(lead?: string): void {
    this.session.checkpoint();
    this.plotGuide();
    this.show(lessonCard(this.session.state, lead), () => {
      // The first lesson does not start the clock until the player has actually touched the sea.
      if (this.guide) this.waitingForTouch = this.session.paused = true;
    });
  }

  private once(card: Card): void {
    if (this.seen.has(card)) return;
    this.seen.add(card);
    this.show(card, () => {});
  }

  private show({ small, title, lines, button }: Card, next: () => void): void {
    this.next = next;
    this.session.paused = true;
    this.session.aim = null;
    const text = (tag: string, words: string) => {
      const node = document.createElement(tag);
      node.textContent = words;
      return node;
    };
    this.card
      .querySelector('div')
      ?.replaceChildren(
        ...(small ? [text('small', small)] : []),
        text('h2', title),
        ...lines.map((l) => text('p', l)),
      );
    this.button.textContent = button;
    this.card.inert = false;
    this.card.classList.add('on');
    this.button.focus({ preventScroll: true });
  }

  private plotGuide(): void {
    const { state } = this.session;
    const { skiff } = state.boats;
    this.guide = null;
    if (currentLesson(state)?.name !== 'lamp' || skiff.status === 'moored') return;
    const rocks = shoals(state);
    const target = skiff.status === 'grounded' ? { x: skiff.x, y: skiff.y } : nextLight(skiff, rocks, 150);
    this.guide = { route: safeRoute(skiff, rocks), target };
  }
}
