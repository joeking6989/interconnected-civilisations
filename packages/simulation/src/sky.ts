import {
  SKY_MECHANICS,
  TIDE_FAMILY_HASH,
  tideFamily,
  type BedName,
  type Circle,
  type GardenName,
  type Point,
  type SkyMechanic,
  type TideName,
} from '@holobiont/rules';
import { inside } from './geometry';
import { balance, createLedger, fill, move, type Ledger } from './ledger';
import { fingerprint, stream } from './rng';
import type { Beginning } from './town';
import { forgetOldOutcomes, isId, settleIntents, type Outcome } from './turn';
import { tideName } from './weather';

const law = tideFamily.sky;
export const GARDENS = Object.keys(law.gardens) as GardenName[];
const SIDES = ['west', 'east'] as const;

export type SkyAction =
  /** Burns for one beat. The only steering a raft has is up. */
  | { readonly kind: 'burn' }
  /** Lets go of some water. The raft jumps, and whatever is below gets wet. */
  | { readonly kind: 'drop-water' }
  /** Draws the cloud apart over one side for a while. The thunderhead goes with it. */
  | { readonly kind: 'part-clouds'; readonly side: BedName };
export type SkyIntent = SkyAction & { readonly id: string };
export type SkyRefusal = 'no-warmth' | 'tank-empty' | 'already-parted' | 'not-taught-yet';

export interface Raft extends Point {
  /** How fast it is going up. Below zero it is sinking. */
  readonly rise: number;
}

export interface SkyReport {
  readonly lesson: string | null;
  readonly passed: boolean;
  readonly met: Readonly<Record<GardenName, boolean>>;
}
export type SkyEvent =
  | { readonly kind: 'garden-watered'; readonly garden: GardenName }
  | { readonly kind: 'tank-full' | 'struck' | 'warmth-gone' | 'clouds-parted' | 'clouds-closed' }
  | { readonly kind: 'tide-turned'; readonly report: SkyReport };

export interface SkyOutbound {
  readonly route: 'cloud-rain' | 'moonlight';
  readonly place: BedName;
  readonly grains: number;
}

export interface SkyState {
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
  raft: Raft;
  /** The wind in each layer of air, lowest first, and where the thunder is. Both hold all night. */
  winds: readonly number[];
  thunder: Circle;
  burning: boolean;
  /** Grains of water still to fall after the tank was opened, and which side they fall on. */
  falling: { side: BedName; grains: number } | null;
  parted: { side: BedName; beats: number } | null;
  /** Grains of warm air rising on each side this beat. Nothing says what warmed it. */
  warm: Record<BedName, number>;
  /** The raft is inside the thunderhead. */
  struck: boolean;
  /** Some water has been let go tonight. */
  dropped: boolean;
  asleep: Record<GardenName, boolean>;
  lastTide: SkyReport | null;
  outcomes: Record<string, Outcome<SkyRefusal>>;
}
export interface SkyStep {
  readonly state: SkyState;
  readonly outcomes: readonly Outcome<SkyRefusal>[];
  readonly events: readonly SkyEvent[];
  readonly outbound: readonly SkyOutbound[];
}

export const currentSkyLesson = ({ lesson }: Pick<SkyState, 'lesson'>) =>
  lesson === null ? null : (law.lessons[lesson] ?? null);
export const skyInPlay = (state: Pick<SkyState, 'lesson'>, mechanic: SkyMechanic): boolean =>
  currentSkyLesson(state)?.uses.includes(mechanic) ?? SKY_MECHANICS.includes(mechanic);
export const isGrowing = (state: Pick<SkyState, 'lesson'>, garden: GardenName): boolean =>
  garden === 'west' || skyInPlay(state, garden === 'high' ? 'high' : 'east');

