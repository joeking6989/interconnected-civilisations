import {
  LEAF_MECHANICS,
  TIDE_FAMILY_HASH,
  tideFamily,
  type BudName,
  type Circle,
  type LeafMechanic,
  type Point,
  type TideName,
} from '@holobiont/rules';
import { inside } from './geometry';
import { balance, createLedger, fill, move, type Ledger } from './ledger';
import { fingerprint, stream } from './rng';
import type { Beginning } from './town';
import { forgetOldOutcomes, isId, settleIntents, type Outcome } from './turn';
import { tideName } from './weather';

const law = tideFamily.leaf;
export const BUDS = Object.keys(law.buds) as BudName[];

export type LeafAction =
  /** Leans the whole leaf for one beat. Everything loose on it rolls that way. */
  | { readonly kind: 'lean'; readonly x: number; readonly y: number }
  /** Curls the edges up for a while, so nothing can roll off them. */
  | { readonly kind: 'curl' };
export type LeafIntent = LeafAction & { readonly id: string };
export type LeafRefusal = 'not-enough-light' | 'already-curled' | 'not-taught-yet';

export interface Drop extends Point {
  readonly id: number;
  readonly grains: number;
  readonly vx: number;
  readonly vy: number;
}
export interface LeafReport {
  readonly lesson: string | null;
  readonly passed: boolean;
  readonly met: Readonly<Record<BudName, boolean>>;
}
export type LeafEvent =
  | { readonly kind: 'drop-lost'; readonly by: 'edge' | 'hole' }
  | { readonly kind: 'bud-open'; readonly bud: BudName }
  | { readonly kind: 'stem-drank' | 'rain-landed' | 'uncurled' }
  | { readonly kind: 'tide-turned'; readonly report: LeafReport };

export interface LeafState {
  readonly ruleHash: string;
  readonly seed: string;
  readonly waters: string;
  beat: number;
  tide: number;
  tideBeat: number;
  tideName: TideName;
  lesson: number | null;
  restBeats: number;
  nights: number;
  season: number;
  ledger: Ledger;
  lean: Point;
  drops: Drop[];
  nextDrop: number;
  /** Where the leaf has been eaten through tonight. */
  holes: readonly Circle[];
  /** Beats the edges will stay curled. */
  curled: number;
  /** Warmth or light and water reaching the leaf this beat, from wherever it came. */
  sunlit: number;
  rained: number;
  asleep: Record<BudName, boolean>;
  lastTide: LeafReport | null;
  outcomes: Record<string, Outcome<LeafRefusal>>;
}

/** What one beat of the leaf would show somebody far bigger, before it is averaged. */
export interface LeafStep {
  readonly state: LeafState;
  readonly outcomes: readonly Outcome<LeafRefusal>[];
  readonly events: readonly LeafEvent[];
  /** Grains of water that ran down the stem, and whether enough drops lay on the leaf to shine. */
  readonly dripped: number;
  readonly shining: boolean;
}

export const currentLeafLesson = ({ lesson }: Pick<LeafState, 'lesson'>) =>
  lesson === null ? null : (law.lessons[lesson] ?? null);
export const leafInPlay = (state: Pick<LeafState, 'lesson'>, mechanic: LeafMechanic): boolean =>
  currentLeafLesson(state)?.uses.includes(mechanic) ?? LEAF_MECHANICS.includes(mechanic);
export const isBudding = (state: Pick<LeafState, 'lesson'>, bud: BudName): boolean =>
  bud === 'near' || leafInPlay(state, 'buds');

/** Half the width of the leaf at one height. It is widest in the middle and closes at the stem and the tip. */
export function halfWidth(y: number): number {
  const { stem, tip, widest, narrowest } = law.blade;
  const long = tip - stem;
  const along = Math.max(0, Math.min(long, y - stem));
  return narrowest + Math.floor((4 * (widest - narrowest) * along * (long - along)) / long ** 2);
}

/** Holes for one night, drawn from the seed and kept clear of the buds and the stem. */
export function leafHoles(waters: string, tide: number): Circle[] {
  const draw = stream(waters, `holes/${tide}`);
  const { count, r, clear } = law.holes;
  const holes: Circle[] = [];
  const wanted = draw(...count);
  // A bounded number of tries, so a crowded night has fewer holes and never hangs.
  for (let tries = 0; tries < 40 && holes.length < wanted; tries++) {
    const y = draw(law.blade.stem + 200, law.blade.tip - 260);
    const across = halfWidth(y) - r;
    const hole = { x: draw(-across, across), y, r };
    const near = [...Object.values(law.buds), ...holes];
    if (near.every((one) => Math.hypot(one.x - hole.x, one.y - hole.y) > one.r + r + clear)) holes.push(hole);
  }
  return holes;
}

