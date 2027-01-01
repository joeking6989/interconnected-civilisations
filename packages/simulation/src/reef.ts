import {
  TIDE_FAMILY_HASH,
  tideFamily,
  type BedName,
  type Circle,
  type HomeName,
  type Point,
  type ReefLessonName,
  type ReefMechanic,
  type TideName,
} from '@holobiont/rules';
import { distance, inside, towards } from './geometry';
import { balance, createLedger, fill, move, type Ledger } from './ledger';
import { fingerprint } from './rng';
import { advanceHold, RESTED, type Hold } from './transfer';
import { forgetOldOutcomes, isId, isPlace, settleIntents, type Outcome } from './turn';
import {
  acceptTown,
  createTown,
  isWellFormedTown,
  NAMES,
  passNight,
  useTool,
  type Beginning,
  type Legacy,
  type Town,
  type TownAction,
  type TownNight,
  type TownRefusal,
} from './town';
import { naturalLight, sway, tideName } from './weather';

const law = tideFamily.reef;
const UNIT = tideFamily.grainsPerUnit;

/** Air a home needs each tide, and air the workshop needs to fill a diver's tank. */
export const HOME_AIR = (law.townOxygenUnits * UNIT) / 2;
export const DIVE_AIR = law.diveOxygenUnits * UNIT;
export const TRAP_HOLDS = tideFamily.bank.trapUnits * UNIT;
export const RESERVE_AIR = law.reserveOxygenUnits * UNIT;

export const BEDS: readonly BedName[] = ['west', 'east'];
export const HOMES: readonly HomeName[] = ['nursery', 'hall', 'workshop'];
/** The homes people sleep in. The workshop only needs air for a dive. */
export const DWELLINGS = ['nursery', 'hall'] as const;
export type Dwelling = (typeof DWELLINGS)[number];

export type ReefAction =
  /** Opens the sluices along a line. The further the drag, the wider the gate and the stronger the current. */
  | { readonly kind: 'current'; readonly from: Point; readonly to: Point }
  | { readonly kind: 'open-reserve'; readonly home: Dwelling }
  | { readonly kind: 'send-diver' }
  /** Lowers the one silt trap over a bed. It catches what the river brings until it is full. */
  | { readonly kind: 'set-trap'; readonly bed: BedName }
  | { readonly kind: 'empty-trap' }
  | TownAction;

export type ReefIntent = ReefAction & { readonly id: string };

export type ReefRefusal =
  | 'pump-recovering'
  | 'pump-busy'
  | 'spring-cold'
  | 'reserve-empty'
  | 'home-full'
  | 'not-enough-air'
  | 'diver-already-out'
  | 'intake-clear'
  | 'trap-there'
  | 'trap-empty'
  | TownRefusal
  | 'not-taught-yet';

export interface Bubble extends Point {
  readonly id: number;
  /** Air inside. All of it together is the ledger's "afloat" account. */
  grains: number;
  /** Speed carried from the last push. */
  vx: number;
  vy: number;
  caught: boolean;
  /** Beats of current spent working it loose from coral. */
  freed: number;
}

export interface Current {
  readonly from: Point;
  readonly to: Point;
  readonly strength: 'gentle' | 'strong';
}

/** Where the pump's beats went. */
export type FlowUse = 'air' | 'silt' | 'chimney' | 'nothing';

export interface ReefReport {
  readonly tide: number;
  readonly lesson: ReefLessonName | null;
  readonly passed: boolean;
  readonly met: Record<Dwelling, boolean>;
  readonly flowUsed: Record<FlowUse, number>;
}

