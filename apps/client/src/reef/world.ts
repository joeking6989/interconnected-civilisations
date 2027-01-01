import { tideFamily, type HomeName } from '@holobiont/rules';
import {
  balance,
  BEDS,
  capacityOf,
  createReef,
  DIVE_AIR,
  DWELLINGS,
  HOME_AIR,
  HOMES,
  isOpen,
  reefInPlay,
  RESERVE_AIR,
  stepReef,
  TRAP_HOLDS,
  type ReefEvent,
  type ReefRefusal,
} from '@holobiont/simulation';
import { watchReef } from '@holobiont/scientist';
import type { Cue } from '../audio';
import { Notebook } from '../notebook';
import { SoloHost } from '../host';
import { TOWN_REFUSED, type TownDesk } from '../town';
import { heading, type Action, type Gauge, type Readout, type Tag } from '../readout';
import type { Guide } from '../scene/guide';
import { upright } from '../scene/kit';
import type { World } from '../world';
import { DIVE_SECONDS, goals, HOME, reefScript } from './script';
import { ReefSession } from './session';
import { ReefStage } from './stage';

const law = tideFamily.reef;
const UNIT = tideFamily.grainsPerUnit;
/** What the town breathes in a tide, and one dive on top. */
const LIGHT_NEEDED = law.townOxygenUnits + law.diveOxygenUnits;
const REFUSED: Partial<Record<ReefRefusal, string>> = {
  ...TOWN_REFUSED,
  'reserve-empty': 'The reserve is still filling.',
  'home-full': 'That home is already full.',
  'not-enough-air': 'The workshop needs more air before anyone can dive.',
  'diver-already-out': 'The diver is already at the intake.',
  'intake-clear': 'The intake is already clear.',
  'spring-cold': 'The spring is too cold for that.',
  'trap-there': 'The trap is already over that bed.',
  'trap-empty': 'There is nothing in the trap.',
};
const capital = (word: string) => `${word[0]?.toUpperCase()}${word.slice(1)}`;

export class ReefWorld implements World {
  readonly side = 'reef';
  readonly session: ReefSession;
  readonly solo;
  readonly stage = new ReefStage();
  readonly script;
  readonly notebook = new Notebook('reef');

  constructor(seed: string) {
    this.session = new ReefSession(createReef(seed));
    this.solo = new SoloHost(this.session, { create: createReef, step: stepReef }, seed);
    this.script = reefScript(this.session);
    this.session.witness = (state) => {
      if (state.lesson === null) this.notebook.observe(watchReef(state));
    };
  }

  get desk(): TownDesk | null {
    const { session, side } = this;
    const { lesson, town, ledger } = session.state;
    if (lesson !== null) return null;
    return { side, town, ledger, order: (action) => session.queue(action) };
  }

  draw(guide: Guide | null, milliseconds: number): void {
    this.stage.draw(this.session, guide, milliseconds);
  }

