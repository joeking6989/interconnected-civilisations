import { tideFamily } from '@holobiont/rules';
import {
  balance,
  beamReach,
  BOATS,
  createCoast,
  DISTRICTS,
  inPlay,
  stepCoast,
  type CoastEvent,
  type Refusal,
} from '@holobiont/simulation';
import type { Cue } from '../audio';
import { SoloHost } from '../host';
import { heading, type Action, type Gauge, type Readout, type Tag } from '../readout';
import type { Guide } from '../scene/guide';
import { toWorld } from '../scene/kit';
import type { World } from '../world';
import { DISTRICT_ANCHOR } from './harbour';
import { coastScript, DISTRICT, goals, SCOUT_SECONDS } from './script';
import { CoastSession } from './session';
import { CoastStage } from './stage';

const law = tideFamily.coast;
const seconds = (beats: number) => (beats * tideFamily.beatMs) / 1000;

const REFUSED: Partial<Record<Refusal, string>> = {
  'not-enough-water': 'Not enough water in the barrel yet. It refills slowly.',
  'terraces-full': 'The farm has had its water tonight.',
  'lens-clean': 'The lens is already clean.',
  'no-timber': 'No timber. Send the scout to the wreck.',
  'scout-already-out': 'The scout has already been out tonight.',
};

export class CoastWorld implements World {
  readonly side = 'coast';
  readonly session: CoastSession;
  readonly solo;
  readonly stage = new CoastStage();
  readonly script;

  constructor(seed: string) {
    this.session = new CoastSession(createCoast(seed));
    this.solo = new SoloHost(this.session, { create: createCoast, step: stepCoast }, seed);
    this.script = coastScript(this.session);
  }

  draw(guide: Guide | null, milliseconds: number): void {
    this.stage.draw(this.session, guide, milliseconds);
  }

  readout(guide: Guide | null): Readout {
    const { state } = this.session;
    return {
      title: heading(state, tideFamily.lessons.nights.length),
      // The first lesson has no clock to worry about.
      untimed: state.lesson === 0,
      goals: goals(state),
      gauges: this.gauges(),
      actions: this.actions(),
      tags: this.tags(guide),
    };
  }

  private gauges(): Gauge[] {
    const { state } = this.session;
    const { ledger, lens } = state;
    const list: Gauge[] = [];
    if (inPlay(state, 'oil')) {
      const amount = balance(ledger, 'light', 'lamp');
      list.push({ label: 'Lamp oil', look: 'store', amount, limit: law.lamp.capacity });
    }
    if (inPlay(state, 'heat')) {
      const amount = balance(ledger, 'heat', 'lens');
      const { heatLimit: limit, relightAt: mark } = law.lens;
      list.push({ label: 'Lens heat', look: 'heat', amount, limit, mark, alarm: lens.tooHot });
    }
    if (inPlay(state, 'farm')) {
      const amount = balance(ledger, 'water', 'cistern');
      const { capacity: limit } = law.cistern;
      list.push({ label: 'Barrel water', look: 'water', amount, limit, mark: law.terraceWater });
    }
    return list;
  }

  private actions(): Action[] {
    const { session } = this;
    const { state, mode } = session;
    const { ledger, lens, scout, boats, asleep } = state;
    const learning = state.lesson !== null;
    const water = balance(ledger, 'water', 'cistern');
    const list: Action[] = [];

    if (inPlay(state, 'heat')) {
      const boat = BOATS.map((name) => boats[name]).find(({ status }) => status === 'underway');
      const near = boat !== undefined && Math.hypot(boat.x, boat.y) < law.lens.broad.reach;
      const narrow = mode === 'narrow';
      list.push({
        key: 'beam',
        title: narrow ? 'Far beam' : 'Wide beam',
        note: narrow ? 'Tap for wide: short, cool' : 'Tap for far: long, hot',
        ready: true,
        nudge: learning && boat !== undefined && near === narrow,
        press: () => (session.mode = narrow ? 'broad' : 'narrow'),
      });
    }
    if (inPlay(state, 'farm') && !asleep.terraces) {
      const watered = balance(ledger, 'water', 'terraces') >= law.terraceWater;
      const ready = !watered && water >= law.terraceWater;
      list.push({
        key: 'farm',
        title: 'Water the farm',
        note: watered ? 'Done tonight' : `Uses ${law.terraceWater} water`,
        ready,
        nudge: learning && ready,
        press: () => session.queue({ kind: 'water-terraces' }),
      });
    }
    if (inPlay(state, 'salt')) {
      const { clearSaltWater } = law.lens;
      list.push({
        key: 'wash',
        title: 'Wash the lens',
        note: lens.salt === 0 ? 'Clean' : `Longer reach, uses ${clearSaltWater} water`,
        ready: lens.salt > 0 && water >= clearSaltWater,
        nudge: learning && lens.salt > 0,
        press: () => session.queue({ kind: 'wash-lens' }),
      });
    }
    if (inPlay(state, 'scout')) {
      const searching = scout.status === 'searching';
      const ready = scout.status === 'home';
      list.push({
        key: 'scout',
        title: searching ? 'Scout at the wreck' : 'Send the scout',
        note: searching
          ? `Light it: ${seconds(scout.light)} of ${SCOUT_SECONDS} seconds`
          : ready
            ? 'Fetches 1 timber'
            : 'Back with timber',
        ready,
        nudge: learning && ready,
        press: () => session.queue({ kind: 'send-scout' }),
      });
    }
    const dark = DISTRICTS.find((name) => asleep[name]);
    if (dark) {
      const ready = balance(ledger, 'timber', 'yard') > 0;
      list.push({
        key: 'repair',
        title: `Repair the ${DISTRICT[dark]}`,
        note: ready ? 'Uses 1 timber' : 'Needs 1 timber',
        ready,
        nudge: learning && ready,
        press: () => session.queue({ kind: 'repair', district: dark }),
      });
    }
    if (this.canRest) {
      const press = () => (session.speed = 8);
      list.push({ key: 'rest', title: 'Rest', note: 'Pass the time quickly', ready: true, press });
    }
    return list;
  }