export interface ReefState {
  readonly ruleHash: string;
  readonly seed: string;
  /** Seeds which bed silts up. Two linked worlds share it, so they are looking at the same water. */
  readonly waters: string;
  beat: number;
  tide: number;
  tideBeat: number;
  tideName: TideName;
  lesson: number | null;
  restBeats: number;
  nights: number;
  ledger: Ledger;
  hold: Hold;
  current: Current | null;
  bubbles: Bubble[];
  nextBubble: number;
  diver: { status: 'home' | 'working' | 'done' | 'swept-away'; worked: number };
  /** How badly the spring's intake is clogged. Each step costs warmth every tide. */
  clog: number;
  asleep: Record<Dwelling, boolean>;
  /** Which keeping of this world it is, and what the one before handed on. */
  season: number;
  readonly legacy: Legacy | null;
  town: Town;
  /** What the town did last night. */
  lastTown: TownNight | null;
  /** The river is running brown over the reef. */
  murky: boolean;
  /** Where the silt trap hangs. */
  trap: BedName | null;
  /** Grains of light each bed has had this tide, and how many of those the silt soaked up. */
  lit: Record<BedName, { landed: number; blocked: number }>;
  /** Light landing on each bed this beat. */
  shining: Record<BedName, number>;
  sway: number;
  flowUsed: Record<FlowUse, number>;
  lastTide: ReefReport | null;
  outcomes: Record<string, Outcome<ReefRefusal>>;
}

/** Warm water sent up a chimney. For the exchange only: never shown to the keeper who sent it. */
export interface ReefOutbound {
  readonly route: 'reef-rain';
  readonly place: BedName;
  readonly grains: number;
}

export type ReefEvent =
  | { readonly kind: 'bubble-freed' | 'bubble-caught' | 'bubble-lost'; readonly bubble: number }
  | { readonly kind: 'air-delivered' | 'home-filled'; readonly home: HomeName }
  | {
      readonly kind:
        | 'dive-done'
        | 'dive-failed'
        | 'reserve-opened'
        | 'bed-cleared'
        | 'spring-cold'
        | 'trap-full'
        | 'vents-choked';
    }
  | { readonly kind: 'silt-arrived'; readonly bed: BedName }
  | { readonly kind: 'tide-turned'; readonly report: ReefReport };

export interface ReefStep {
  readonly state: ReefState;
  readonly outcomes: readonly Outcome<ReefRefusal>[];
  readonly events: readonly ReefEvent[];
  readonly outbound: readonly ReefOutbound[];
}

const DARK = (): ReefState['lit'] => ({
  west: { landed: 0, blocked: 0 },
  east: { landed: 0, blocked: 0 },
});
const NO_FLOW_USED: Record<FlowUse, number> = { air: 0, silt: 0, chimney: 0, nothing: 0 };

export function currentReefLesson(state: Pick<ReefState, 'lesson'>) {
  return state.lesson === null ? null : (law.lessons[state.lesson] ?? null);
}

export function reefInPlay(state: Pick<ReefState, 'lesson'>, mechanic: ReefMechanic): boolean {
  return currentReefLesson(state)?.uses.includes(mechanic) ?? true;
}

export function corals(state: Pick<ReefState, 'tideName'>): readonly Circle[] {
  return tideFamily.tides[state.tideName].corals;
}

export const capacityOf = (home: HomeName) => (home === 'workshop' ? DIVE_AIR : HOME_AIR);

/** The current a drag makes: its length sets the aperture, within what the sluices allow. */
export function shapeCurrent(from: Point, to: Point): Current {
  const length = Math.max(law.current.shortest, Math.min(law.current.longest, distance(from, to)));
  const strength = length >= law.current.strongFrom ? 'strong' : 'gentle';
  // A press with no drag still opens a gentle gate, straight up towards the light.
  const aim = distance(from, to) === 0 ? { x: from.x, y: from.y + 1 } : to;

  const gap = distance(from, aim);
  return {
    from: { x: from.x, y: from.y },
    to: {
      x: from.x + Math.trunc(((aim.x - from.x) * length) / gap),
      y: from.y + Math.trunc(((aim.y - from.y) * length) / gap),
    },
    strength,
  };
}

/** Whether a current passes over a place. */
export function flowsOver({ from, to }: Current, place: Point, reach: number): boolean {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const along = (place.x - from.x) * dx + (place.y - from.y) * dy;
  const squared = dx * dx + dy * dy;
  if (along <= 0) return distance(from, place) <= reach;
  if (along >= squared) return distance(to, place) <= reach;
  return Math.abs((place.x - from.x) * dy - (place.y - from.y) * dx) <= reach * distance(from, to);
}

function lessonDone(state: ReefState): boolean {
  if (state.lesson === null) return false;
  const full = (home: Dwelling) => balance(state.ledger, 'oxygen', home) >= HOME_AIR;
  if (reefInPlay(state, 'dive')) return state.diver.status === 'done';
  if (reefInPlay(state, 'trap') && balance(state.ledger, 'soil', 'trap') < TRAP_HOLDS) return false;
  return full('nursery') && (!reefInPlay(state, 'hall') || full('hall'));
}