function addDrop(
  state: LeafState,
  grains: number,
  name: string,
  [low, high]: readonly [number, number],
): void {
  const draw = stream(state.seed, `${name}/${state.beat}`);
  const y = draw(low, high);
  const across = Math.floor(halfWidth(y) / 2);
  state.drops.push({ id: state.nextDrop++, grains, x: draw(-across, across), y, vx: 0, vy: 0 });
}

function prepare(state: LeafState): void {
  state.holes = leafInPlay(state, 'holes') ? leafHoles(state.waters, state.tide) : [];
  state.curled = 0;
}

export function createLeaf(
  seed: string,
  { lessons = false, waters = seed, season = 1 }: Partial<Beginning> = {},
): LeafState {
  const ledger = createLedger();
  move(ledger, 'light', '~sun', 'store', law.store.start);
  const state: LeafState = {
    ruleHash: TIDE_FAMILY_HASH,
    seed,
    waters,
    beat: 0,
    tide: 0,
    tideBeat: 0,
    tideName: tideName(waters, 0),
    lesson: lessons ? 0 : null,
    restBeats: 0,
    nights: 0,
    season,
    ledger,
    lean: { x: 0, y: 0 },
    drops: [],
    nextDrop: 1,
    holes: [],
    curled: 0,
    sunlit: 0,
    rained: 0,
    asleep: { near: false, west: false, east: false },
    lastTide: null,
    outcomes: {},
  };
  prepare(state);
  return state;
}

function accept(state: LeafState, action: LeafAction): LeafRefusal | null {
  if (action.kind === 'lean') {
    state.lean = { x: action.x, y: action.y };
    return null;
  }
  if (!leafInPlay(state, 'curl')) return 'not-taught-yet';
  if (state.curled > 0) return 'already-curled';
  if (balance(state.ledger, 'light', 'store') < law.curl.light) return 'not-enough-light';
  move(state.ledger, 'light', 'store', '~used', law.curl.light);
  state.curled = law.curl.beats;
  return null;
}

/** Dew settles by itself. Rain and light also come, from somewhere too big to see. */
function receive(state: LeafState, rain: number, light: number, events: LeafEvent[]): void {
  const { ledger } = state;
  const { every, grains, most, settles } = law.dew;
  if (state.tideBeat % every === 0 && state.drops.length < most) {
    move(ledger, 'water', '~dew', 'drops', grains);
    addDrop(state, grains, 'dew', settles);
  }
  for (let i = 0; i < rain; i++) {
    move(ledger, 'water', '~above', 'drops', 1);
    addDrop(state, 1, `rain-${i}`, settles);
    events.push({ kind: 'rain-landed' });
  }
  const sun = Number(state.tideBeat % law.store.sunEvery === 0);
  fill(ledger, 'light', '~sun', 'store', sun, law.store.capacity, '~air');
  fill(ledger, 'light', '~above', 'store', light, law.store.capacity, '~air');
  state.rained = rain;
  state.sunlit = sun + light;
}

/** Rolls one drop. Returns where it ended up if it is no longer loose on the leaf. */
function roll(state: LeafState, drop: Drop): Drop | 'edge' | 'hole' | 'stem' | BudName {
  const { push, slipTenths, fastest } = law.roll;
  const speed = (v: number, lean: number) => {
    const next = Math.trunc((v * slipTenths) / 10) + lean * push;
    return Math.max(-fastest, Math.min(fastest, next));
  };
  let [vx, vy] = [speed(drop.vx, state.lean.x), speed(drop.vy, state.lean.y)];
  let [x, y] = [drop.x + vx, drop.y + vy];
  const { stem, tip, stemMouth } = law.blade;
  if (y <= stem && Math.abs(x) <= stemMouth) return 'stem';
  if (y < stem || y > tip || Math.abs(x) > halfWidth(y)) {
    if (state.curled === 0) return 'edge';
    y = Math.max(stem, Math.min(tip, y));
    x = Math.max(-halfWidth(y), Math.min(halfWidth(y), x));
    [vx, vy] = [0, 0];
  }
  const moved = { ...drop, x, y, vx, vy };
  if (state.holes.some((hole) => inside(moved, hole))) return 'hole';
  const bud = BUDS.find(
    (name) =>
      isBudding(state, name) &&
      balance(state.ledger, 'water', name) < law.budWater &&
      inside(moved, law.buds[name]),
  );
  return bud ?? moved;
}

