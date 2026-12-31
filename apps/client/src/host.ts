import {
  createLink,
  stepLink,
  viewCoast,
  viewReef,
  type CoastAction,
  type CoastEvent,
  type CoastView,
  type LinkState,
  type Outcome,
  type ReefAction,
  type ReefEvent,
  type ReefView,
} from '@holobiont/simulation';
import type { Session, WorldEvent, WorldState } from './session';

/** Keeps time for the worlds on screen. */
export interface Host {
  advance(milliseconds: number): void;
  /** Called once, when the player leaves. */
  stop?(): void;
}

const reasons = (outcomes: readonly Outcome[]) => outcomes.flatMap(({ reason }) => (reason ? [reason] : []));

interface Rules<State, Action, Event> {
  create(seed: string, options: { lessons: boolean }): State;
  step(
    state: State,
    intents: readonly (Action & { readonly id: string })[],
  ): { state: State; events: readonly Event[]; outcomes: readonly Outcome[] };
}

/** One world, run on this device, for one player. */
export class SoloHost<
  State extends WorldState = WorldState,
  Action = unknown,
  Event extends WorldEvent = WorldEvent,
> implements Host {
  private sent = 0;
  private saved: State;

  constructor(
    private readonly session: Session<State, Action, Event>,
    private readonly rules: Rules<State, Action, Event>,
    private readonly seed: string,
  ) {
    this.saved = session.state;
  }

  begin(lessons: boolean): void {
    this.saved = this.rules.create(this.seed, { lessons });
    this.session.reset(this.saved);
  }

  /** Marks the start of a lesson, so that running out means another go and not a long wait. */
  checkpoint(): void {
    this.saved = this.session.state;
  }

  retry(): void {
    this.session.reset(this.saved);
  }

  advance(milliseconds: number): void {
    const { session } = this;
    if (session.paused || !session.tick(milliseconds)) return;
    const intents = session.take().map((action) => ({ ...action, id: String(this.sent++) }));
    const { state, events, outcomes } = this.rules.step(session.state, intents);
    session.land(state, events, reasons(outcomes));
  }
}

/** Both worlds on one device, for one visitor who switches seats. Always labelled as that, never as a partner. */
export class TwoSeatHost implements Host {
  private link: LinkState;
  private sent = 0;

  constructor(
    seed: string,
    private readonly coast: Session<CoastView, CoastAction, CoastEvent>,
    private readonly reef: Session<ReefView, ReefAction, ReefEvent>,
  ) {
    this.link = createLink(seed);
    coast.reset(viewCoast(this.link.coast));
    reef.reset(viewReef(this.link.reef));
  }

  advance(milliseconds: number): void {
    const { coast, reef } = this;
    if (coast.paused || reef.paused) return;
    const due = coast.tick(milliseconds);
    reef.elapsed = coast.elapsed;
    if (!due) return;
    const named = <Action>(action: Action) => ({ ...action, id: String(this.sent++) });
    const step = stepLink(this.link, { coast: coast.take().map(named), reef: reef.take().map(named) });
    this.link = step.state;
    if (step.coast) coast.land(viewCoast(step.coast.state), step.coast.events, reasons(step.coast.outcomes));
    if (step.reef) reef.land(viewReef(step.reef.state), step.reef.events, reasons(step.reef.outcomes));
  }
}