/** Silt coming down on a bed. A trap over it catches what it can hold. */
function settleSilt(state: ReefState, bed: BedName, grains: number, events: ReefEvent[] = []): void {
  if (grains === 0) return;
  const { ledger } = state;
  const room = state.trap === bed ? TRAP_HOLDS - balance(ledger, 'soil', 'trap') : 0;
  const caught = Math.min(grains, room);
  move(ledger, 'soil', '~river', 'trap', caught);
  move(ledger, 'soil', '~river', `silt-${bed}`, grains - caught);
  if (caught > 0 && caught === room) events.push({ kind: 'trap-full' });
}

/** Silt washed in at the start of a tide. Last tide's silt has settled. */
function laySilt(state: ReefState): void {
  const { ledger } = state;
  const units = tideFamily.tides[state.tideName].reefSiltUnits;
  const lesson = currentReefLesson(state);
  for (const bed of BEDS) {
    move(ledger, 'soil', `silt-${bed}`, '~settled', balance(ledger, 'soil', `silt-${bed}`));
    const grains = lesson ? (lesson.name === 'silt' ? law.lessonSilt : 0) : units[bed] * UNIT;
    settleSilt(state, bed, grains);
  }
}

function waterFor(state: Pick<ReefState, 'waters' | 'tide' | 'lesson'>): TideName {
  if (state.lesson === null) return tideName(state.waters, state.tide);
  return state.lesson < 2 ? 'first' : state.lesson % 2 === 0 ? 'silted-west' : 'silted-east';
}

/** Lays out what a lesson, or the first full tide, needs. An earlier stumble never carries over. */
function prepare(state: ReefState): void {
  const { ledger } = state;
  const topUp = (unit: 'heat' | 'oxygen', from: string, to: string, level: number) =>
    move(ledger, unit, from, to, Math.max(0, level - balance(ledger, unit, to)));
  topUp('heat', '~earth', 'spring', law.spring.start);
  topUp('oxygen', '~sea', 'reserve', RESERVE_AIR);
  // A first bubble is always waiting, so there is something to do straight away.
  for (const bed of BEDS) {
    topUp('oxygen', '~sea', `kelp-${bed}`, law.bubble.grains);
    releaseBubble(state, bed);
  }
  for (const home of HOMES) move(ledger, 'oxygen', home, '~used', balance(ledger, 'oxygen', home));
  state.asleep = { nursery: false, hall: false };
  state.trap = null;
  move(ledger, 'soil', 'trap', '~garden', balance(ledger, 'soil', 'trap'));
  state.restBeats = 0;
  state.clog = 0;
  if (state.lesson !== null && reefInPlay(state, 'dive')) {
    // The homes are already fed, so the whole tide is about filling one tank and keeping the diver safe.
    for (const home of DWELLINGS) topUp('oxygen', '~sea', home, HOME_AIR);
    state.clog = law.spring.clogMax;
  }
}

export function createReef(
  seed: string,
  { lessons = false, waters = seed, season = 1, legacy = null }: Partial<Beginning> = {},
): ReefState {
  const lesson = lessons ? 0 : null;
  const ledger = createLedger();
  const state: ReefState = {
    ruleHash: TIDE_FAMILY_HASH,
    seed,
    waters,
    beat: 0,
    tide: 0,
    tideBeat: 0,
    tideName: waterFor({ waters, tide: 0, lesson }),
    lesson,
    restBeats: 0,
    nights: 0,
    ledger,
    hold: RESTED,
    current: null,
    bubbles: [],
    nextBubble: 1,
    diver: { status: 'home', worked: 0 },
    clog: 0,
    asleep: { nursery: false, hall: false },
    season,
    legacy,
    town: createTown(ledger, NAMES.reef, legacy),
    lastTown: null,
    murky: false,
    trap: null,
    lit: DARK(),
    shining: { west: 0, east: 0 },
    sway: 0,
    flowUsed: { ...NO_FLOW_USED },
    lastTide: null,
    outcomes: {},
  };
  prepare(state);
  laySilt(state);
  return state;
}