function rollAll(state: LeafState, events: LeafEvent[]): number {
  const { ledger } = state;
  const left: Drop[] = [];
  let dripped = 0;
  for (const drop of state.drops) {
    const end = roll(state, drop);
    if (typeof end === 'object') {
      left.push(end);
      continue;
    }
    if (end === 'edge' || end === 'hole') {
      move(ledger, 'water', 'drops', '~fallen', drop.grains);
      events.push({ kind: 'drop-lost', by: end });
    } else if (end === 'stem') {
      // The stem drinks, and pays the leaf back in light.
      move(ledger, 'water', 'drops', '~stem', drop.grains);
      fill(
        ledger,
        'light',
        '~sap',
        'store',
        drop.grains * law.store.perStemGrain,
        law.store.capacity,
        '~air',
      );
      dripped += drop.grains;
      events.push({ kind: 'stem-drank' });
    } else {
      fill(ledger, 'water', 'drops', end, drop.grains, law.budWater, '~fallen');
      if (balance(ledger, 'water', end) === law.budWater) events.push({ kind: 'bud-open', bud: end });
    }
  }
  state.drops = left;
  return dripped;
}

const opened = (state: LeafState, bud: BudName) => balance(state.ledger, 'water', bud) >= law.budWater;
const lessonDone = (state: LeafState) =>
  state.lesson !== null && BUDS.every((bud) => !isBudding(state, bud) || opened(state, bud));

function turnTide(state: LeafState, passed: boolean): LeafReport {
  const met = Object.fromEntries(BUDS.map((bud) => [bud, opened(state, bud)])) as LeafReport['met'];
  const report = { lesson: currentLeafLesson(state)?.name ?? null, passed, met };
  for (const bud of BUDS) move(state.ledger, 'water', bud, '~grown', balance(state.ledger, 'water', bud));
  state.lastTide = report;
  state.tide += 1;
  state.tideBeat = state.restBeats = 0;
  if (state.lesson === null) {
    state.nights += 1;
    for (const bud of BUDS) state.asleep[bud] = !met[bud];
  } else if (passed) state.lesson = state.lesson + 1 < law.lessons.length ? state.lesson + 1 : null;
  state.tideName = tideName(state.waters, state.tide);
  prepare(state);
  return report;
}

export function stepLeaf(
  previous: LeafState,
  intents: readonly LeafIntent[],
  { rain, light }: { readonly rain: number; readonly light: number } = { rain: 0, light: 0 },
): LeafStep {
  const state = structuredClone(previous);
  const events: LeafEvent[] = [];
  state.lean = { x: 0, y: 0 };
  const outcomes = settleIntents(state, intents, isLeafIntent, (intent) => accept(state, intent));
  receive(state, rain, light, events);
  const dripped = rollAll(state, events);
  const shining = state.drops.length >= law.shinesAt;
  if (state.curled > 0) {
    state.curled -= 1;
    if (state.curled === 0) events.push({ kind: 'uncurled' });
  }
  state.beat += 1;
  state.tideBeat += 1;
  state.restBeats = lessonDone(state) ? state.restBeats + 1 : 0;
  const passed = state.restBeats > tideFamily.lessons.lingerBeats;
  if (passed || state.tideBeat >= law.beatsPerNight) {
    events.push({ kind: 'tide-turned', report: turnTide(state, passed) });
    forgetOldOutcomes(state, law.beatsPerNight);
  }
  return { state, outcomes, events, dripped, shining };
}

const isLean = (n: number) => Number.isInteger(n) && Math.abs(n) <= law.roll.leanMost;
export function isLeafIntent(intent: LeafIntent): boolean {
  if (!isId(intent.id)) return false;
  return intent.kind === 'curl' || (intent.kind === 'lean' && isLean(intent.x) && isLean(intent.y));
}
export const leafFingerprint = (state: LeafState): string => fingerprint(state);
