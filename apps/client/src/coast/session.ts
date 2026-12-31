import {
  balance,
  type BeamMode,
  type CoastAction,
  type CoastEvent,
  type CoastView,
} from '@holobiont/simulation';
import { Session, type Touch } from '../session';

export class CoastSession extends Session<CoastView, CoastAction, CoastEvent> {
  mode: BeamMode = 'narrow';

  protected hand({ to }: Touch): CoastAction | null {
    return this.canShine ? { kind: 'beam', aim: to, mode: this.mode } : null;
  }

  protected acted({ lens }: CoastView): boolean {
    return lens.lit;
  }

  override land(state: CoastView, events: readonly CoastEvent[], refused: readonly string[]): void {
    // Every night opens with a boat far out, which only the far beam can reach.
    if (state.tideBeat === 0) this.mode = 'narrow';
    super.land(state, events, refused);
  }

  override reset(state: CoastView): void {
    super.reset(state);
    this.mode = 'narrow';
  }

  /** Where the finger is pointing the lamp, or null when it is covered. */
  get aim() {
    return this.touch?.to ?? null;
  }

  /** Whether a beam sent on the next beat would be accepted. Used to answer the hand before the beat lands. */
  get canShine(): boolean {
    const { lens, ledger } = this.state;
    return !lens.tooHot && lens.hold.recovering === 0 && balance(ledger, 'light', 'lamp') > 0;
  }

  get shining(): boolean {
    return this.aim !== null && this.canShine;
  }
}