function accept(state: ReefState, action: ReefAction): ReefRefusal | null {
  const { ledger } = state;
  switch (action.kind) {
    case 'current': {
      if (state.current) return 'pump-busy';
      if (state.hold.recovering > 0) return 'pump-recovering';
      const current = shapeCurrent(action.from, action.to);
      const { heat } = law.current[current.strength];
      if (reefInPlay(state, 'warmth')) {
        if (balance(ledger, 'heat', 'spring') < heat) return 'spring-cold';
        move(ledger, 'heat', 'spring', '~water', heat);
      }
      state.current = current;
      return null;
    }
    case 'open-reserve': {
      if (!reefInPlay(state, 'reserve')) return 'not-taught-yet';
      if (balance(ledger, 'oxygen', action.home) >= HOME_AIR) return 'home-full';
      if (balance(ledger, 'oxygen', 'reserve') < RESERVE_AIR) return 'reserve-empty';
      return null;
    }
    case 'send-diver': {
      if (!reefInPlay(state, 'dive')) return 'not-taught-yet';
      if (state.diver.status === 'working') return 'diver-already-out';
      if (state.clog === 0) return 'intake-clear';
      if (balance(ledger, 'oxygen', 'workshop') < DIVE_AIR) return 'not-enough-air';
      move(ledger, 'oxygen', 'workshop', '~used', DIVE_AIR);
      state.diver = { status: 'working', worked: 0 };
      return null;
    }
    case 'assign':
    case 'start-tool':
    case 'agree':
      return state.lesson === null ? acceptTown(state.town, ledger, action, 'screen') : 'not-taught-yet';
    case 'set-trap': {
      if (!reefInPlay(state, 'trap')) return 'not-taught-yet';
      if (state.trap === action.bed) return 'trap-there';
      if (balance(ledger, 'heat', 'spring') < law.trapHeat) return 'spring-cold';
      move(ledger, 'heat', 'spring', '~water', law.trapHeat);
      state.trap = action.bed;
      return null;
    }
    case 'empty-trap': {
      if (!reefInPlay(state, 'trap')) return 'not-taught-yet';
      const held = balance(ledger, 'soil', 'trap');
      if (held === 0) return 'trap-empty';
      // Good soil, so it goes to the gardens, where it can be used once.
      move(ledger, 'soil', 'trap', 'compost', held);
      return null;
    }
  }
}

/** Puts air into a home. What does not fit goes to the reserve, then to the surface. */
function deliver(state: ReefState, from: string, home: HomeName, grains: number, events: ReefEvent[]): void {
  const { ledger } = state;
  const room = capacityOf(home) - balance(ledger, 'oxygen', home);
  const fits = Math.min(grains, Math.max(0, room));
  move(ledger, 'oxygen', from, home, fits);
  fill(ledger, 'oxygen', from, 'reserve', grains - fits, RESERVE_AIR, '~surface');
  events.push({ kind: 'air-delivered', home });
  if (fits > 0 && fits === room) {
    if (home !== 'workshop') state.asleep[home] = false;
    events.push({ kind: 'home-filled', home });
  }
}

/** The reserve saves a home at once, but blowing it open stirs silt over both beds. */
function openReserve(state: ReefState, home: Dwelling, events: ReefEvent[]): void {
  deliver(state, 'reserve', home, HOME_AIR - balance(state.ledger, 'oxygen', home), events);
  for (const bed of BEDS) move(state.ledger, 'soil', '~seabed', `silt-${bed}`, law.reserveStirsSilt);
  events.push({ kind: 'reserve-opened' });
}

