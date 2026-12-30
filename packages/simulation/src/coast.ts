import {
  TIDE_FAMILY_HASH,
  tideFamily,
  type BedName,
  type BoatName,
  type Circle,
  type LessonName,
  type Mechanic,
  type Point,
  type TideName,
} from '@holobiont/rules';
import { balance, createLedger, fill, move, type Ledger } from './ledger';
import { fingerprint, stream } from './rng';
import { advanceHold, arrivalBeat, RESTED, type Hold } from './transfer';
import { naturalRain, tideName, wind } from './weather';

const law = tideFamily.coast;

export type DistrictName = 'quay' | 'lofts' | 'terraces';
export type BeamMode = 'narrow' | 'broad';

/** Order in which scarce crates are handed out. Shown to the player, never hidden. */
export const DISTRICTS: readonly DistrictName[] = ['quay', 'lofts', 'terraces'];

export type CoastAction =
  | { readonly kind: 'beam'; readonly aim: Point; readonly mode: BeamMode }
  | { readonly kind: 'water-terraces' }
  | { readonly kind: 'wash-lens' }
  | { readonly kind: 'send-scout' }
  | { readonly kind: 'repair'; readonly district: DistrictName };

export type Intent = CoastAction & { readonly id: string };

export type Refusal =
  | 'lens-recovering'
  | 'lens-too-hot'
  | 'lamp-empty'
  | 'lamp-busy'
  | 'not-enough-water'
  | 'terraces-full'
  | 'lens-clean'
  | 'scout-already-out'
  | 'no-timber'
  | 'nothing-to-repair'
  | 'not-taught-yet'
  | 'malformed';

export interface Outcome {
  readonly id: string;
  readonly beat: number;
  readonly accepted: boolean;
  readonly reason?: Refusal;
}

export const BOATS: readonly BoatName[] = ['skiff', 'ferry'];

export interface Boat extends Point {
  status: 'waiting' | 'underway' | 'grounded' | 'moored';
  /** Where the helmsman last saw light, and for how many more beats they will trust it. */
  course: Point | null;
  memory: number;
  /** Lit beats spent working the hull free. */
  freed: number;
  /** Direction of the last movement, for drawing the boat. */
  heading: Point;
}

/** Where lamp light went, so the pull between boats, scout and open water can be read from data. */
export type LightUse = BoatName | 'wreck' | 'deep' | 'nothing';

export interface TideReport {
  readonly tide: number;
  /** The lesson this was, or null for a full night. */
  readonly lesson: LessonName | null;
  /** Everything the night asked for was done. */
  readonly passed: boolean;
  readonly met: Record<DistrictName, boolean>;
  readonly lightUsed: Record<LightUse, number>;
}

export interface CoastState {
  readonly ruleHash: string;
  readonly seed: string;
  beat: number;
  tide: number;
  tideBeat: number;
  tideName: TideName;
  /** Which lesson is being taught, or null once every mechanic is in play. */
  lesson: number | null;
  /** Beats since the lesson's last job was done. The night lingers a moment so the player can see it. */
  restBeats: number;
  /** Full nights finished since the lessons ended. */
  nights: number;
  lightUsed: Record<LightUse, number>;
  ledger: Ledger;
  lens: { aim: Point; mode: BeamMode; lit: boolean; hold: Hold; tooHot: boolean; salt: number };
  boats: Record<BoatName, Boat>;
  scout: { status: 'home' | 'searching' | 'done'; light: number };
  asleep: Record<DistrictName, boolean>;
  raining: number;
  wind: number;
  lastTide: TideReport | null;
  /** Results already given, so a repeated intent returns its first answer and is never charged twice. */
  outcomes: Record<string, Outcome>;
}

/** Light that has entered a deep channel. For the exchange only: never shown to the keeper who sent it. */
export interface Outbound {
  readonly route: 'surface-light';
  readonly bed: BedName;
  readonly grains: number;
  readonly due: number;
}

