import type { NotebookOrder } from '@holobiont/protocol';
import {
  Scientist,
  watchCoast,
  watchReef,
  watchLeaf,
  watchSky,
  type Guide,
  type Report,
  type Sighting,
} from '@holobiont/scientist';
import type { LeafView, CoastView, ReefView, Side, SkyView } from '@holobiont/simulation';
import type { Store } from './store';

const WATCH = { coast: watchCoast, reef: watchReef, sky: watchSky, leaf: watchLeaf } as const;

/** What makes one report worth sending again. */
const gist = ({ verdict, tests, idea, trying, gaps, outdated, guide }: Report): string =>
  [verdict, tests.at(-1)?.id, tests.length, idea, trying, gaps, outdated, guide.version].join();

/**
 * One keeper's scientist, running here for as long as their shared world does. It is given only what their own screen
 * was sent. It can suggest a small experiment to them. It cannot act, and it cannot reach the other keeper.
 */
export class Agent {
  private scientist: Scientist | null;
  private said = '';

  constructor(
    private readonly pair: string,
    private readonly side: Side,
    private readonly store: Store,
    private guide: Guide,
  ) {
    const { watching, memory } = store.notebook(pair, side);
    this.scientist = watching ? new Scientist(memory, guide) : null;
  }

  get report(): Report | null {
    return this.scientist?.report() ?? null;
  }

  /** Takes in one beat. Returns a report only when it has something new to say. */
  watch(world: CoastView | ReefView | SkyView | LeafView, guide: Guide): Report | null {
    this.guide = guide;
    if (!this.scientist) return null;
    this.scientist.adopt(guide);
    this.scientist.observe((WATCH[this.side] as (seen: typeof world) => Sighting)(world));
    const report = this.scientist.report();
    const gistNow = gist(report);
    if (gistNow === this.said) return null;
    this.said = gistNow;
    this.save();
    return report;
  }

  obey(order: NotebookOrder): Report | null {
    if (order.kind === 'forget') this.scientist &&= new Scientist(null, this.guide);
    else if (order.kind === 'watch') {
      if (!order.on) this.scientist = null;
      else this.scientist ??= new Scientist(null, this.guide);
    } else if (order.kind === 'strike') this.scientist?.strike(order.test, order.struck);
    else this.scientist?.[order.kind](order.experiment);
    this.save();
    return this.report;
  }

  save(): void {
    const memory = this.scientist?.write() ?? null;
    this.store.saveNotebook(this.pair, this.side, { watching: this.scientist !== null, memory });
  }
}
