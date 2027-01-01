import { tideFamily } from '@holobiont/rules';
import {
  balance,
  BUDS,
  createLeaf,
  isBudding,
  leafInPlay,
  stepLeaf,
  type LeafEvent,
  type LeafRefusal,
} from '@holobiont/simulation';
import { watchLeaf } from '@holobiont/scientist';
import type { Cue } from '../audio';
import { SoloHost } from '../host';
import { Notebook } from '../notebook';
import { heading, type Action, type Gauge, type Readout, type Tag } from '../readout';
import type { Guide } from '../scene/guide';
import { upright } from '../scene/kit';
import type { World } from '../world';
import { BUD, goals, leafScript } from './script';
import { LeafSession } from './session';
import { LeafStage } from './stage';

const law = tideFamily.leaf;
const REFUSED: Partial<Record<LeafRefusal, string>> = {
  'not-enough-light': 'Not enough light stored for that yet.',
  'already-curled': 'The edges are already up.',
};
const capital = (word: string) => `${word[0]?.toUpperCase()}${word.slice(1)}`;

export class LeafWorld implements World {
  readonly side = 'leaf';
  readonly session: LeafSession;
  readonly solo;
  readonly stage = new LeafStage();
  readonly script;
  readonly notebook = new Notebook('leaf');
  /** Too small a place for a town. */
  readonly desk = null;

  constructor(seed: string) {
    this.session = new LeafSession(createLeaf(seed));
    this.solo = new SoloHost(this.session, { create: createLeaf, step: stepLeaf }, seed);
    this.script = leafScript(this.session);
    this.session.witness = (state) => {
      if (state.lesson === null) this.notebook.observe(watchLeaf(state));
    };
  }

  draw(guide: Guide | null, milliseconds: number): void {
    this.stage.draw(this.session, guide, milliseconds);
  }

  readout(guide: Guide | null): Readout {
    const { state } = this.session;
    return {
      title: heading(state, law.lessons.length),
      untimed: state.lesson === 0,
      beats: law.beatsPerNight,
      goals: goals(state),
      gauges: this.gauges(),
      actions: this.actions(),
      tags: this.tags(guide),
    };
  }

  private gauges(): Gauge[] {
    const { state } = this.session;
    if (!leafInPlay(state, 'curl')) return [];
    const amount = balance(state.ledger, 'light', 'store');
    const { capacity: limit } = law.store;
    return [{ label: 'Stored light', look: 'store', amount, limit, mark: law.curl.light }];
  }

  private actions(): Action[] {
    const { session } = this;
    const { state } = session;
    const learning = state.lesson !== null;
    const list: Action[] = [];
    if (leafInPlay(state, 'curl')) {
      const ready = state.curled === 0 && balance(state.ledger, 'light', 'store') >= law.curl.light;
      const left = Math.ceil((state.curled * tideFamily.beatMs) / 1000);
      list.push({
        key: 'curl',
        title: 'Curl the edges',
        note: state.curled > 0 ? `Up for ${left} more seconds` : `Uses ${law.curl.light} light`,
        ready,
        nudge: learning && ready,
        press: () => session.queue({ kind: 'curl' }),
      });
    }
    if (!learning && goals(state).every(({ done }) => done)) {
      const press = () => (session.speed = 8);
      list.push({ key: 'rest', title: 'Rest', note: 'Pass the time quickly', ready: true, press });
    }
    return list;
  }

  private tags(guide: Guide | null): Tag[] {
    const { session, stage } = this;
    const { state } = session;
    const list: Tag[] = BUDS.filter((bud) => isBudding(state, bud)).map((bud) => {
      const { x, y, r } = law.buds[bud];
      const text = `${capital(BUD[bud])} ${balance(state.ledger, 'water', bud)}/${law.budWater}`;
      return { key: bud, text, at: stage.project(upright({ x, y: y - r - 62 })) };
    });
    const start = guide?.route[0];
    if (start && !session.touch) {
      const at = stage.project(upright({ x: start.x, y: start.y + 60 }));
      list.push({ key: 'guide', text: 'Press and drag down', at });
    }
    return list;
  }

  news(event: LeafEvent): string | null {
    switch (event.kind) {
      case 'bud-open':
        return `The ${BUD[event.bud]} is open.`;
      case 'stem-drank':
        return 'The stem drank that one, and sent up some light.';
      case 'rain-landed':
        return 'Something huge and wet has landed on the leaf.';
      case 'drop-lost':
        return event.by === 'hole' ? 'That one went through a hole.' : 'That one rolled off the edge.';
      case 'uncurled':
        return 'The edges are down again.';
      case 'tide-turned':
        return null;
    }
  }

  refusal(reason: LeafRefusal): string | undefined {
    return REFUSED[reason];
  }

  hint(): string | null {
    return null;
  }

  sound() {
    return { rain: Number(this.session.state.rained > 0), hum: 0, under: false };
  }

  cue({ kind }: LeafEvent): Cue | null {
    if (kind === 'bud-open') return 'arrival';
    if (kind === 'stem-drank') return 'relief';
    if (kind === 'drop-lost' || kind === 'rain-landed') return 'pop';
    return kind === 'tide-turned' ? 'bell' : null;
  }
}
