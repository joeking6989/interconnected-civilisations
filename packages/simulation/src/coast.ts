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
import { distance, inside, towards } from './geometry';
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
import { naturalRain, stormStart, tideName, wind } from './weather';

const law = tideFamily.coast;
const river = tideFamily.bank;
const UNIT = tideFamily.grainsPerUnit;

export type DistrictName = 'quay' | 'lofts' | 'terraces';
export type BeamMode = 'narrow' | 'broad';

/** Order in which scarce crates are handed out. Shown to the player, never hidden. */
export const DISTRICTS: readonly DistrictName[] = ['quay', 'lofts', 'terraces'];

export type CoastAction =
  | { readonly kind: 'beam'; readonly aim: Point; readonly mode: BeamMode }
  | { readonly kind: 'water-terraces' }
  | { readonly kind: 'wash-lens' }
  | { readonly kind: 'send-scout' }
  /** Fells one willow on the river bank for its timber. Its roots stop holding the soil. */
  | { readonly kind: 'fell-willow' }
  /** Breaks up the old east pier for timber. There is only one. */
  | { readonly kind: 'salvage-pier' }
  | { readonly kind: 'mend-ferry' }
  /** Waters in reeds on one bare plot. They hold the soil from the next tide on. */
  | { readonly kind: 'plant-reeds' }
  | TownAction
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
  | 'no-willows'
  | 'pier-gone'
  | 'ferry-sound'
  | 'bank-held'
  | TownRefusal
  | 'not-taught-yet';

/** West waters the farm directly. East fills the barrel. */
export type Catchment = BedName;

export const BOATS: readonly BoatName[] = ['skiff', 'ferry'];

export type Plot = 'rooted' | 'bare' | 'growing';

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
  /** Seeds which channel silts up. Two linked worlds share it, so they are looking at the same water. */
  readonly waters: string;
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
  /** The river bank west of town. Bare plots lose soil when it storms. */
  bank: { plots: Plot[]; stormAt: number; storming: boolean; runningBrown: boolean };
  pier: boolean;
  /** The ferry is holed and will not sail until she is mended. */
  holed: boolean;
  /** Which keeping of this world it is, and what the one before handed on. */
  season: number;
  readonly legacy: Legacy | null;
  town: Town;
  /** What the town did last night. */
  lastTown: TownNight | null;
  /** The ferry has struck rock this tide. */
  struck: boolean;
  asleep: Record<DistrictName, boolean>;
  /** Rain falling this beat. The barrel and the farm sit under different clouds. */
  raining: Record<Catchment, number>;
  wind: number;
  lastTide: TideReport | null;
  /** Results already given, so a repeated intent returns its first answer and is never charged twice. */
  outcomes: Record<string, Outcome<Refusal>>;
}

/** Light that has entered a deep channel, or soil the river has carried off. For the exchange only: never shown to the keeper who sent it. */
export interface Outbound {
  readonly route: 'surface-light' | 'river-silt' | 'lamp-warmth';
  readonly place: BedName;
  readonly grains: number;
}

export type CoastEvent =
  | { readonly kind: 'sailed' | 'grounded' | 'refloated' | 'moored' | 'crate-lost'; readonly boat: BoatName }
  | { readonly kind: 'scout-found' | 'lens-overheated' | 'lens-relit' }
  | { readonly kind: 'storm-broke'; readonly bare: number }
  | { readonly kind: 'reeds-took' | 'ferry-holed' }
  | { readonly kind: 'tide-turned'; readonly report: TideReport };

export interface CoastStep {
  readonly state: CoastState;
  readonly outcomes: readonly Outcome<Refusal>[];
  readonly events: readonly CoastEvent[];
  readonly outbound: readonly Outbound[];
}

export function shoals(state: Pick<CoastState, 'tideName'>): readonly Circle[] {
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
    (!inPlay(state, 'salt') || lens.salt === 0) &&
    (!inPlay(state, 'bank') || !state.holed)
  );
}

/** Lessons use fixed water, so each one can be tested. Full nights draw theirs from the seed. */
function waterFor(state: Pick<CoastState, 'waters' | 'tide' | 'lesson'>): TideName {
  if (state.lesson === null) return tideName(state.waters, state.tide);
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
  state.bank.plots = state.bank.plots.map(() => 'rooted');
  state.pier = true;
  state.holed = false;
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
  } else if (state.lesson !== null && inPlay(state, 'bank')) {
    // Nothing in the yard and a hole in the ferry, so the wood has to come from somewhere.
    move(ledger, 'timber', 'yard', '~storm', balance(ledger, 'timber', 'yard'));
    state.holed = true;
  } else {
    topUp('timber', '~forest', 'yard', law.timberStart);
  }
}

