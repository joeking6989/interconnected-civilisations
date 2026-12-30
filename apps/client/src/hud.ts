import { tideFamily } from '@holobiont/rules';
import {
  balance,
  beamReach,
  BOATS,
  DISTRICTS,
  inPlay,
  type CoastEvent,
  type CoastState,
  type Refusal,
} from '@holobiont/simulation';
import type { Coach } from './coach';
import { DISTRICT_ANCHOR } from './scene/harbour';
import { toWorld } from './scene/kit';
import type { Stage } from './scene/stage';
import { DISTRICT, goals, SCOUT_SECONDS } from './script';
import type { Session } from './session';

const law = tideFamily.coast;
const seconds = (beats: number) => (beats * tideFamily.beatMs) / 1000;

const REFUSED: Partial<Record<Refusal, string>> = {
  'not-enough-water': 'Not enough water in the barrel yet. It refills slowly.',
  'terraces-full': 'The farm has had its water tonight.',
  'lens-clean': 'The lens is already clean.',
  'no-timber': 'No timber. Send the scout to the wreck.',
  'scout-already-out': 'The scout has already been out tonight.',
};

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  parent: HTMLElement,
  className = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  parent.append(node);
  return node;
}

/** Only touches the page when something changed, so a quiet frame costs nothing. */
function write(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

interface Gauge {
  readonly fill: HTMLElement;
  readonly value: HTMLElement;
  readonly root: HTMLElement;
}

interface Action {
  readonly button: HTMLButtonElement;
  readonly note: HTMLElement;
}

export class Hud {
  private readonly gauges: Record<'lamp' | 'heat' | 'water', Gauge>;
  private readonly actions: Record<'beam' | 'farm' | 'wash' | 'scout' | 'repair' | 'rest', Action>;
  private readonly tags = new Map<string, HTMLElement>();
  private sayUntil = 0;

  constructor(
    private readonly session: Session,
    private readonly stage: Stage,
    private readonly coach: Coach,
  ) {
    const gauges = element('gauges');
    const gauge = (label: string, limit?: number): Gauge => {
      const root = make('div', gauges, 'gauge');
      make('span', root).textContent = label;
      const value = make('output', root);
      const track = make('div', root, 'track');
      const fill = make('i', track);
      if (limit !== undefined) make('b', track).style.left = `${limit * 100}%`;
      return { root, fill, value };
    };
    this.gauges = {
      lamp: gauge('Lamp oil'),
      heat: gauge('Lens heat', law.lens.relightAt / law.lens.heatLimit),
      water: gauge('Barrel water', law.terraceWater / law.cistern.capacity),
    };

    const panel = element('actions');
    const action = (press: () => void): Action => {
      const button = make('button', panel);
      button.type = 'button';
      button.addEventListener('click', press);
      make('strong', button);
      return { button, note: make('small', button) };
    };
    this.actions = {
      beam: action(() => (session.mode = session.mode === 'narrow' ? 'broad' : 'narrow')),
      farm: action(() => session.queue({ kind: 'water-terraces' })),
      wash: action(() => session.queue({ kind: 'wash-lens' })),
      scout: action(() => session.queue({ kind: 'send-scout' })),
      repair: action(() => {
        const district = DISTRICTS.find((name) => session.state.asleep[name]);
        if (district) session.queue({ kind: 'repair', district });
      }),
      rest: action(() => (session.speed = 8)),
    };
  }

  say(text: string, seconds = 5): void {
    write(element('say'), text);
    element('say').classList.add('on');
    this.sayUntil = performance.now() + seconds * 1000;
  }

  hush(): void {
    this.sayUntil = 0;
  }

  refuse(reason: Refusal | undefined): void {
    const text = reason && REFUSED[reason];
    if (text) this.say(text, 3);
  }

  tell(events: readonly CoastEvent[]): void {
    for (const event of events) {
      // Any news worth seeing brings time back to its normal pace.
      this.session.speed = 1;
      switch (event.kind) {
        case 'sailed':
          if (event.boat === 'ferry') this.say('The ferry is coming in from the right.');
          break;
        case 'crate-lost':
          this.say(`The ${event.boat} hit a rock and lost a crate. Hold your light on it to free it.`, 6);
          break;
        case 'refloated':
          this.say(`The ${event.boat} is free. Lead it on.`, 4);
          break;
        case 'moored':
          this.say(`The ${event.boat} is home.`, 4);
          break;
        case 'scout-found':
          this.say('The scout is back with timber.', 4);
          break;
        case 'lens-relit':
          this.say('The lamp is ready again.', 3);
          break;
        case 'grounded':
        case 'lens-overheated':
        case 'tide-turned':
          break;
      }
    }
  }

  update(): void {
    const { session } = this;
    const { state } = session;
    const { ledger, lens } = state;
    if (performance.now() > this.sayUntil) element('say').classList.remove('on');

    const lessons = state.lesson !== null;
    write(
      element('tide-name'),
      lessons
        ? `Lesson ${(state.lesson ?? 0) + 1} of ${tideFamily.lessons.nights.length}`
        : `Night ${state.nights + 1}`,
    );
    const left = Math.ceil(seconds(tideFamily.beatsPerTide - state.tideBeat));
    write(element('tide-left'), `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    element('tide-fill').style.transform = `scaleX(${1 - state.tideBeat / tideFamily.beatsPerTide})`;
    // The first lesson has no clock to worry about.
    element('tide').classList.toggle('untimed', state.lesson === 0);

    this.updateGoals(state);
    this.updateGauges(state);
    this.updateActions(state);
    this.updateTags(state);
    this.explainReach(session, lens.salt);
    if (balance(ledger, 'light', 'lamp') === 0 && session.aim && !lessons) {
      this.say('The oil is gone until morning. Rest until the tide turns.', 3);
    }
  }

  private updateGoals(state: CoastState): void {
    const list = element('goals');
    const jobs = goals(state);
    while (list.children.length < jobs.length) make('li', list);
    [...list.children].forEach((node, i) => {
      const item = node as HTMLElement;
      const job = jobs[i];
      item.hidden = !job;
      if (!job) return;
      write(item, job.optional ? `${job.text} (if you can)` : job.text);
      item.classList.toggle('done', job.done);
    });
  }

  private updateGauges(state: CoastState): void {
    const { ledger, lens } = state;
    const set = ({ root, fill, value }: Gauge, shown: boolean, amount: number, limit: number) => {
      root.hidden = !shown;
      fill.style.transform = `scaleX(${amount / limit})`;
      write(value, String(amount));
    };
    const { lamp, heat, water } = this.gauges;
    set(lamp, inPlay(state, 'oil'), balance(ledger, 'light', 'lamp'), law.lamp.capacity);
    set(heat, inPlay(state, 'heat'), balance(ledger, 'heat', 'lens'), law.lens.heatLimit);
    set(water, inPlay(state, 'farm'), balance(ledger, 'water', 'cistern'), law.cistern.capacity);
    heat.root.classList.toggle('alarm', lens.tooHot);
  }

  private updateActions(state: CoastState): void {
    const { ledger, lens, scout, boats, asleep } = state;
    const { mode } = this.session;
    const water = balance(ledger, 'water', 'cistern');
    const timber = balance(ledger, 'timber', 'yard');
    const watered = balance(ledger, 'water', 'terraces') >= law.terraceWater;
    const dark = DISTRICTS.find((name) => asleep[name]);
    const searching = scout.status === 'searching';

    /** `nudge` makes a button pulse while a lesson is waiting for it. */
    const set = (
      { button, note }: Action,
      shown: boolean,
      title: string,
      detail: string,
      ready: boolean,
      nudge = false,
    ) => {
      button.hidden = !shown;
      write(button.firstElementChild as HTMLElement, title);
      write(note, detail);
      button.classList.toggle('idle', !ready);
      button.classList.toggle('nudge', nudge && state.lesson !== null);
    };
    const { beam, farm, wash, scout: send, repair, rest } = this.actions;

    const boat = BOATS.map((name) => boats[name]).find(({ status }) => status === 'underway');
    const near = boat !== undefined && Math.hypot(boat.x, boat.y) < law.lens.broad.reach;
    const wrongBeam = boat !== undefined && near === (mode === 'narrow');
    set(
      beam,
      inPlay(state, 'heat'),
      mode === 'narrow' ? 'Far beam' : 'Wide beam',
      mode === 'narrow' ? 'Tap for wide: short, cool' : 'Tap for far: long, hot',
      true,
      wrongBeam,
    );
    set(
      farm,
      inPlay(state, 'farm') && !asleep.terraces,
      'Water the farm',
      watered ? 'Done tonight' : `Uses ${law.terraceWater} water`,
      !watered && water >= law.terraceWater,
      !watered && water >= law.terraceWater,
    );
    set(
      wash,
      inPlay(state, 'salt'),
      'Wash the lens',
      lens.salt === 0 ? 'Clean' : `Longer reach, uses ${law.lens.clearSaltWater} water`,
      lens.salt > 0 && water >= law.lens.clearSaltWater,
      lens.salt > 0,
    );
    set(
      send,
      inPlay(state, 'scout'),
      searching ? 'Scout at the wreck' : 'Send the scout',
      searching
        ? `Light it: ${seconds(scout.light)} of ${SCOUT_SECONDS} seconds`
        : scout.status === 'done'
          ? 'Back with timber'
          : 'Fetches 1 timber',
      scout.status === 'home',
      scout.status === 'home',
    );
    set(
      repair,
      dark !== undefined,
      `Repair the ${DISTRICT[dark ?? 'quay']}`,
      timber > 0 ? 'Uses 1 timber' : 'Needs 1 timber',
      timber > 0,
      timber > 0,
    );
    const afloat = BOATS.some(
      (name) => boats[name].status === 'underway' || boats[name].status === 'grounded',
    );
    const finished = goals(state).every(({ done, optional }) => done || optional);
    const noOil = balance(ledger, 'light', 'lamp') === 0;
    set(
      rest,
      state.lesson === null && ((finished && !afloat) || noOil),
      'Rest',
      'Pass the time quickly',
      true,
    );
  }

  /** Says why the light is falling short of the finger, since nothing on the water explains it. */
  private explainReach({ aim, mode, paused }: Session, salt: number): void {
    if (!aim || paused || performance.now() < this.sayUntil) return;
    if (Math.hypot(aim.x, aim.y) < beamReach(mode, salt) + 60) return;
    if (mode === 'broad') this.say("The wide beam can't reach that far. Change to the far beam.", 3);
    else if (salt > 0) this.say('Salt on the lens is cutting your reach. Wash it.', 3);
  }

  /** Small labels that follow things in the world. */
  private updateTags(state: CoastState): void {
    element('labels').hidden = this.coach.reading;
    if (this.coach.reading) return;
    const show = (key: string, text: string | null, at: { x: number; y: number }) => {
      let tag = this.tags.get(key);
      if (!tag) this.tags.set(key, (tag = make('span', element('labels'))));
      tag.hidden = text === null;
      if (text === null) return;
      write(tag, text);
      // Keep a label on screen even when its place is at the very edge.
      const half = tag.offsetWidth / 2 + 6;
      const x = Math.min(Math.max(at.x, half), innerWidth - half);
      tag.style.transform = `translate(${Math.round(x)}px, ${Math.round(at.y)}px) translate(-50%, -100%)`;
    };
    BOATS.forEach((name, i) => {
      const { status, freed } = state.boats[name];
      const above = this.stage.boatPlace(i).setY(7);
      const text =
        status === 'grounded'
          ? `Aground: hold light here ${seconds(freed)}/${seconds(law.boat.refloatBeats)}s`
          : status === 'underway'
            ? name === 'skiff'
              ? 'Skiff'
              : 'Ferry'
            : null;
      show(name, text, this.stage.project(above));
    });
    const wreck =
      state.scout.status === 'searching'
        ? `Hold light here ${seconds(state.scout.light)}/${SCOUT_SECONDS}s`
        : state.lesson !== null && inPlay(state, 'scout')
          ? 'Wreck'
          : null;
    show('wreck', wreck, this.stage.project(toWorld(law.wreck, 6)));
    const { guide } = this.coach;
    show(
      'guide',
      guide && !this.session.aim ? 'Hold here' : null,
      this.stage.project(this.stage.guideTarget.setY(3.4)),
    );
    show('harbour', guide ? 'Harbour' : null, this.stage.project(toWorld(law.harbour, 1.5)));
    for (const name of DISTRICTS) {
      const place = this.stage.project(DISTRICT_ANCHOR[name]);
      show(
        name,
        state.asleep[name] ? `${DISTRICT[name][0]?.toUpperCase()}${DISTRICT[name].slice(1)}: dark` : null,
        place,
      );
    }
  }
}