/** Tonight's winds, lowest layer first. */
export function windLayers(waters: string, tide: number): number[] {
  const draw = stream(waters, `layers/${tide}`);
  const first = draw(0, 1) === 0 ? 1 : -1;
  // Neighbouring layers always blow opposite ways, so there is a way to anywhere from everywhere.
  return Array.from({ length: law.layers }, (_, i) => (i % 2 === 0 ? first : -first) * draw(...law.wind));
}
export const layerAt = (y: number): number =>
  Math.min(law.layers - 1, Math.max(0, Math.floor((y * law.layers) / law.ceiling)));

/** Where the thunderhead stands tonight. */
export function thunderhead(waters: string, tide: number): Circle {
  const draw = stream(waters, `thunder/${tide}`);
  const { y, r, reach } = law.thunder;
  return { x: (draw(0, 1) === 0 ? -1 : 1) * draw(...reach), y, r };
}

/** Beats of a tide on which a side's air rises by itself. Depends on the seed and tide number only. */
export function naturalWarmth(waters: string, tide: number, side: BedName): ReadonlySet<number> {
  const draw = stream(waters, `warmth/${tide}/${side}`);
  const beats = new Set<number>();
  for (let i = draw(...law.warmAir.spells); i > 0; i--) {
    const start = draw(0, tideFamily.beatsPerTide - law.warmAir.beatsEach[1]);
    const length = draw(...law.warmAir.beatsEach);
    for (let beat = start; beat < start + length; beat++) beats.add(beat);
  }
  return beats;
}

/** The side whose rising air a raft is in, or null if it is between them or too high to feel it. */
export function columnAt({ x, y }: Point): BedName | null {
  const { from, to, top } = law.warmAir;
  // A raft resting in the low cloud is under the rising air, not in it.
  if (y <= law.tank.cloudTop || y > top || Math.abs(x) < from || Math.abs(x) > to) return null;
  return x < 0 ? 'west' : 'east';
}

const ALL_AWAKE = (): Record<GardenName, boolean> => ({ west: false, east: false, high: false });

/** A lesson begins with everything it needs and nothing else to worry about. */
function prepare(state: SkyState): void {
  if (!currentSkyLesson(state)) return;
  const { ledger } = state;
  const { tank, store } = law;
  move(ledger, 'water', '~cloud', 'tank', tank.capacity - balance(ledger, 'water', 'tank'));
  move(
    ledger,
    'heat',
    '~wood',
    'store',
    store.start - Math.min(store.start, balance(ledger, 'heat', 'store')),
  );
  state.raft = { ...law.raft.start, rise: 0 };
}

export function createSky(
  seed: string,
  { lessons = false, waters = seed, season = 1 }: Partial<Beginning> = {},
): SkyState {
  const ledger = createLedger();
  move(ledger, 'heat', '~wood', 'store', law.store.start);
  const state: SkyState = {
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
    raft: { ...law.raft.start, rise: 0 },
    winds: windLayers(waters, 0),
    thunder: thunderhead(waters, 0),
    burning: false,
    falling: null,
    parted: null,
    warm: { west: 0, east: 0 },
    struck: false,
    dropped: false,
    asleep: ALL_AWAKE(),
    lastTide: null,
    outcomes: {},
  };
  prepare(state);
  return state;
}

function accept(state: SkyState, action: SkyAction): SkyRefusal | null {
  const { ledger } = state;
  switch (action.kind) {
    case 'burn':
      if (skyInPlay(state, 'fuel')) {
        if (balance(ledger, 'heat', 'store') < 1) return 'no-warmth';
        move(ledger, 'heat', 'store', '~air', 1);
      }
      state.burning = true;
      return null;
    case 'drop-water':
      if (!skyInPlay(state, 'ballast')) return 'not-taught-yet';
      if (state.falling || balance(ledger, 'water', 'tank') < law.ballast) return 'tank-empty';
      move(ledger, 'water', 'tank', 'falling', law.ballast);
      state.dropped = true;
      state.falling = { side: state.raft.x < 0 ? 'west' : 'east', grains: law.ballast };
      state.raft = { ...state.raft, rise: law.raft.riseMost };
      return null;
    case 'part-clouds':
      if (!skyInPlay(state, 'clouds')) return 'not-taught-yet';
      if (state.parted) return 'already-parted';
      if (balance(ledger, 'heat', 'store') < law.part.heat) return 'no-warmth';
      move(ledger, 'heat', 'store', '~air', law.part.heat);
      state.parted = { side: action.side, beats: law.part.beats };
      return null;
  }
}

