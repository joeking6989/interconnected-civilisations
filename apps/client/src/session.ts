import { tideFamily, type Point } from '@holobiont/rules';
import {
  advanceHold,
  balance,
  createCoast,
  stepCoast,
  type BeamMode,
  type CoastAction,
  type CoastEvent,
  type CoastState,
  type Outcome,
} from '@holobiont/simulation';

/** Runs one coast on this device, one beat at a time, and remembers what the player's hand is doing. */
export class Session {
  state: CoastState;
  previous: CoastState;
  /** Where the thumb is pointing, or null when the lamp is covered. */
  aim: Point | null = null;
  mode: BeamMode = 'narrow';
  /** Nothing in the world moves while there is something to read. */
  paused = false;
  /** Runs the quiet end of a night faster. */
  speed = 1;

  private elapsed = 0;
  private sent = 0;
  private queued: CoastAction[] = [];
  private saved: CoastState;

  constructor(
    private readonly seed: string,
    private readonly onBeat: (events: readonly CoastEvent[], refused: readonly Outcome[]) => void,
  ) {
    this.state = createCoast(seed);
    this.previous = this.saved = this.state;
  }

  begin(lessons: boolean): void {
    this.state = createCoast(this.seed, { lessons });
    this.previous = this.saved = this.state;
  }

  /** Marks the start of a lesson, so that running out of oil means another go and not a long wait. */
  checkpoint(): void {
    this.saved = this.state;
    this.mode = 'narrow';
  }

  retry(): void {
    this.state = this.previous = this.saved;
    this.queued = [];
    this.mode = 'narrow';
  }

  queue(action: CoastAction): void {
    this.queued.push(action);
  }

  /** Whether a beam sent on the next beat would be accepted. Used to answer the hand before the beat lands. */
  get canShine(): boolean {
    const { lens, ledger } = this.state;
    return !lens.tooHot && lens.hold.recovering === 0 && balance(ledger, 'light', 'lamp') > 0;
  }

  get shining(): boolean {
    return this.aim !== null && this.canShine;
  }

  /** How far through the current beat we are, from 0 to 1, for smooth drawing between beats. */
  get phase(): number {
    return Math.min(1, this.elapsed / tideFamily.beatMs);
  }

  advance(milliseconds: number): void {
    if (this.paused) return;
    // A stalled tab resumes where it stopped. It never replays missed beats in a burst.
    this.elapsed += Math.min(milliseconds * this.speed, tideFamily.beatMs);
    if (this.elapsed < tideFamily.beatMs) return;
    this.elapsed -= tideFamily.beatMs;

    const actions = this.queued.splice(0);
    if (this.aim && this.canShine) actions.push({ kind: 'beam', aim: this.aim, mode: this.mode });
    const step = stepCoast(
      this.state,
      actions.map((action) => ({ ...action, id: String(this.sent++) })),
    );
    this.previous = this.state;
    this.state = step.state;
    this.onBeat(
      step.events,
      step.outcomes.filter(({ accepted }) => !accepted),
    );
  }

  /** Lit beats left in this hold. */
  get holdLeft(): number {
    const { hold } = this.state.lens;
    if (hold.recovering > 0) return 0;
    let left = 0;
    for (let next = hold; next.recovering === 0; next = advanceHold('surface-light', next, true)) left++;
    return left;
  }
}