export type CoastEvent =
  | { readonly kind: 'sailed' | 'grounded' | 'refloated' | 'moored' | 'crate-lost'; readonly boat: BoatName }
  | { readonly kind: 'scout-found' | 'lens-overheated' | 'lens-relit' }
  | { readonly kind: 'tide-turned'; readonly report: TideReport };

export interface CoastStep {
  readonly state: CoastState;
  readonly outcomes: readonly Outcome[];
  readonly events: readonly CoastEvent[];
  readonly outbound: readonly Outbound[];
}

const distance = (a: Point, b: Point) => Math.round(Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2));
const inside = (point: Point, circle: Circle, margin = 0) => distance(point, circle) <= circle.r + margin;

/** The point `length` along the way from one place to another, in whole units. */
function towards(from: Point, to: Point, length: number): Point {
  const gap = distance(from, to);
  if (gap <= length) return { x: to.x, y: to.y };
  return {
    x: from.x + Math.trunc(((to.x - from.x) * length) / gap),
    y: from.y + Math.trunc(((to.y - from.y) * length) / gap),
  };
}

export function shoals(state: CoastState): readonly Circle[] {
  return tideFamily.tides[state.tideName].shoals;
}

/** How far the beam reaches now. Salt on the glass shortens a narrow beam. */
export function beamReach(mode: BeamMode, salt: number): number {
  const { lens } = law;
  return mode === 'narrow' ? lens.narrow.reach - salt * lens.saltReachLoss : lens.broad.reach;
}

/** Where the beam lands: the aim point, pulled in if it is out of reach. */
export function beamLanding(aim: Point, mode: BeamMode, salt: number): Point {
  return towards(law.lighthouse, aim, beamReach(mode, salt));
}

/** Puts a boat at its outer buoy, waiting for its hour. */
function atBuoy(seed: string, tide: number, name: BoatName): Boat {
  const draw = stream(seed, `${name}/${tide}`);
  const { x, y, jitter } = law.boats[name];
  return {
    status: 'waiting',
    x: x + draw(-jitter, jitter),
    y: y + draw(-jitter, 0),
    course: null,
    memory: 0,
    freed: 0,
    heading: { x: 0, y: -1 },
  };
}

const NO_LIGHT_USED: Record<LightUse, number> = { skiff: 0, ferry: 0, wreck: 0, deep: 0, nothing: 0 };

/** The lesson in progress, or null on a full night. */
export function currentLesson(state: Pick<CoastState, 'lesson'>) {
  return state.lesson === null ? null : (tideFamily.lessons.nights[state.lesson] ?? null);
}

/** Whether a mechanic is in play tonight. Anything not taught yet can neither help nor hurt. */
export function inPlay(state: Pick<CoastState, 'lesson'>, mechanic: Mechanic): boolean {
  return currentLesson(state)?.uses.includes(mechanic) ?? true;
}

/** Everything the current lesson asks for has been done. Full nights always run to the turn of the tide. */
function lessonDone(state: CoastState): boolean {
  const { boats, asleep, lens, ledger } = state;
  return (
    state.lesson !== null &&
    boats.skiff.status === 'moored' &&
    (!inPlay(state, 'farm') || balance(ledger, 'water', 'terraces') >= law.terraceWater) &&
    (!inPlay(state, 'ferry') || boats.ferry.status === 'moored') &&
    (!inPlay(state, 'scout') || !asleep.lofts) &&
    (!inPlay(state, 'salt') || lens.salt === 0)
  );
}

/** Lessons use fixed water, so each one can be tested. Full nights draw theirs from the seed. */
function waterFor(state: Pick<CoastState, 'seed' | 'tide' | 'lesson'>): TideName {
  if (state.lesson === null) return tideName(state.seed, state.tide);
  if (state.lesson < 2) return 'first';
  return state.lesson % 2 === 0 ? 'silted-west' : 'silted-east';
}