/** Light reaches the beds. Silt soaks it up grain for grain, and what gets through becomes air. */
function grow(
  state: ReefState,
  received: Readonly<Record<BedName, number>>,
  silt: Readonly<Record<BedName, number>>,
  events: ReefEvent[],
): void {
  const { ledger } = state;
  for (const bed of BEDS) {
    const natural =
      state.lesson === null
        ? Number(naturalLight(state.seed, state.tide, bed).has(state.tideBeat))
        : Number(state.tideBeat % law.lessonLightEveryBeats === 0);
    const [from, until] = law.lessonRiverBeats;
    const taught = currentReefLesson(state)?.name === 'trap' && bed === tideFamily.bank.mouth;
    const river = silt[bed] + Number(taught && state.tideBeat >= from && state.tideBeat <= until);
    if (river > 0 && !state.murky) events.push({ kind: 'silt-arrived', bed });
    if (bed === tideFamily.bank.mouth) state.murky = river > 0;
    settleSilt(state, bed, river, events);

    const light = natural + received[bed];
    state.shining[bed] = light;
    move(ledger, 'light', '~sun', '~kelp', light);
    const blocked = Math.min(
      light,
      Math.floor(balance(ledger, 'soil', `silt-${bed}`) / law.lightBlockedPerSoil),
    );
    move(ledger, 'soil', `silt-${bed}`, '~settled', blocked * law.lightBlockedPerSoil);
    state.lit[bed].landed += light;
    state.lit[bed].blocked += blocked;
    move(ledger, 'oxygen', '~kelp', `kelp-${bed}`, (light - blocked) * law.oxygenPerLight);

    releaseBubble(state, bed);
  }
}

/** A bed lets go of a bubble once it has made enough air, and only when the last one has cleared it. */
function releaseBubble(state: ReefState, bed: BedName): void {
  const { ledger, bubbles } = state;
  const { grains, mostAfloat } = law.bubble;
  const { x, y } = law.beds[bed];
  const taught = bed === 'west' || state.lesson !== 0;
  if (!taught || bubbles.length >= mostAfloat || balance(ledger, 'oxygen', `kelp-${bed}`) < grains) return;
  if (bubbles.some((bubble) => inside(bubble, law.beds[bed]))) return;
  move(ledger, 'oxygen', `kelp-${bed}`, 'afloat', grains);
  bubbles.push({ id: state.nextBubble++, grains, x, y: y + 40, vx: 0, vy: 0, caught: false, freed: 0 });
}

/** What this beat's current does to silt, the diver and the water above the chimneys. */
function flow(state: ReefState, current: Current, events: ReefEvent[], outbound: ReefOutbound[]): void {
  const { ledger, diver } = state;
  const reach = law.current.halfWidth;
  let use: FlowUse = state.bubbles.some((bubble) => flowsOver(current, bubble, reach)) ? 'air' : 'nothing';

  for (const bed of BEDS) {
    const silt = balance(ledger, 'soil', `silt-${bed}`);
    if (silt === 0 || !flowsOver(current, law.beds[bed], law.beds[bed].r)) continue;
    const washed = Math.min(silt, law.current.flushGrains);
    move(ledger, 'soil', `silt-${bed}`, '~deep', washed);
    use = 'silt';
    if (washed === silt) events.push({ kind: 'bed-cleared' });
  }

  if (diver.status === 'working' && flowsOver(current, law.intake, law.intake.r)) {
    state.diver = { status: 'swept-away', worked: diver.worked };
    events.push({ kind: 'dive-failed' });
  }

  const chimney = BEDS.find((name) => inside(current.to, law.chimneys[name]));
  // A choked intake has no warm water to spare, so nothing reaches the vents until a diver has cleared it.
  if (chimney && state.clog >= law.spring.clogMax) {
    events.push({ kind: 'vents-choked' });
  } else if (chimney) {
    const { grainsPerBeat } = tideFamily.routes['reef-rain'];
    move(ledger, 'water', '~sea', `~chimney-${chimney}`, grainsPerBeat);
    outbound.push({ route: 'reef-rain', place: chimney, grains: grainsPerBeat });
    use = 'chimney';
  }
  state.flowUsed[use] += 1;
}

