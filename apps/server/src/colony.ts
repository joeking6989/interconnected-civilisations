import { MACHINES } from '@holobiont/keepers';
import type { ColonyReply } from '@holobiont/protocol';
import {
  createLink,
  SIDES,
  stepLink,
  viewCoast,
  viewLeaf,
  viewReef,
  viewSky,
  type LinkState,
  type Side,
} from '@holobiont/simulation';

/** How long it goes on after somebody last looked. Nobody watching costs nothing. */
const LINGER_MS = 60_000;

/**
 * Four linked worlds with nobody in them. Every keeper is a machine, and everything that shows them says so. They live
 * in memory only, and start again from the same seed whenever the server does.
 */
export class Colony {
  private state: LinkState;
  private crossed = 0;
  private timer: NodeJS.Timeout | null = null;
  private looked = 0;

  constructor(
    seed: string,
    private readonly beatMs: number,
  ) {
    this.state = createLink(seed);
  }

  step(): void {
    const { coast, reef, sky, leaf, beat } = this.state;
    const named = <Action>(action: Action, i: number) => ({ ...action, id: `${beat}-${i}` });
    const { state, sent } = stepLink(this.state, {
      coast: MACHINES.coast(viewCoast(coast)).map(named),
      reef: MACHINES.reef(viewReef(reef)).map(named),
      sky: MACHINES.sky(viewSky(sky)).map(named),
      leaf: MACHINES.leaf(viewLeaf(leaf)).map(named),
    });
    this.state = state;
    this.crossed += sent.length;
  }

  /** What it is like in there now. Looking wakes it up. */
  look(): ColonyReply {
    this.looked = Date.now();
    this.timer ??= setInterval(() => this.turn(), this.beatMs);
    this.timer.unref();
    return {
      crossed: this.crossed,
      worlds: SIDES.map((side: Side) => {
        const { nights, asleep } = this.state[side];
        const homes = Object.values(asleep);
        return { side, nights, homes: homes.length, lit: homes.filter((dark) => !dark).length };
      }),
    };
  }

  private turn(): void {
    if (Date.now() - this.looked > LINGER_MS) return this.stop();
    try {
      this.step();
    } catch (error) {
      console.error(`The colony stopped: ${error instanceof Error ? error.message : 'unknown'}`);
      this.stop();
    }
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