/** Lays out what a lesson needs, topped up so an earlier stumble never carries over. */
function prepareLesson(state: CoastState): void {
  const { ledger } = state;
  const topUp = (unit: 'light' | 'water' | 'timber', from: string, to: string, level: number) =>
    move(ledger, unit, from, to, Math.max(0, level - balance(ledger, unit, to)));
  topUp('light', '~sun', 'lamp', law.lamp.start);
  topUp('water', '~sky', 'cistern', law.cistern.start);
  move(ledger, 'heat', 'lens', '~air', balance(ledger, 'heat', 'lens'));
  move(ledger, 'cargo', 'store', '~traded', balance(ledger, 'cargo', 'store'));
  state.lens.tooHot = false;
  state.restBeats = 0;
  state.asleep = { quay: false, lofts: false, terraces: false };
  state.lens.salt = inPlay(state, 'salt')
    ? state.lesson === null
      ? law.lens.saltStart
      : law.lens.saltMax
    : 0;
  if (state.lesson !== null && inPlay(state, 'scout')) {
    // A storm has broken the lofts and taken the spare timber, so the scout is the only way to mend them.
    move(ledger, 'timber', 'yard', '~storm', balance(ledger, 'timber', 'yard'));
    state.asleep.lofts = true;
  } else {
    topUp('timber', '~forest', 'yard', law.timberStart);
  }
}

export function createCoast(seed: string, { lessons = false } = {}): CoastState {
  const ledger = createLedger();
  move(ledger, 'light', '~sun', 'lamp', law.lamp.start);
  move(ledger, 'water', '~sky', 'cistern', law.cistern.start);
  move(ledger, 'timber', '~forest', 'yard', law.timberStart);
  for (const name of BOATS) move(ledger, 'cargo', '~mainland', name, law.boats[name].crates);
  const lesson = lessons ? 0 : null;
  const state: CoastState = {
    ruleHash: TIDE_FAMILY_HASH,
    seed,
    beat: 0,
    tide: 0,
    tideBeat: 0,
    tideName: waterFor({ seed, tide: 0, lesson }),
    lesson,
    restBeats: 0,
    nights: 0,
    lightUsed: { ...NO_LIGHT_USED },
    ledger,
    lens: {
      aim: { x: 0, y: 600 },
      mode: 'narrow',
      lit: false,
      hold: RESTED,
      tooHot: false,
      salt: law.lens.saltStart,
    },
    boats: { skiff: atBuoy(seed, 0, 'skiff'), ferry: atBuoy(seed, 0, 'ferry') },
    scout: { status: 'home', light: 0 },
    asleep: { quay: false, lofts: false, terraces: false },
    raining: 0,
    wind: wind(seed, 0, 0),
    lastTide: null,
    outcomes: {},
  };
  if (lessons) prepareLesson(state);
  return state;
}

/** Spends what an action costs and applies it, or says why not. A refusal changes nothing. */
function accept(state: CoastState, action: CoastAction, lampUsed: boolean): Refusal | null {
  const { ledger, lens } = state;
  const taughtBy: Partial<Record<CoastAction['kind'], Mechanic>> = {
    'water-terraces': 'farm',
    'wash-lens': 'salt',
    'send-scout': 'scout',
    repair: 'scout',
  };
  const mechanic = taughtBy[action.kind];
  if (mechanic && !inPlay(state, mechanic)) return 'not-taught-yet';
  switch (action.kind) {
    case 'beam': {
      if (lampUsed) return 'lamp-busy';
      if (lens.tooHot) return 'lens-too-hot';
      if (lens.hold.recovering > 0) return 'lens-recovering';
      if (balance(ledger, 'light', 'lamp') < tideFamily.routes['surface-light'].grainsPerBeat)
        return 'lamp-empty';
      lens.mode = action.mode;
      lens.aim = beamLanding(action.aim, action.mode, lens.salt);
      return null;
    }
    case 'water-terraces': {
      if (balance(ledger, 'water', 'terraces') >= law.terraceWater) return 'terraces-full';
      if (balance(ledger, 'water', 'cistern') < law.terraceWater) return 'not-enough-water';
      move(ledger, 'water', 'cistern', 'terraces', law.terraceWater);
      return null;
    }
    case 'wash-lens': {
      if (lens.salt === 0) return 'lens-clean';
      if (balance(ledger, 'water', 'cistern') < law.lens.clearSaltWater) return 'not-enough-water';
      move(ledger, 'water', 'cistern', '~sea', law.lens.clearSaltWater);
      lens.salt = 0;
      return null;
    }
    case 'send-scout': {
      if (state.scout.status !== 'home') return 'scout-already-out';
      state.scout = { status: 'searching', light: 0 };
      return null;
    }
    case 'repair': {
      if (!state.asleep[action.district]) return 'nothing-to-repair';
      if (balance(ledger, 'timber', 'yard') < 1) return 'no-timber';
      move(ledger, 'timber', 'yard', '~built', 1);
      state.asleep[action.district] = false;
      return null;
    }
  }
}

