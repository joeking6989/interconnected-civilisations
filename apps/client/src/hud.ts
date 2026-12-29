import { tideFamily } from '@holobiont/rules';
import {
  balance,
  BOATS,
  DISTRICTS,
  type CoastEvent,
  type CoastState,
  type DistrictName,
  type Refusal,
} from '@holobiont/simulation';
import { DISTRICT_ANCHOR } from './scene/harbour';
import { toWorld } from './scene/kit';
import type { Stage } from './scene/stage';
import type { Session } from './session';

const law = tideFamily.coast;
const NAMES: Record<DistrictName, string> = { quay: 'Quay', lofts: 'Sail lofts', terraces: 'Terraces' };

const REFUSED: Partial<Record<Refusal, string>> = {
  'not-enough-water': 'The cistern is too low for that.',
  'terraces-full': 'The terraces have enough water for this tide.',
  'lens-clean': 'The glass is already clean.',
  'no-timber': 'There is no timber. Send the scout to the wreck.',
  'scout-already-out': 'The scout has already gone out this tide.',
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
  private readonly actions: Record<'beam' | 'terraces' | 'wash' | 'scout' | 'repair', Action>;
  private readonly districts: Record<DistrictName, HTMLElement>;
  private readonly tags = new Map<string, HTMLElement>();
  private sayUntil = 0;
  private hinted = 0;

  constructor(
    private readonly session: Session,
    private readonly stage: Stage,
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
      water: gauge('Cistern', law.terraceWater / law.cistern.capacity),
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
      terraces: action(() => session.queue({ kind: 'water-terraces' })),
      wash: action(() => session.queue({ kind: 'wash-lens' })),
      scout: action(() => session.queue({ kind: 'send-scout' })),
      repair: action(() => {
        const district = DISTRICTS.find((name) => session.state.asleep[name]);
        if (district) session.queue({ kind: 'repair', district });
      }),
    };

    const list = element('districts');
    this.districts = { quay: make('li', list), lofts: make('li', list), terraces: make('li', list) };
    element('tide-ferry').style.left = `${(law.boats.ferry.sailsAt / tideFamily.beatsPerTide) * 100}%`;
  }

  say(text: string, seconds = 5): void {
    write(element('say'), text);
    element('say').classList.add('on');
    this.sayUntil = performance.now() + seconds * 1000;
  }

  refuse(reason: Refusal | undefined): void {
    const text = reason && REFUSED[reason];
    if (text) this.say(text, 3);
  }

  tell(events: readonly CoastEvent[]): void {
    const { state } = this.session;
    for (const event of events) {
      switch (event.kind) {
        case 'sailed':
          if (event.boat === 'ferry')
            this.say('The ferry is out, away to the right. One spare crate aboard.');
          else if (state.tide === 0)
            this.say('Hold the water ahead of the boat. The helmsman steers for your light.', 9);
          break;
        case 'crate-lost':
          this.say(
            `The ${event.boat} has struck and lost a crate. Hold light on her until she works free.`,
            7,
          );
          break;
        case 'refloated':
          this.say(`The ${event.boat} is afloat again.`, 4);
          break;
        case 'moored':
          this.say(`The ${event.boat} is home.`, 4);
          break;
        case 'scout-found':
          this.say('The scout has timber from the wreck.', 4);
          break;
        case 'lens-overheated':
          this.say('The lens is too hot. It must cool before it will relight.', 5);
          break;
        case 'tide-turned': {
          const lit = DISTRICTS.every((name) => event.report.met[name]);
          const { clue } = tideFamily.tides[state.tideName];
          this.say(`${lit ? 'Every window is lit.' : 'The tide turns.'} ${clue}`, 8);
          break;
        }
        case 'grounded':
        case 'lens-relit':
          break;
      }
    }
    if (events.length === 0) this.hint(state);
  }

  /** One nudge at a time, and only while there is nothing more urgent to read. */
  private hint(state: CoastState): void {
    if (performance.now() < this.sayUntil || state.tide > 0) return;
    const hints: [boolean, string][] = [
      [state.tideBeat > 20, 'Rocks open a hull. Lead the boat round them.'],
      [
        balance(state.ledger, 'water', 'terraces') === 0 && state.tideBeat > 70,
        'The terraces are wilting. The cistern can water them once.',
      ],
      [state.tideBeat > 150, 'A scout can search the wreck, if you can spare the light to work by.'],
    ];
    const next = hints[this.hinted];
    if (next?.[0]) {
      this.hinted += 1;
      this.say(next[1], 6);
    }
  }

  update(): void {
    const { state, mode } = this.session;
    const { ledger, lens } = state;
    if (performance.now() > this.sayUntil) element('say').classList.remove('on');

    write(element('tide-name'), `Tide ${state.tide + 1}`);
    const left = Math.ceil(((tideFamily.beatsPerTide - state.tideBeat) * tideFamily.beatMs) / 1000);
    write(element('tide-left'), `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    element('tide-fill').style.transform = `scaleX(${state.tideBeat / tideFamily.beatsPerTide})`;

    const set = ({ fill, value }: Gauge, amount: number, limit: number) => {
      fill.style.transform = `scaleX(${amount / limit})`;
      write(value, String(amount));
    };
    set(this.gauges.lamp, balance(ledger, 'light', 'lamp'), law.lamp.capacity);
    set(this.gauges.heat, balance(ledger, 'heat', 'lens'), law.lens.heatLimit);
    set(this.gauges.water, balance(ledger, 'water', 'cistern'), law.cistern.capacity);
    this.gauges.heat.root.classList.toggle('alarm', lens.tooHot);

    const water = balance(ledger, 'water', 'cistern');
    const watered = balance(ledger, 'water', 'terraces') >= law.terraceWater;
    const timber = balance(ledger, 'timber', 'yard');
    const label = ({ button, note }: Action, title: string, detail: string, ready: boolean) => {
      write(button.firstElementChild as HTMLElement, title);
      write(note, detail);
      button.classList.toggle('idle', !ready);
    };
    const { beam, terraces, wash, scout, repair } = this.actions;
    label(
      beam,
      mode === 'narrow' ? 'Narrow beam' : 'Broad beam',
      mode === 'narrow' ? 'Far, runs hot' : 'Near, runs cool',
      true,
    );
    label(
      terraces,
      'Water terraces',
      watered ? 'Done this tide' : `Uses ${law.terraceWater} water`,
      !watered && water >= law.terraceWater,
    );
    label(
      wash,
      'Wash the lens',
      lens.salt === 0
        ? 'Glass is clean'
        : `Salt ${lens.salt} of ${law.lens.saltMax}, uses ${law.lens.clearSaltWater} water`,
      lens.salt > 0 && water >= law.lens.clearSaltWater,
    );
    const searching = state.scout.status === 'searching';
    label(
      scout,
      searching ? 'Light the wreck' : 'Send the scout',
      searching
        ? `${state.scout.light} of ${law.scoutLightBeats} beats lit`
        : state.scout.status === 'done'
          ? 'Back with timber'
          : `Needs ${law.scoutLightBeats} beats of light`,
      state.scout.status === 'home',
    );
    const asleep = DISTRICTS.find((name) => state.asleep[name]);
    repair.button.hidden = !asleep;
    if (asleep)
      label(repair, `Repair ${NAMES[asleep].toLowerCase()}`, `Uses 1 timber, you have ${timber}`, timber > 0);

    const store = balance(ledger, 'cargo', 'store');
    const need: Record<DistrictName, [boolean, string]> = {
      quay: [store >= 1, 'needs a crate'],
      lofts: [store >= (state.asleep.quay ? 1 : 2), 'needs a crate'],
      terraces: [watered, 'needs water'],
    };
    for (const name of DISTRICTS) {
      const [met, want] = need[name];
      const status = state.asleep[name] ? 'dark' : met ? 'met' : 'waiting';
      const detail = status === 'dark' ? 'dark' : met ? 'ready for the tide' : want;
      const node = this.districts[name];
      node.dataset.status = status;
      write(node, `${NAMES[name]}: ${detail}`);
    }
    this.updateTags(state);
  }

  /** Small labels that follow things in the world. */
  private updateTags(state: CoastState): void {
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
          ? `Aground ${freed}/${law.boat.refloatBeats}`
          : status === 'underway'
            ? name === 'skiff'
              ? 'Skiff'
              : 'Ferry'
            : null;
      show(name, text, this.stage.project(above));
    });
    const wreck = toWorld(law.wreck, 6);
    show(
      'wreck',
      state.scout.status === 'searching' ? `Wreck ${state.scout.light}/${law.scoutLightBeats}` : null,
      this.stage.project(wreck),
    );
    for (const name of DISTRICTS) {
      show(
        name,
        state.asleep[name] ? `${NAMES[name]} dark` : null,
        this.stage.project(DISTRICT_ANCHOR[name]),
      );
    }
  }
}
