import { balance, skyInPlay, type SkyAction, type SkyEvent, type SkyView } from '@holobiont/simulation';
import { Session } from '../session';

/** Holding a finger anywhere burns. Where it is makes no difference, because a raft can only be told to rise. */
export class SkySession extends Session<SkyView, SkyAction, SkyEvent> {
  protected hand(): SkyAction {
    return { kind: 'burn' };
  }

  protected acted({ burning }: SkyView): boolean {
    return burning;
  }

  get able(): boolean {
    return !skyInPlay(this.state, 'fuel') || balance(this.state.ledger, 'heat', 'store') > 0;
  }
}