/** One lit beat: a grain of lamp power leaves, the lens warms, and the light lands somewhere real. */
function shine(state: CoastState, events: CoastEvent[], outbound: Outbound[]): void {
  const { ledger, lens, scout } = state;
  const grains = tideFamily.routes['surface-light'].grainsPerBeat;
  const bed = (['west', 'east'] as const).find((name) => inside(lens.aim, law.beds[name]));

  const seenBy = BOATS.find((name) => {
    const boat = state.boats[name];
    const afloat = boat.status === 'underway' || boat.status === 'grounded';
    return afloat && distance(boat, lens.aim) <= law.lens[lens.mode].sight;
  });
  const searching = scout.status === 'searching' && inside(lens.aim, law.wreck);
  state.lightUsed[bed ? 'deep' : searching ? 'wreck' : (seenBy ?? 'nothing')] += grains;

  // Until lamp oil has been taught, the lamp burns for free.
  const source = inPlay(state, 'oil') ? 'lamp' : '~sun';
  move(ledger, 'light', source, bed ? `~deep-${bed}` : '~scattered', grains);
  if (bed) {
    outbound.push({ route: 'surface-light', bed, grains, due: arrivalBeat('surface-light', state.beat) });
  }

  if (searching) {
    scout.light += 1;
    if (scout.light >= law.scoutLightBeats) {
      scout.status = 'done';
      move(ledger, 'timber', '~wreck', 'yard', law.scoutTimber);
      events.push({ kind: 'scout-found' });
    }
  }

  if (!inPlay(state, 'heat')) return;
  move(ledger, 'heat', '~lamp-flame', 'lens', law.lens[lens.mode].heatPerBeat);
  if (balance(ledger, 'heat', 'lens') >= law.lens.heatLimit) {
    lens.tooHot = true;
    events.push({ kind: 'lens-overheated' });
  }
}

function cool(state: CoastState, events: CoastEvent[]): void {
  const heat = balance(state.ledger, 'heat', 'lens');
  move(state.ledger, 'heat', 'lens', '~air', Math.min(heat, law.lens.coolPerBeat));
  if (state.lens.tooHot && balance(state.ledger, 'heat', 'lens') <= law.lens.relightAt) {
    state.lens.tooHot = false;
    events.push({ kind: 'lens-relit' });
  }
}