export function createCoast(
  seed: string,
  { lessons = false, waters = seed, season = 1, legacy = null }: Partial<Beginning> = {},
): CoastState {
  const ledger = createLedger();
  move(ledger, 'light', '~sun', 'lamp', law.lamp.start);
  move(ledger, 'water', '~sky', 'cistern', law.cistern.start);
  move(ledger, 'timber', '~forest', 'yard', law.timberStart);
  move(ledger, 'soil', '~hills', 'bank', river.soilStartUnits * UNIT);
  for (const name of BOATS) move(ledger, 'cargo', '~mainland', name, law.boats[name].crates);
  const lesson = lessons ? 0 : null;
  const state: CoastState = {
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
    bank: {
      plots: new Array<Plot>(river.plots).fill('rooted'),
      stormAt: stormStart(seed, 0),
      storming: false,
      runningBrown: false,
    },
    pier: true,
    holed: false,
    struck: false,
    season,
    legacy,
    town: createTown(ledger, NAMES.coast, legacy),
    lastTown: null,
    asleep: { quay: false, lofts: false, terraces: false },
    raining: { west: 0, east: 0 },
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
    'fell-willow': 'bank',
    'salvage-pier': 'bank',
    'mend-ferry': 'bank',
    'plant-reeds': 'bank',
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
    case 'fell-willow': {
      const plot = state.bank.plots.lastIndexOf('rooted');
      if (plot < 0) return 'no-willows';
      state.bank.plots[plot] = 'bare';
      move(ledger, 'timber', '~willows', 'yard', law.timberFromWillow);
      return null;
    }
    case 'salvage-pier': {
      if (!state.pier) return 'pier-gone';
      state.pier = false;
      move(ledger, 'timber', '~pier', 'yard', law.timberFromPier);
      return null;
    }
    case 'mend-ferry': {
      if (!state.holed) return 'ferry-sound';
      if (balance(ledger, 'timber', 'yard') < law.timberToMendFerry) return 'no-timber';
      move(ledger, 'timber', 'yard', '~built', law.timberToMendFerry);
      state.holed = false;
      return null;
    }
    case 'assign':
    case 'start-tool':
    case 'agree':
      return state.lesson === null ? acceptTown(state.town, ledger, action, 'winch') : 'not-taught-yet';
    case 'plant-reeds': {
      const plot = state.bank.plots.indexOf('bare');
      if (plot < 0) return 'bank-held';
      if (balance(ledger, 'water', 'cistern') < law.reedWater) return 'not-enough-water';
      move(ledger, 'water', 'cistern', '~roots', law.reedWater);
      state.bank.plots[plot] = 'growing';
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
    outbound.push({ route: 'surface-light', place: bed, grains });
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

function cool(state: CoastState, events: CoastEvent[], outbound: Outbound[]): void {
  const heat = balance(state.ledger, 'heat', 'lens');
  const given = Math.min(heat, law.lens.coolPerBeat);
  // Hot glass warms the air over whichever side it was last pointed at.
  const rising = Math.min(given, tideFamily.routes['lamp-warmth'].grainsPerBeat);
  const side = state.lens.aim.x < 0 ? 'west' : 'east';
  move(state.ledger, 'heat', 'lens', `~rising-${side}`, rising);
  move(state.ledger, 'heat', 'lens', '~air', given - rising);
  if (rising > 0) outbound.push({ route: 'lamp-warmth', place: side, grains: rising });
  if (state.lens.tooHot && balance(state.ledger, 'heat', 'lens') <= law.lens.relightAt) {
    state.lens.tooHot = false;
    events.push({ kind: 'lens-relit' });
  }
}

/** A helmsman heads for light they can see, trusts it briefly once it goes, then drifts. */
function sail(state: CoastState, name: BoatName, events: CoastEvent[]): void {
  const { lens, ledger } = state;
  const boat = state.boats[name];
  if (name === 'ferry' && (!inPlay(state, 'ferry') || (state.holed && boat.status === 'waiting'))) return;
  const sailsAt =
    name === 'ferry' && state.lesson !== null ? tideFamily.lessons.ferrySailsAt : law.boats[name].sailsAt;
  if (boat.status === 'waiting' && state.tideBeat >= sailsAt) {
    boat.status = 'underway';
    events.push({ kind: 'sailed', boat: name });
  }
  if (boat.status === 'waiting' || boat.status === 'moored') return;
  const seesLight = lens.lit && distance(boat, lens.aim) <= law.lens[lens.mode].sight;

  if (boat.status === 'grounded') {
    if (!seesLight) return;
    boat.freed += 1;
    // The winch frees a boat sooner, and it runs off the lamp's own oil.
    const { winchBeats, winchLight } = tideFamily.town.tool;
    const oil = balance(state.ledger, 'light', 'lamp');
    if (boat.freed === winchBeats && oil >= winchLight && useTool(state.town)) {
      move(state.ledger, 'light', 'lamp', '~winch', winchLight);
      boat.freed = law.boat.refloatBeats;
    }
    if (boat.freed < law.boat.refloatBeats) return;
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
    if (name === 'ferry') state.struck = true;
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

  if (inside(boat, law.harbour) || (state.pier && inside(boat, law.pier))) {
    boat.status = 'moored';
    fill(ledger, 'cargo', name, 'store', balance(ledger, 'cargo', name), law.storeCapacity, '~traded');
    events.push({ kind: 'moored', boat: name });
  }
}

/**
 * One storm a tide, on the river bank. Its water splits the same way every time: some into the roots, some back to
 * the air, and one grain a beat down the river. Each bare plot has soil for the river to carry off.
 */
function storm(state: CoastState, events: CoastEvent[], outbound: Outbound[]): void {
  const { ledger, bank } = state;
  const into = state.tideBeat - bank.stormAt;
  bank.storming = inPlay(state, 'bank') && into >= 0 && into < river.stormBeats;
  bank.runningBrown = false;
  if (!bank.storming) return;
  const bare = bank.plots.filter((plot) => plot !== 'rooted').length;
  if (into === 0) events.push({ kind: 'storm-broke', bare });
  const perBeat = (units: number) => (units * UNIT) / river.stormBeats;
  move(ledger, 'water', '~sky', '~roots', perBeat(river.capturedUnits));
  move(ledger, 'water', '~sky', '~estuary', perBeat(river.estuaryUnits));
  move(ledger, 'water', '~sky', '~air', perBeat(river.airUnits));
  if (into % river.barrelEveryBeats === 0)
    fill(ledger, 'water', '~sky', 'cistern', 1, law.cistern.capacity, '~sea');

  const { grainsPerBeat } = tideFamily.routes['river-silt'];
  const loose = bare * river.soilUnitsPerBarePlot * UNIT;
  if (into * grainsPerBeat >= loose || balance(ledger, 'soil', 'bank') < grainsPerBeat) return;
  move(ledger, 'soil', 'bank', '~estuary', grainsPerBeat);
  bank.runningBrown = true;
  outbound.push({ route: 'river-silt', place: river.mouth, grains: grainsPerBeat });
}

/** Once enough rain has soaked into the bank, reeds come up on a bare plot by themselves. */
function takeRoot(state: CoastState, events: CoastEvent[]): void {
  const { ledger, bank } = state;
  const plot = bank.plots.indexOf('bare');
  if (plot < 0 || balance(ledger, 'water', 'bank') < law.reedWater) return;
  move(ledger, 'water', 'bank', '~roots', law.reedWater);
  bank.plots[plot] = 'growing';
  events.push({ kind: 'reeds-took' });
}

function collectWater(state: CoastState): void {
  const { ledger } = state;
  const pumped =
    state.tideBeat % law.cistern.handPumpEveryBeats === law.cistern.handPumpEveryBeats - 1 ? 1 : 0;
  const { capacity } = law.cistern;
  fill(ledger, 'water', '~sky', 'cistern', state.raining.east, capacity, '~sea');
  // Rain in the west waters the farm. What the farm cannot hold soaks into the river bank, and then runs to the sea.
  const farm = Math.min(state.raining.west, law.terraceWater - balance(ledger, 'water', 'terraces'));
  move(ledger, 'water', '~sky', 'terraces', farm);
  fill(ledger, 'water', '~sky', 'bank', state.raining.west - farm, law.reedWater, '~sea');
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

/** A night in the lighthouse town. Returns how many are too weary to help with the lamp tomorrow. */
function coastTown(state: CoastState, watered: boolean): number {
  const { bank, ledger, town, tideName: tide, seed, nights } = state;
  const bare = bank.plots.filter((plot) => plot !== 'rooted').length;
  state.lastTown = passNight(town, ledger, {
    seed,
    night: nights + 1,
    tide,
    garden: () => (watered ? tideFamily.town.garden.coast : 0),
    // Young fish shelter under a wooded bank. Soil in the water smothers them.
    habitat: Math.max(0, 2 - bare),
  });
  return town.hands.filter(({ weary }) => weary).length;
}

/** Closes one tide and opens the next. A lesson that was not finished comes round again. */
function turnTide(state: CoastState, passedLesson: boolean, events: CoastEvent[]): TideReport {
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
  const weary = state.lesson === null ? coastTown(state, met.terraces) : 0;
  const oil = law.lamp.rechargePerTide - weary * tideFamily.town.wearyLight;
  fill(ledger, 'light', '~sun', 'lamp', oil, law.lamp.capacity, '~sun');
  if (state.lesson !== null) {
    if (passedLesson)
      state.lesson = state.lesson + 1 < tideFamily.lessons.nights.length ? state.lesson + 1 : null;
    prepareLesson(state);
  } else {
    state.nights += 1;
    for (const district of DISTRICTS) if (!met[district]) asleep[district] = true;
    const { bank } = state;
    bank.plots = bank.plots.map((plot) => (plot === 'growing' ? 'rooted' : plot));
    const { soilStartUnits, soilPerTideUnits } = river;
    fill(ledger, 'soil', '~hills', 'bank', soilPerTideUnits * UNIT, soilStartUnits * UNIT, '~hills');
    // The ferry springs a leak after the first night, and again after any night she strikes a rock.
    state.holed ||= state.nights === 1 || state.struck;
    if (state.holed) events.push({ kind: 'ferry-holed' });
    state.lens.salt = Math.min(law.lens.saltMax, state.lens.salt + law.lens.saltPerTide);
    // Driftwood always washes in for a settlement with nothing left, so no loss is ever permanent.
    if (balance(ledger, 'timber', 'yard') === 0 && DISTRICTS.some((district) => asleep[district])) {
      move(ledger, 'timber', '~driftwood', 'yard', 1);
    }
  }
  state.struck = false;
  Object.assign(state.bank, {
    stormAt: stormStart(state.seed, state.tide),
    storming: false,
    runningBrown: false,
  });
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

/**
 * Advances the coast by one beat. Pure: the state passed in is left as it was. `received` is rain that something
 * outside sent. It is added to the natural rain here, and nothing in the state says which was which.
 */
export function stepCoast(
  previous: CoastState,
  intents: readonly Intent[],
  received: Readonly<Record<Catchment, number>> = { west: 0, east: 0 },
  /** Lamp light that came back off something wet. */
  glint = 0,
): CoastStep {
  const state = structuredClone(previous);
  const events: CoastEvent[] = [];
  const outbound: Outbound[] = [];
  let lit = false;

  const outcomes = settleIntents(state, intents, isWellFormed, (intent) => {
    const reason = accept(state, intent, lit);
    if (intent.kind === 'beam' && !reason) lit = true;
    return reason;
  });

  state.lens.lit = lit;
  if (lit) shine(state, events, outbound);
  else cool(state, events, outbound);
  state.lens.hold = advanceHold('surface-light', state.lens.hold, lit);

  fill(state.ledger, 'light', '~glint', 'lamp', glint, law.lamp.capacity, '~scattered');

  const natural = naturalRain(state.seed, state.tide)[state.tideBeat] ?? 0;
  state.raining = { west: received.west, east: natural + received.east };
  state.wind = wind(state.seed, state.tide, state.tideBeat);
  collectWater(state);
  storm(state, events, outbound);
  takeRoot(state, events);
  for (const name of BOATS) sail(state, name, events);

  state.beat += 1;
  state.tideBeat += 1;
  state.restBeats = lessonDone(state) ? state.restBeats + 1 : 0;
  const passedLesson = state.restBeats > tideFamily.lessons.lingerBeats;
  if (passedLesson || state.tideBeat >= tideFamily.beatsPerTide) {
    events.push({ kind: 'tide-turned', report: turnTide(state, passedLesson, events) });
    forgetOldOutcomes(state, tideFamily.beatsPerTide);
  }
  return { state, outcomes, events, outbound };
}

/** Intents arrive over a network, so their shape is checked here and not taken on trust. */
export function isWellFormed(intent: Intent): boolean {
  if (!isId(intent.id)) return false;
  switch (intent.kind) {
    case 'beam':
      return (intent.mode === 'narrow' || intent.mode === 'broad') && isPlace(intent.aim);
    case 'repair':
      return DISTRICTS.includes(intent.district);
    case 'water-terraces':
    case 'wash-lens':
    case 'send-scout':
    case 'fell-willow':
    case 'salvage-pier':
    case 'mend-ferry':
    case 'plant-reeds':
      return true;
    case 'assign':
    case 'start-tool':
    case 'agree':
      return isWellFormedTown(intent);
    default:
      return false;
  }
}

export function coastFingerprint(state: CoastState): string {
  return fingerprint(state);
}