/** Warm air under the raft lifts it, and some of the warmth can be kept. */
function soar(state: SkyState, received: Readonly<Record<BedName, number>>): void {
  const { ledger } = state;
  for (const side of SIDES) {
    const natural = naturalWarmth(state.waters, state.tide, side).has(state.tideBeat) ? 1 : 0;
    move(ledger, 'heat', '~sun', `rising-${side}`, natural);
    move(ledger, 'heat', '~below', `rising-${side}`, received[side]);
    state.warm[side] = natural + received[side];
  }
  const column = columnAt(state.raft);
  for (const side of SIDES) {
    const grains = state.warm[side];
    if (side === column) {
      fill(ledger, 'heat', `rising-${side}`, 'store', grains, law.store.capacity, '~air');
    } else move(ledger, 'heat', `rising-${side}`, '~air', grains);
  }
  const { lift, sink, riseMost, sinkMost } = law.raft;
  const up = Number(state.burning) * lift + (column ? state.warm[column] * law.warmAir.lift : 0);
  const rise = Math.max(-sinkMost, Math.min(riseMost, state.raft.rise + up - sink));
  const y = Math.max(0, Math.min(law.ceiling, state.raft.y + rise));
  const wind = state.winds[layerAt(y)] ?? 0;
  const x = Math.max(-law.edge, Math.min(law.edge, state.raft.x + wind));
  state.raft = { x, y, rise: y === 0 || y === law.ceiling ? 0 : rise };
}

/** Water comes in from the low cloud, goes out to a garden, and is shaken loose by thunder. */
function carry(state: SkyState, events: SkyEvent[]): void {
  const { ledger, raft, thunder } = state;
  const { capacity, perBeat, cloudTop } = law.tank;
  const held = balance(ledger, 'water', 'tank');
  if (raft.y <= cloudTop && held < capacity) {
    move(ledger, 'water', '~cloud', 'tank', Math.min(perBeat, capacity - held));
    if (balance(ledger, 'water', 'tank') === capacity) events.push({ kind: 'tank-full' });
  }
  const clear = state.parted?.side === (thunder.x < 0 ? 'west' : 'east');
  const struck = skyInPlay(state, 'thunder') && !clear && inside(raft, thunder);
  if (struck) {
    if (!state.struck) events.push({ kind: 'struck' });
    move(ledger, 'water', 'tank', '~spilt', Math.min(law.thunder.spills, balance(ledger, 'water', 'tank')));
  }
  state.struck = struck;
  for (const garden of GARDENS) {
    if (!isGrowing(state, garden) || !inside(raft, law.gardens[garden])) continue;
    const thirst = law.gardenWater - balance(ledger, 'water', garden);
    const given = Math.min(perBeat, thirst, balance(ledger, 'water', 'tank'));
    move(ledger, 'water', 'tank', garden, given);
    if (given > 0 && given === thirst) events.push({ kind: 'garden-watered', garden });
  }
}

/** What leaves for the worlds below. Each grain was paid for up here first. */
function giveBelow(state: SkyState, events: SkyEvent[]): SkyOutbound[] {
  const outbound: SkyOutbound[] = [];
  const { falling, parted, ledger } = state;
  if (falling) {
    move(ledger, 'water', 'falling', '~below', 1);
    outbound.push({ route: 'cloud-rain', place: falling.side, grains: 1 });
    state.falling = falling.grains > 1 ? { ...falling, grains: falling.grains - 1 } : null;
  }
  if (parted) {
    if (parted.beats === law.part.beats) events.push({ kind: 'clouds-parted' });
    if (parted.beats % law.part.moonEvery === 0) {
      outbound.push({ route: 'moonlight', place: parted.side, grains: 1 });
    }
    state.parted = parted.beats > 1 ? { ...parted, beats: parted.beats - 1 } : null;
    if (!state.parted) events.push({ kind: 'clouds-closed' });
  }
  return outbound;
}