/** A helmsman heads for light they can see, trusts it briefly once it goes, then drifts. */
function sail(state: CoastState, name: BoatName, events: CoastEvent[]): void {
  const { lens, ledger } = state;
  const boat = state.boats[name];
  if (name === 'ferry' && !inPlay(state, 'ferry')) return;
  const sailsAt =
    name === 'ferry' && state.lesson !== null ? tideFamily.lessons.ferrySailsAt : law.boats[name].sailsAt;
  if (boat.status === 'waiting' && state.tideBeat >= sailsAt) {
    boat.status = 'underway';
    events.push({ kind: 'sailed', boat: name });
  }
  if (boat.status === 'waiting' || boat.status === 'moored') return;
  const seesLight = lens.lit && distance(boat, lens.aim) <= law.lens[lens.mode].sight;

  if (boat.status === 'grounded') {
    if (!seesLight || ++boat.freed < law.boat.refloatBeats) return;
    const rock = shoals(state).find((shoal) => inside(boat, shoal, law.boat.refloatClearance));
    if (rock) {
      const away = { x: rock.x + (boat.x - rock.x) * 100, y: rock.y + (boat.y - rock.y) * 100 };
      Object.assign(boat, towards(rock, away, rock.r + law.boat.refloatClearance));
    }
    Object.assign(boat, { status: 'underway', freed: 0, course: null, memory: 0 });
    events.push({ kind: 'refloated', boat: name });
    return;
  }

  if (seesLight) {
    boat.course = { ...lens.aim };
    boat.memory = law.boat.memoryBeats;
  } else if (boat.memory > 0) {
    boat.memory -= 1;
  } else {
    boat.course = null;
  }

  const next = boat.course
    ? towards(boat, boat.course, law.boat.speed)
    : { x: boat.x + state.wind, y: boat.y - law.boat.driftShoreward };
  if (shoals(state).some((shoal) => inside(next, shoal, law.boat.hull))) {
    Object.assign(boat, { status: 'grounded', course: null, memory: 0 });
    events.push({ kind: 'grounded', boat: name });
    // Striking a rock costs time in the lessons, and a crate as well on a full night.
    if (state.lesson === null && balance(ledger, 'cargo', name) > 0) {
      move(ledger, 'cargo', name, '~overboard', 1);
      events.push({ kind: 'crate-lost', boat: name });
    }
    return;
  }
  if (next.x !== boat.x || next.y !== boat.y) {
    boat.heading = { x: next.x - boat.x, y: next.y - boat.y };
  }
  Object.assign(boat, next);

  if (inside(boat, law.harbour)) {
    boat.status = 'moored';
    fill(ledger, 'cargo', name, 'store', balance(ledger, 'cargo', name), law.storeCapacity, '~traded');
    events.push({ kind: 'moored', boat: name });
  }
}

function collectWater(state: CoastState): void {
  const { ledger } = state;
  const pumped =
    state.tideBeat % law.cistern.handPumpEveryBeats === law.cistern.handPumpEveryBeats - 1 ? 1 : 0;
  const { capacity } = law.cistern;
  fill(ledger, 'water', '~sky', 'cistern', state.raining, capacity, '~sea');
  fill(ledger, 'water', '~sea', 'cistern', pumped, capacity, '~sea');
}

/** Uses up what the districts needed and says which had enough. A sleeping district uses nothing. */
function settle(state: CoastState): Record<DistrictName, boolean> {
  const met: Record<DistrictName, boolean> = { quay: false, lofts: false, terraces: false };
  for (const district of DISTRICTS) {
    if (state.asleep[district]) continue;
    const [unit, account, need] =
      district === 'terraces'
        ? (['water', 'terraces', law.terraceWater] as const)
        : (['cargo', 'store', 1] as const);
    met[district] = balance(state.ledger, unit, account) >= need;
    if (met[district]) move(state.ledger, unit, account, '~used', need);
  }
  return met;
}