  readout(guide: Guide | null): Readout {
    const { state } = this.session;
    return {
      title: heading(state, law.lessons.length),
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
    if (!reefInPlay(state, 'warmth')) return [];
    const warmth = balance(state.ledger, 'heat', 'spring');
    const reserve = balance(state.ledger, 'oxygen', 'reserve');
    return [
      {
        label: 'Spring warmth',
        look: 'heat',
        amount: warmth,
        limit: law.spring.capacity,
        alarm: warmth < 20,
      },
      { label: 'Reserve air', look: 'air', amount: reserve, limit: RESERVE_AIR },
    ];
  }

  private actions(): Action[] {
    const { session } = this;
    const { state } = session;
    const { ledger } = state;
    const learning = state.lesson !== null;
    const air = (home: HomeName) => balance(ledger, 'oxygen', home);
    const diving = learning && reefInPlay(state, 'dive');
    const list: Action[] = [];

    const [neediest] = [...DWELLINGS].sort((a, b) => air(a) - air(b));
    if (reefInPlay(state, 'reserve') && neediest && !diving) {
      const need = air(neediest) < HOME_AIR;
      const stocked = balance(ledger, 'oxygen', 'reserve') >= RESERVE_AIR;
      list.push({
        key: 'reserve',
        title: 'Open the reserve',
        note: !need
          ? 'Both homes are full'
          : stocked
            ? `Fills the ${HOME[neediest]}, stirs silt`
            : 'Refilling',
        ready: need && stocked,
        press: () => session.queue({ kind: 'open-reserve', home: neediest }),
      });
    }
    if (reefInPlay(state, 'dive')) {
      const working = state.diver.status === 'working';
      const filled = air('workshop') >= DIVE_AIR;
      const left = ((law.diveBeats - state.diver.worked) * tideFamily.beatMs) / 1000;
      const ready = !working && filled && state.clog > 0;
      list.push({
        key: 'dive',
        title: working ? 'Diver at the intake' : 'Send the diver',
        note: working
          ? `Keep the water still: ${Math.ceil(left)} seconds`
          : state.clog === 0
            ? 'The intake is clear'
            : filled
              ? `Takes ${DIVE_SECONDS} seconds`
              : `Workshop air ${air('workshop')} of ${DIVE_AIR}`,
        ready,
        nudge: learning && ready,
        press: () => session.queue({ kind: 'send-diver' }),
      });
    }
    if (reefInPlay(state, 'trap') && !diving) list.push(...this.trapActions(learning));
    if (!learning && goals(state).every(({ done, optional }) => done || optional)) {
      const press = () => (session.speed = 8);
      list.push({ key: 'rest', title: 'Rest', note: 'Pass the time quickly', ready: true, press });
    }
    return list;
  }

  private trapActions(learning: boolean): Action[] {
    const { session } = this;
    const { ledger, trap } = session.state;
    const held = balance(ledger, 'soil', 'trap');
    if (held > 0) {
      const press = () => session.queue({ kind: 'empty-trap' });
      const note = held >= TRAP_HOLDS ? 'Full. Feeds the gardens' : `Holding ${held} of ${TRAP_HOLDS}`;
      return [{ key: 'empty', title: 'Empty the trap', note, ready: !learning, press }];
    }
    const bed = trap === 'west' ? 'east' : 'west';
    const ready = balance(ledger, 'heat', 'spring') >= law.trapHeat;
    const title = trap === null ? 'Hang the silt trap' : `Move the trap ${bed}`;
    const press = () => session.queue({ kind: 'set-trap', bed });
    const note = `Uses ${law.trapHeat} warmth`;
    return [{ key: 'trap', title, note, ready, nudge: learning && trap === null, press }];
  }

  private tags(guide: Guide | null): Tag[] {
    const { session, stage } = this;
    const { state } = session;
    const list: Tag[] = [];
    for (const name of HOMES.filter((home) => isOpen(state, home))) {
      const { x, y, r } = law.homes[name];
      const air = balance(state.ledger, 'oxygen', name);
      const dark = name !== 'workshop' && state.asleep[name];
      list.push({
        key: name,
        text: `${capital(HOME[name])}${dark ? ': dark' : ''} ${air}/${capacityOf(name)}`,
        at: stage.project(upright({ x, y: y + r + 16 })),
      });
    }
    for (const bed of BEDS) {
      const silt = balance(state.ledger, 'soil', `silt-${bed}`);
      const counting = reefInPlay(state, 'trap');
      if (silt === 0 && !counting) continue;
      const { x, y, r } = law.beds[bed];
      const { landed, blocked } = state.lit[bed];
      const light = `Light ${Math.floor((landed - blocked) / UNIT)} of ${LIGHT_NEEDED}`;
      const text = !counting ? 'Silt' : silt === 0 ? light : `${light}, silt ${Math.ceil(silt / UNIT)}`;
      list.push({ key: `silt-${bed}`, text, at: stage.project(upright({ x, y: y - r - 10 })) });
    }
    if (state.diver.status === 'working') {
      const { x, y, r } = law.intake;
      list.push({
        key: 'diver',
        text: 'Keep the water still here',
        at: stage.project(upright({ x, y: y + r })),
      });
    }
    const start = guide?.route[0];
    if (start && !session.touch) {
      const at = stage.project(upright({ x: start.x, y: start.y - 100 }));
      list.push({ key: 'guide', text: 'Press here and drag', at });
    }
    return list;
  }

  news(event: ReefEvent): string | null {
    switch (event.kind) {
      case 'home-filled':
        return event.home === 'workshop' ? 'The diver has a full tank.' : `The ${HOME[event.home]} is full.`;
      case 'bubble-lost':
        return 'A bubble got away to the surface.';
      case 'bubble-caught':
        return 'Caught on the coral. Hold a current across it.';
      case 'bed-cleared':
        return 'That bed is clear.';
      case 'reserve-opened':
        return 'The reserve is open. Silt is settling on the beds.';
      case 'dive-done':
        return 'The intake is clear and the spring is running warm.';
      case 'dive-failed':
        return 'The diver was swept away. Fill the workshop to try again.';
      case 'silt-arrived':
        return `Brown water is coming down over the ${event.bed} kelp.`;
      case 'trap-full':
        return 'The silt trap is full. The rest is getting past it.';
      case 'vents-choked':
        return 'The intake is choked, so the vents have nothing to give. Send the diver.';
      case 'spring-cold':
      case 'air-delivered':
      case 'bubble-freed':
      case 'tide-turned':
        return null;
    }
  }

  refusal(reason: ReefRefusal): string | undefined {
    return REFUSED[reason];
  }

  hint(): string | null {
    const { touch, cold, drawn, state } = this.session;
    if (!touch || !cold) return null;
    const some = balance(state.ledger, 'heat', 'spring') > 0;
    if (some && drawn?.strength === 'strong') return 'Too cold for a strong current. Try a shorter drag.';
    return 'The spring has gone cold. It warms again when the tide turns.';
  }

  sound() {
    return { rain: 0, hum: Number(this.session.state.current !== null), under: true };
  }

  cue(event: ReefEvent): Cue | null {
    if (event.kind === 'home-filled' || event.kind === 'dive-done') return 'arrival';
    if (event.kind === 'air-delivered') return 'pop';
    if (event.kind === 'bubble-caught' || event.kind === 'dive-failed') return 'knock';
    if (event.kind === 'bubble-freed' || event.kind === 'bed-cleared') return 'relief';
    return event.kind === 'tide-turned' ? 'bell' : null;
  }
}