const watered = (state: SkyState, garden: GardenName) =>
  balance(state.ledger, 'water', garden) >= law.gardenWater;

/** What tonight asks for, apart from anything extra. */
export const isNeeded = (state: Pick<SkyState, 'lesson'>, garden: GardenName): boolean =>
  garden !== 'high' && isGrowing(state, garden);

const lessonDone = (state: SkyState): boolean =>
  state.lesson !== null &&
  GARDENS.every((garden) => !isNeeded(state, garden) || watered(state, garden)) &&
  (!skyInPlay(state, 'ballast') || skyInPlay(state, 'clouds') || state.dropped);

function turnTide(state: SkyState, passed: boolean): SkyReport {
  const { ledger } = state;
  const met = Object.fromEntries(
    GARDENS.map((garden) => [garden, watered(state, garden)]),
  ) as SkyReport['met'];
  const report = { lesson: currentSkyLesson(state)?.name ?? null, passed, met };
  for (const garden of GARDENS) move(ledger, 'water', garden, '~grown', balance(ledger, 'water', garden));
  state.lastTide = report;
  state.tide += 1;
  state.tideBeat = 0;
  state.restBeats = 0;
  state.struck = state.dropped = false;
  if (state.lesson !== null) {
    if (passed) state.lesson = state.lesson + 1 < law.lessons.length ? state.lesson + 1 : null;
    prepare(state);
  } else {
    state.nights += 1;
    for (const garden of GARDENS) state.asleep[garden] = garden === 'high' ? false : !met[garden];
    // A garden that grew last night gives wood for the burner. The high one gives the most.
    const grown = GARDENS.filter((garden) => met[garden]);
    const wood = law.store.perTide + grown.reduce((sum, garden) => sum + law.wood[garden], 0);
    fill(ledger, 'heat', '~wood', 'store', wood, law.store.capacity, '~wood');
  }
  state.tideName = tideName(state.waters, state.tide);
  state.winds = windLayers(state.waters, state.tide);
  state.thunder = thunderhead(state.waters, state.tide);
  return report;
}

export function stepSky(
  previous: SkyState,
  intents: readonly SkyIntent[],
  received: Readonly<Record<BedName, number>> = { west: 0, east: 0 },
): SkyStep {
  const state = structuredClone(previous);
  const events: SkyEvent[] = [];
  state.burning = false;
  const outcomes = settleIntents(state, intents, isSkyIntent, (intent) => {
    const reason = accept(state, intent);
    if (reason === 'no-warmth' && previous.burning) events.push({ kind: 'warmth-gone' });
    return reason;
  });
  soar(state, received);
  carry(state, events);
  const outbound = giveBelow(state, events);

  state.beat += 1;
  state.tideBeat += 1;
  state.restBeats = lessonDone(state) ? state.restBeats + 1 : 0;
  const passed = state.restBeats > tideFamily.lessons.lingerBeats;
  if (passed || state.tideBeat >= tideFamily.beatsPerTide) {
    events.push({ kind: 'tide-turned', report: turnTide(state, passed) });
    forgetOldOutcomes(state, tideFamily.beatsPerTide);
  }
  return { state, outcomes, events, outbound };
}

export function isSkyIntent(intent: SkyIntent): boolean {
  if (!isId(intent.id)) return false;
  if (intent.kind === 'part-clouds') return SIDES.includes(intent.side);
  return intent.kind === 'burn' || intent.kind === 'drop-water';
}

export const skyFingerprint = (state: SkyState): string => fingerprint(state);
