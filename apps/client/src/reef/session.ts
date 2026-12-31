import { tideFamily } from '@holobiont/rules';
import {
  balance,
  reefInPlay,
  shapeCurrent,
  type Current,
  type ReefAction,
  type ReefEvent,
  type ReefView,
} from '@holobiont/simulation';
import { Session, type Touch } from '../session';

export class ReefSession extends Session<ReefView, ReefAction, ReefEvent> {
  protected hand({ from, to }: Touch): ReefAction | null {
    return this.canPush ? { kind: 'current', from, to } : null;
  }

  protected acted({ current }: ReefView): boolean {
    return current !== null;
  }

  /** The current this drag is asking for, whether or not the pump can answer yet. */
  get drawn(): Current | null {
    return this.touch && shapeCurrent(this.touch.from, this.touch.to);
  }

  /** Whether a current sent on the next beat would be accepted. */
  get canPush(): boolean {
    const { hold } = this.state;
    return hold.recovering === 0 && !this.cold;
  }

  /** The spring has too little warmth left for what the hand is asking. */
  get cold(): boolean {
    const { drawn, state } = this;
    if (!reefInPlay(state, 'warmth')) return false;
    const needs = tideFamily.reef.current[drawn?.strength ?? 'gentle'].heat;
    return balance(state.ledger, 'heat', 'spring') < needs;
  }
}