/** Bubbles ride the current, glide on for a moment, then rise. Coral catches them and homes take them in. */
function drift(state: ReefState, bubble: Bubble, events: ReefEvent[]): boolean {
  const { ledger, current } = state;
  const pushed = current && flowsOver(current, bubble, law.current.halfWidth) ? current : null;
  const speed = pushed ? law.current[pushed.strength].push : 0;
  const push = pushed && towards({ x: 0, y: 0 }, away(pushed), speed);

  if (bubble.caught) {
    if (!push || ++bubble.freed < law.bubble.freeBeats) return true;
    const coral = corals(state).find((one) => inside(bubble, one, law.bubble.hull * 2));
    if (coral)
      Object.assign(
        bubble,
        towards(
          coral,
          { x: coral.x + push.x * 100, y: coral.y + push.y * 100 },
          coral.r + law.bubble.hull * 2,
        ),
      );
    Object.assign(bubble, { caught: false, freed: 0, vx: push.x, vy: push.y });
    events.push({ kind: 'bubble-freed', bubble: bubble.id });
    return true;
  }

  const glide = (v: number) => Math.trunc((v * law.bubble.glideTenths) / 10);
  bubble.vx = push ? push.x : glide(bubble.vx);
  bubble.vy = push ? push.y : glide(bubble.vy);
  const next = { x: bubble.x + bubble.vx + state.sway, y: bubble.y + bubble.vy + law.bubble.risePerBeat };

  if (corals(state).some((coral) => inside(next, coral, law.bubble.hull))) {
    Object.assign(bubble, { caught: true, vx: 0, vy: 0 });
    events.push({ kind: 'bubble-caught', bubble: bubble.id });
    // Snagging costs time in the lessons, and a little air as well on a full tide.
    if (state.lesson === null) {
      const lost = Math.min(law.bubble.lostToCoral, bubble.grains);
      move(ledger, 'oxygen', 'afloat', '~surface', lost);
      bubble.grains -= lost;
    }
    return true;
  }
  Object.assign(bubble, next);

  const home = HOMES.find((name) => isOpen(state, name) && inside(bubble, law.homes[name]));
  if (home) {
    deliver(state, 'afloat', home, bubble.grains, events);
    return false;
  }
  if (bubble.y >= law.bubble.surfaceAt || Math.abs(bubble.x) >= law.bubble.sideAt || bubble.y < 0) {
    move(ledger, 'oxygen', 'afloat', '~surface', bubble.grains);
    events.push({ kind: 'bubble-lost', bubble: bubble.id });
    return false;
  }
  return true;
}

/** Homes that have not been introduced yet keep their hatches shut. */
export function isOpen(state: Pick<ReefState, 'lesson'>, home: HomeName): boolean {
  if (home === 'hall') return reefInPlay(state, 'hall');
  return home !== 'workshop' || reefInPlay(state, 'dive');
}

/** A current's direction, stretched far enough that whole-number rounding never bends it. */
const away = ({ from, to }: Current): Point => ({ x: (to.x - from.x) * 10, y: (to.y - from.y) * 10 });

function workIntake(state: ReefState, events: ReefEvent[]): void {
  if (state.diver.status !== 'working' || ++state.diver.worked < law.diveBeats) return;
  // Clearing the intake lets the warmth it was holding back through straight away.
  fill(
    state.ledger,
    'heat',
    '~earth',
    'spring',
    state.clog * law.spring.clogLoss,
    law.spring.capacity,
    '~earth',
  );
  state.clog = 0;
  state.diver.status = 'done';
  events.push({ kind: 'dive-done' });
}

/** A night in the reef town. Returns how many are too weary to help at the spring tomorrow. */
function reefTown(state: ReefState): number {
  const { ledger, town, seed, nights, tideName: tide, lit } = state;
  const { reefPlain, reefFed, reefSoil } = tideFamily.town.garden;
  const lush = BEDS.filter((bed) => lit[bed].landed - lit[bed].blocked >= law.townOxygenUnits * UNIT);
  state.lastTown = passNight(town, ledger, {
    seed,
    night: nights + 1,
    tide,
    garden: () => {
      if (balance(ledger, 'soil', 'compost') < reefSoil) return reefPlain;
      move(ledger, 'soil', 'compost', '~grown', reefSoil);
      return reefFed;
    },
    // Young fish hide in kelp that has had its light.
    habitat: lush.length,
  });
  return town.hands.filter((hand) => hand.weary).length;
}