/** Closes one tide and opens the next. A lesson that was not finished comes round again. */
function turnTide(state: CoastState, passedLesson: boolean): TideReport {
  const { ledger, asleep } = state;
  const lesson = currentLesson(state);
  const met = settle(state);
  const report: TideReport = {
    tide: state.tide,
    lesson: lesson?.name ?? null,
    passed: lesson ? passedLesson : DISTRICTS.every((district) => met[district]),
    met,
    lightUsed: state.lightUsed,
  };

  state.lastTide = report;
  state.tide += 1;
  state.tideBeat = 0;
  state.lightUsed = { ...NO_LIGHT_USED };
  state.scout = { status: 'home', light: 0 };
  fill(ledger, 'light', '~sun', 'lamp', law.lamp.rechargePerTide, law.lamp.capacity, '~sun');
  if (state.lesson !== null) {
    if (passedLesson)
      state.lesson = state.lesson + 1 < tideFamily.lessons.nights.length ? state.lesson + 1 : null;
    prepareLesson(state);
  } else {
    state.nights += 1;
    for (const district of DISTRICTS) if (!met[district]) asleep[district] = true;
    state.lens.salt = Math.min(law.lens.saltMax, state.lens.salt + law.lens.saltPerTide);
    // Driftwood always washes in for a settlement with nothing left, so no loss is ever permanent.
    if (balance(ledger, 'timber', 'yard') === 0 && DISTRICTS.some((district) => asleep[district])) {
      move(ledger, 'timber', '~driftwood', 'yard', 1);
    }
  }
  state.tideName = waterFor(state);
  // A boat still at sea shelters at the outer buoy with whatever crates it has left.
  for (const name of BOATS) {
    if (state.boats[name].status === 'moored') {
      move(ledger, 'cargo', '~mainland', name, law.boats[name].crates);
    }
    state.boats[name] = atBuoy(state.seed, state.tide, name);
  }
  return report;
}

/** Advances the coast by one beat. Pure: the state passed in is left as it was. */
export function stepCoast(previous: CoastState, intents: readonly Intent[]): CoastStep {
  const state = structuredClone(previous);
  const outcomes: Outcome[] = [];
  const events: CoastEvent[] = [];
  const outbound: Outbound[] = [];
  let lit = false;

  for (const intent of intents) {
    const earlier = Object.hasOwn(state.outcomes, intent.id) ? state.outcomes[intent.id] : undefined;
    if (earlier) {
      outcomes.push(earlier);
      continue;
    }
    const reason = isWellFormed(intent) ? accept(state, intent, lit) : 'malformed';
    const outcome: Outcome = {
      id: intent.id,
      beat: state.beat,
      accepted: !reason,
      ...(reason && { reason }),
    };
    if (intent.kind === 'beam' && !reason) lit = true;
    state.outcomes[intent.id] = outcome;
    outcomes.push(outcome);
  }

  state.lens.lit = lit;
  if (lit) shine(state, events, outbound);
  else cool(state, events);
  state.lens.hold = advanceHold('surface-light', state.lens.hold, lit);

  state.raining = naturalRain(state.seed, state.tide)[state.tideBeat] ?? 0;
  state.wind = wind(state.seed, state.tide, state.tideBeat);
  collectWater(state);
  for (const name of BOATS) sail(state, name, events);

  state.beat += 1;
  state.tideBeat += 1;
  state.restBeats = lessonDone(state) ? state.restBeats + 1 : 0;
  const passedLesson = state.restBeats > tideFamily.lessons.lingerBeats;
  if (passedLesson || state.tideBeat >= tideFamily.beatsPerTide) {
    events.push({ kind: 'tide-turned', report: turnTide(state, passedLesson) });
    // Anything older than the tide that just ended can no longer be retried.
    const oldest = state.beat - tideFamily.beatsPerTide;
    state.outcomes = Object.fromEntries(
      Object.entries(state.outcomes).filter(([, outcome]) => outcome.beat >= oldest),
    );
  }
  return { state, outcomes, events, outbound };
}

/** Intents will arrive over a network, so their shape is checked here and not taken on trust. */
export function isWellFormed(intent: Intent): boolean {
  if (typeof intent.id !== 'string' || intent.id.length === 0 || intent.id.length > 64) return false;
  switch (intent.kind) {
    case 'beam': {
      const { aim, mode } = intent;
      const isCoordinate = (n: unknown) => Number.isInteger(n) && Math.abs(n as number) <= 2000;
      return (mode === 'narrow' || mode === 'broad') && isCoordinate(aim?.x) && isCoordinate(aim?.y);
    }
    case 'repair':
      return DISTRICTS.includes(intent.district);
    case 'water-terraces':
    case 'wash-lens':
    case 'send-scout':
      return true;
    default:
      return false;
  }
}

export function coastFingerprint(state: CoastState): string {
  return fingerprint(state);
}
