import { tideFamily, type BedName } from '@holobiont/rules';
import {
  balance,
  createSky,
  GARDENS,
  isGrowing,
  skyInPlay,
  stepSky,
  type SkyEvent,
  type SkyRefusal,
} from '@holobiont/simulation';
import { watchSky } from '@holobiont/scientist';
import type { Cue } from '../audio';
import { SoloHost } from '../host';
import { Notebook } from '../notebook';
import { heading, type Action, type Gauge, type Readout, type Tag } from '../readout';
import type { Guide } from '../scene/guide';
import { upright } from '../scene/kit';
import type { World } from '../world';
import { GARDEN, goals, skyScript } from './script';
import { SkySession } from './session';
import { SkyStage } from './stage';

const law = tideFamily.sky;
const REFUSED: Partial<Record<SkyRefusal, string>> = {
  'no-warmth': 'There is not enough warmth left for that.',
  'tank-empty': 'There is not enough water in the tank to drop.',
  'already-parted': 'The clouds are already apart.',
};
/** A wind faster than this gets a third arrow. */
const STRONG = (law.wind[0] + law.wind[1]) / 2;
const capital = (word: string) => `${word[0]?.toUpperCase()}${word.slice(1)}`;

export class SkyWorld implements World {
  readonly side = 'sky';
  readonly session: SkySession;
  readonly solo;
  readonly stage = new SkyStage();
  readonly script;
  readonly notebook = new Notebook('sky');
  /** Nobody lives on a raft but its keeper, so there is no town to run. */
  readonly desk = null;

  constructor(seed: string) {
    this.session = new SkySession(createSky(seed));
    this.solo = new SoloHost(this.session, { create: createSky, step: stepSky }, seed);
    this.script = skyScript(this.session);
    this.session.witness = (state) => {
      if (state.lesson === null) this.notebook.observe(watchSky(state));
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
      goals: goals(state),
      gauges: this.gauges(),
      actions: this.actions(),
      tags: this.tags(guide),
    };
  }

  private gauges(): Gauge[] {
    const { state } = this.session;
    const water = balance(state.ledger, 'water', 'tank');
    const list: Gauge[] = [{ label: 'Tank', look: 'water', amount: water, limit: law.tank.capacity }];
    if (skyInPlay(state, 'fuel')) {
      const amount = balance(state.ledger, 'heat', 'store');
      list.push({ label: 'Warmth', look: 'heat', amount, limit: law.store.capacity, alarm: amount < 15 });
    }
    return list;
  }

  private actions(): Action[] {
    const { session } = this;
    const { state } = session;
    const learning = state.lesson !== null;
    const list: Action[] = [];
    if (skyInPlay(state, 'ballast')) {
      const ready = !state.falling && balance(state.ledger, 'water', 'tank') >= law.ballast;
      const press = () => session.queue({ kind: 'drop-water' });
      const note = `Uses ${law.ballast} water. Leaps up`;
      list.push({ key: 'drop', title: 'Drop water', note, ready, nudge: learning && ready, press });
    }
    if (skyInPlay(state, 'clouds')) {
      const side: BedName = state.raft.x < 0 ? 'west' : 'east';
      const ready = !state.parted && balance(state.ledger, 'heat', 'store') >= law.part.heat;
      const press = () => session.queue({ kind: 'part-clouds', side });
      const note = state.parted ? 'The moon is through' : `On this side. Uses ${law.part.heat} warmth`;
      list.push({ key: 'part', title: 'Part the clouds', note, ready, press });
    }
    if (!learning && goals(state).every(({ done, optional }) => done || optional)) {
      const press = () => (session.speed = 8);
      list.push({ key: 'rest', title: 'Rest', note: 'Pass the time quickly', ready: true, press });
    }
    return list;
  }

  private tags(guide: Guide | null): Tag[] {
    const { session, stage } = this;
    const { state } = session;
    const list: Tag[] = GARDENS.filter((garden) => isGrowing(state, garden)).map((garden) => {
      const { x, y, r } = law.gardens[garden];
      const water = `${balance(state.ledger, 'water', garden)}/${law.gardenWater}`;
      const text = `${capital(GARDEN[garden])}${state.asleep[garden] ? ': bare' : ''} ${water}`;
      return { key: garden, text, at: stage.project(upright({ x, y: y + r })) };
    });
    state.winds.forEach((wind, layer) => {
      const arrow = (wind < 0 ? '‹' : '›').repeat(wind ** 2 > STRONG ** 2 ? 3 : 2);
      const y = ((layer + 0.5) * law.ceiling) / law.layers;
      list.push({ key: `wind-${layer}`, text: arrow, at: stage.project(upright({ x: -law.edge, y })) });
    });
    if (guide && !session.touch) {
      const at = stage.project(upright({ x: state.raft.x, y: state.raft.y + 190 }));
      list.push({ key: 'guide', text: 'Hold anywhere to rise', at });
    }
    return list;
  }

  news(event: SkyEvent): string | null {
    switch (event.kind) {
      case 'garden-watered':
        return `The ${GARDEN[event.garden]} has had its water.`;
      case 'tank-full':
        return 'The tank is full.';
      case 'struck':
        return 'Thunder is shaking the water out of your tank.';
      case 'warmth-gone':
        return 'The fire is out.';
      case 'clouds-closed':
        return 'The clouds have closed again.';
      case 'clouds-parted':
      case 'tide-turned':
        return null;
    }
  }

  refusal(reason: SkyRefusal): string | undefined {
    return REFUSED[reason];
  }

  hint(): string | null {
    const { touch, able } = this.session;
    return touch && !able ? 'The fire is out. Warm air can still lift you, and morning brings wood.' : null;
  }

  sound() {
    const { state } = this.session;
    return { rain: Number(state.struck || state.falling !== null), hum: Number(state.burning), under: false };
  }

  cue({ kind }: SkyEvent): Cue | null {
    if (kind === 'garden-watered') return 'arrival';
    if (kind === 'struck') return 'knock';
    if (kind === 'tank-full') return 'pop';
    return kind === 'tide-turned' ? 'bell' : null;
  }
}