function turnTide(state: ReefState, passedLesson: boolean): ReefReport {
  const { ledger } = state;
  const lesson = currentReefLesson(state);
  const met = { nursery: false, hall: false };
  for (const home of DWELLINGS) {
    met[home] = balance(ledger, 'oxygen', home) >= HOME_AIR;
    // A home that fell short uses up what it had while everyone shelters.
    move(ledger, 'oxygen', home, '~used', balance(ledger, 'oxygen', home));
  }
  const report: ReefReport = {
    tide: state.tide,
    lesson: lesson?.name ?? null,
    passed: lesson ? passedLesson : met.nursery && met.hall,
    met,
    flowUsed: state.flowUsed,
  };

  fill(ledger, 'oxygen', 'afloat', 'reserve', balance(ledger, 'oxygen', 'afloat'), RESERVE_AIR, '~surface');
  state.bubbles = [];
  state.lastTide = report;
  state.tide += 1;
  state.tideBeat = 0;
  const weary = state.lesson === null ? reefTown(state) : 0;
  state.flowUsed = { ...NO_FLOW_USED };
  state.lit = DARK();
  state.murky = false;
  state.diver = { status: 'home', worked: 0 };
  if (state.lesson !== null) {
    if (passedLesson) state.lesson = state.lesson + 1 < law.lessons.length ? state.lesson + 1 : null;
    prepare(state);
  } else {
    state.nights += 1;
    state.asleep = { nursery: !met.nursery, hall: !met.hall };
    const { rechargePerTide, clogLoss, clogMax, capacity } = law.spring;
    const warmth = rechargePerTide - state.clog * clogLoss - weary * tideFamily.town.wearyHeat;
    fill(ledger, 'heat', '~earth', 'spring', warmth, capacity, '~earth');
    // A screen over the intake keeps the mud out for a night, and the spring has to push harder through it.
    const { screenHeat } = tideFamily.town.tool;
    if (balance(ledger, 'heat', 'spring') >= screenHeat && useTool(state.town)) {
      move(ledger, 'heat', 'spring', '~water', screenHeat);
    } else state.clog = Math.min(clogMax, state.clog + 1);
  }
  state.tideName = waterFor(state);
  laySilt(state);
  return report;
}

/**
 * Advances the reef by one beat. Pure: the state passed in is left as it was. `received` is light and `silt` is
 * soil that something outside sent. They are added to the natural light and silt here, and nothing in the state says
 * which was which.
 */
export function stepReef(
  previous: ReefState,
  intents: readonly ReefIntent[],
  received: Readonly<Record<BedName, number>> = { west: 0, east: 0 },
  silt: Readonly<Record<BedName, number>> = { west: 0, east: 0 },
): ReefStep {
  const state = structuredClone(previous);
  const events: ReefEvent[] = [];
  const outbound: ReefOutbound[] = [];
  state.current = null;

  const outcomes = settleIntents(state, intents, isReefIntent, (intent) => {
    const reason = accept(state, intent);
    if (!reason && intent.kind === 'open-reserve') openReserve(state, intent.home, events);
    if (reason === 'spring-cold' && previous.current) events.push({ kind: 'spring-cold' });
    return reason;
  });

  if (state.current) flow(state, state.current, events, outbound);
  state.hold = advanceHold('reef-rain', state.hold, state.current !== null);
  state.sway = sway(state.seed, state.tide, state.tideBeat);
  grow(state, received, silt, events);
  state.bubbles = state.bubbles.filter((bubble) => drift(state, bubble, events));
  workIntake(state, events);
  if (state.tideBeat % law.reserveTrickleBeats === law.reserveTrickleBeats - 1) {
    fill(state.ledger, 'oxygen', '~sea', 'reserve', 1, RESERVE_AIR, '~sea');
  }

  state.beat += 1;
  state.tideBeat += 1;
  state.restBeats = lessonDone(state) ? state.restBeats + 1 : 0;
  const passedLesson = state.restBeats > tideFamily.lessons.lingerBeats;
  if (passedLesson || state.tideBeat >= tideFamily.beatsPerTide) {
    events.push({ kind: 'tide-turned', report: turnTide(state, passedLesson) });
    forgetOldOutcomes(state, tideFamily.beatsPerTide);
  }
  return { state, outcomes, events, outbound };
}

export function isReefIntent(intent: ReefIntent): boolean {
  if (!isId(intent.id)) return false;
  switch (intent.kind) {
    case 'current':
      return isPlace(intent.from) && isPlace(intent.to);
    case 'open-reserve':
      return DWELLINGS.includes(intent.home);
    case 'send-diver':
    case 'empty-trap':
      return true;
    case 'assign':
    case 'start-tool':
    case 'agree':
      return isWellFormedTown(intent);
    case 'set-trap':
      return BEDS.includes(intent.bed);
    default:
      return false;
  }
}

export function reefFingerprint(state: ReefState): string {
  return fingerprint(state);
}