  /** Nothing useful is left to do tonight. */
  private get canRest(): boolean {
    const { state } = this.session;
    if (state.lesson !== null) return false;
    const afloat = BOATS.some((name) => ['underway', 'grounded'].includes(state.boats[name].status));
    const finished = !afloat && goals(state).every(({ done, optional }) => done || optional);
    return finished || balance(state.ledger, 'light', 'lamp') === 0;
  }

  private tags(guide: Guide | null): Tag[] {
    const { stage, session } = this;
    const { state } = session;
    const list: Tag[] = [];
    BOATS.forEach((name, i) => {
      const { status, freed } = state.boats[name];
      if (status !== 'grounded' && status !== 'underway') return;
      const at = stage.project(stage.boatPlace(i).setY(7));
      const label = name === 'skiff' ? 'Skiff' : 'Ferry';
      const stuck = `Aground: hold light here ${seconds(freed)}/${seconds(law.boat.refloatBeats)}s`;
      list.push({ key: name, text: status === 'grounded' ? stuck : label, at });
    });
    const wreck = stage.project(toWorld(law.wreck, 6));
    if (state.scout.status === 'searching') {
      const text = `Hold light here ${seconds(state.scout.light)}/${SCOUT_SECONDS}s`;
      list.push({ key: 'wreck', text, at: wreck });
    } else if (state.lesson !== null && inPlay(state, 'scout')) {
      list.push({ key: 'wreck', text: 'Wreck', at: wreck });
    }
    if (guide) {
      list.push({ key: 'harbour', text: 'Harbour', at: stage.project(toWorld(law.harbour, 1.5)) });
      if (!session.touch) {
        list.push({ key: 'guide', text: 'Hold here', at: stage.project(stage.guideTarget.setY(3.4)) });
      }
    }
    for (const name of DISTRICTS.filter((district) => state.asleep[district])) {
      const text = `${DISTRICT[name][0]?.toUpperCase()}${DISTRICT[name].slice(1)}: dark`;
      list.push({ key: name, text, at: stage.project(DISTRICT_ANCHOR[name]) });
    }
    return list;
  }

  news(event: CoastEvent): string | null {
    switch (event.kind) {
      case 'sailed':
        return event.boat === 'ferry' ? 'The ferry is coming in from the right.' : null;
      case 'crate-lost':
        return `The ${event.boat} hit a rock and lost a crate. Hold your light on it to free it.`;
      case 'refloated':
        return `The ${event.boat} is free. Lead it on.`;
      case 'moored':
        return `The ${event.boat} is home.`;
      case 'scout-found':
        return 'The scout is back with timber.';
      case 'lens-relit':
        return 'The lamp is ready again.';
      case 'grounded':
      case 'lens-overheated':
      case 'tide-turned':
        return null;
    }
  }

  refusal(reason: Refusal): string | undefined {
    return REFUSED[reason];
  }

  /** Says why the light is falling short of the finger, since nothing on the water explains it. */
  hint(): string | null {
    const { aim, mode, state } = this.session;
    if (!aim) return null;
    if (balance(state.ledger, 'light', 'lamp') === 0) {
      return 'The oil is gone until morning. Rest until the tide turns.';
    }
    const { salt } = state.lens;
    if (Math.hypot(aim.x, aim.y) < beamReach(mode, salt) + 60) return null;
    if (mode === 'broad') return "The wide beam can't reach that far. Change to the far beam.";
    return salt > 0 ? 'Salt on the lens is cutting your reach. Wash it.' : null;
  }

  sound() {
    const { raining } = this.session.state;
    return {
      rain: Math.min(1, raining.west + raining.east),
      hum: Number(this.session.shining),
      under: false,
    };
  }

  cue({ kind }: CoastEvent): Cue | null {
    if (kind === 'moored') return 'arrival';
    if (kind === 'grounded') return 'knock';
    if (kind === 'refloated' || kind === 'scout-found') return 'relief';
    return kind === 'tide-turned' ? 'bell' : null;
  }
}
