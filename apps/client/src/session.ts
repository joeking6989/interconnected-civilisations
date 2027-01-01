import { tideFamily, type Point } from '@holobiont/rules';

/** The parts of a world's state that both worlds share. */
export interface WorldState {
  readonly beat: number;
  readonly tideBeat: number;
  readonly lesson: number | null;
  readonly nights: number;
  readonly season: number;
}
export interface WorldEvent {
  readonly kind: string;
}

export interface Listener<Event extends WorldEvent = WorldEvent> {
  hear(events: readonly Event[], refused: readonly string[]): void;
}

export interface Touch {
  readonly from: Point;
  readonly to: Point;
}

/** Beats a quick tap waits for its turn before it is forgotten. */
const PATIENCE = 3;

/** One keeper: the world as they see it and what their hand is doing. Something else keeps the time. */
export abstract class Session<
  State extends WorldState = WorldState,
  Action = unknown,
  Event extends WorldEvent = WorldEvent,
> {
  previous: State;
  touch: Touch | null = null;
  /** Nothing in the world moves while there is something to read. */
  paused = false;
  /** Runs the quiet end of a tide faster. */
  speed = 1;
  /** Milliseconds since the last beat landed. */
  elapsed = 0;

  private queued: Action[] = [];
  private lifted = false;
  private counted = false;
  private patience = 0;

  /** Told about every beat, after the state has moved on. */
  listener: Listener<Event> | null = null;

  /** Shown every beat, whether or not this world is the one on screen. */
  witness?(state: State): void;

  constructor(public state: State) {
    this.previous = state;
  }

  /** What holding the hand here asks for. */
  protected abstract hand(touch: Touch): Action;
  /** Whether the world could do it on the next beat. Used to answer the hand before the beat lands. */
  abstract get able(): boolean;
  /** Whether the hand did something on the beat that just landed. */
  protected abstract acted(state: State): boolean;

  press(place: Point): void {
    this.touch = { from: place, to: place };
    this.lifted = this.counted = false;
  }

  drag(place: Point): void {
    if (this.touch && !this.lifted) this.touch = { ...this.touch, to: place };
  }

  /** A tap shorter than a beat still counts for one beat, so quick hands are never ignored. */
  lift(): void {
    if (!this.touch) return;
    if (this.counted) this.touch = null;
    else {
      this.lifted = true;
      this.patience = PATIENCE;
    }
  }

  drop(): void {
    this.touch = null;
  }

  queue(action: Action): void {
    this.queued.push(action);
  }

  get grip(): Action | null {
    return this.touch && this.hand(this.touch);
  }

  takeQueued(): Action[] {
    return this.queued.splice(0);
  }

  /** Everything the keeper wants done on the coming beat. */
  take(): Action[] {
    const { grip } = this;
    return [...this.takeQueued(), ...(grip && this.able ? [grip] : [])];
  }

  land(state: State, events: readonly Event[], refused: readonly string[]): void {
    this.previous = this.state;
    this.state = state;
    if (this.touch) {
      this.counted ||= this.acted(state);
      if (this.lifted && (this.counted || --this.patience <= 0)) this.touch = null;
    }
    this.witness?.(state);
    this.listener?.hear(events, refused);
  }

  /** Puts a different moment on screen, with nothing carried over from the last one. */
  reset(state: State): void {
    this.state = this.previous = state;
    this.queued = [];
    this.touch = null;
    this.elapsed = 0;
  }

  /** How far through the current beat we are, from 0 to 1, for smooth drawing between beats. */
  get phase(): number {
    return Math.min(1, this.elapsed / tideFamily.beatMs);
  }

  /** Moves the clock on. Returns true when a beat is due. A stalled tab never replays missed beats in a burst. */
  tick(milliseconds: number): boolean {
    this.elapsed += Math.min(milliseconds * this.speed, tideFamily.beatMs);
    if (this.elapsed < tideFamily.beatMs) return false;
    this.elapsed -= tideFamily.beatMs;
    return true;
  }
}
