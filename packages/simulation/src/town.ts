import { tideFamily, type TideName } from '@holobiont/rules';
import { balance, fill, move, type Ledger } from './ledger';
import { stream } from './rng';

const law = tideFamily.town;
const TIDES = Object.keys(tideFamily.tides) as TideName[];

export const JOBS = ['line', 'net', 'garden', 'craft', 'explore', 'rest'] as const;
export type Job = (typeof JOBS)[number];
export const TOOLS = ['winch', 'screen'] as const;
/** The lighthouse makes the winch. The reef makes the intake screen. */
export type Tool = (typeof TOOLS)[number];
export const PLACES_TO_FIND = [
  'reading-room',
  'seed-store',
  'old-wreck',
  'cold-camp',
  'herb-ledge',
  'bell-rock',
] as const;
export type Place = (typeof PLACES_TO_FIND)[number];

/** Who lives in each town, first to last. Whoever joins later takes the next name. */
export const NAMES = {
  coast: ['Ada', 'Bram', 'Cleo', 'Dov', 'Esme', 'Finn'],
  reef: ['Anui', 'Brine', 'Coro', 'Dune', 'Ebba', 'Fathom'],
} as const;

/** Somebody who lives here. */
export interface Hand {
  readonly name: string;
  job: Job;
  /** Nights until they are well again. */
  hurt: number;
  /** They went without last night, so they cannot work tonight. */
  weary: boolean;
  /** Out past where anyone can see, until somebody looks for them or they find their own way home. */
  lost: number;
  /** The kinds of tide they have done each job under. Doing the same night again teaches nothing. */
  learned: Partial<Record<Job, TideName[]>>;
}

/** The one thing a season may hand on to the next. Everything else starts again. */
export type Legacy =
  | { readonly kind: 'tool'; readonly tool: Tool; readonly uses: number }
  | { readonly kind: 'craft'; readonly hand: string; readonly job: Job };

/** How a world begins. */
export interface Beginning {
  readonly lessons: boolean;
  /** Where its weather comes from, which a linked pair shares. */
  readonly waters: string;
  readonly season: number;
  readonly legacy: Legacy | null;
}

export interface Offer {
  readonly id: string;
  readonly gives: { readonly unit: 'food' | 'timber' | 'herbs'; readonly amount: number };
  readonly wants: { readonly unit: 'food' | 'timber'; readonly amount: number };
}

export interface Town {
  hands: Hand[];
  /** Names nobody has taken yet. */
  strangers: string[];
  tool: { kind: Tool; nightsDone: number; uses: number } | null;
  found: Place[];
  trips: number;
  /** What a passing boat will swap tomorrow. Set aside, goods belong to nobody else until it comes or doesn't. */
  offers: Offer[];
  agreed: Offer | null;
}

export type TownAction =
  | { readonly kind: 'assign'; readonly hand: string; readonly job: Job }
  /** Puts timber aside for the tool this town knows how to build. */
  | { readonly kind: 'start-tool' }
  | { readonly kind: 'agree'; readonly offer: string };

export type TownRefusal =
  'not-taught-yet' | 'cannot-work' | 'no-timber' | 'tool-there' | 'offer-gone' | 'not-enough-stock';

/** One thing that happened in town overnight, for the morning to tell. */
export type TownNews =
  | {
      readonly kind: 'hungry' | 'boat-came' | 'boat-missed' | 'tool-made' | 'waters-thin';
    }
  | {
      readonly kind: 'hurt' | 'healed' | 'lost' | 'came-home' | 'joined' | 'learned';
      readonly who: string;
    }
  | { readonly kind: 'found'; readonly place: Place };

export interface TownNight {
  readonly caught: number;
  readonly grown: number;
  readonly eaten: number;
  readonly news: readonly TownNews[];
}

/** Something the town lacks right now. It goes away when the lack does, however that came about. */
export type Need =
  | { readonly kind: 'food'; readonly short: number }
  | { readonly kind: 'healing' | 'search'; readonly who: string }
  | { readonly kind: 'quiet-water' };

const store = (ledger: Ledger, unit: 'food' | 'timber' | 'herbs') =>
  balance(ledger, unit, unit === 'timber' ? 'yard' : 'larder');
const shelf = (unit: 'food' | 'timber' | 'herbs') => (unit === 'timber' ? 'yard' : 'larder');

/** What a town could hand on tonight. */
export function legaciesOf(town: Town): Legacy[] {
  const { tool, hands } = town;
  const made = tool && toolReady(town) ? [{ kind: 'tool' as const, tool: tool.kind, uses: tool.uses }] : [];
  const crafts = hands.flatMap((hand) =>
    JOBS.filter((job) => isSkilled(hand, job)).map((job) => ({
      kind: 'craft' as const,
      hand: hand.name,
      job,
    })),
  );
  return [...made, ...crafts];
}

function inherit(town: Town, legacy: Legacy): void {
  if (legacy.kind === 'tool') {
    town.tool = { kind: legacy.tool, nightsDone: law.tool.nights, uses: legacy.uses };
    return;
  }
  // Whoever had the craft may have come later. Then the first of the new town has been taught it.
  const heir = town.hands.find(({ name }) => name === legacy.hand) ?? town.hands[0];
  if (heir) heir.learned[legacy.job] = TIDES.slice(0, law.skillTides);
}

export function createTown(ledger: Ledger, names: readonly string[], legacy: Legacy | null): Town {
  move(ledger, 'food', '~before', 'larder', law.larder.start);
  move(ledger, 'fish', '~sea', 'grounds', law.fish.start);
  const jobs: Job[] = ['line', 'line', 'garden', 'rest'];
  const town: Town = {
    hands: jobs.map((job, i) => newHand(names[i] as string, job)),
    strangers: names.slice(jobs.length),
    tool: null,
    found: [],
    trips: 0,
    offers: [],
    agreed: null,
  };
  if (legacy) inherit(town, legacy);
  return town;
}

const newHand = (name: string, job: Job): Hand => ({
  name,
  job,
  hurt: 0,
  weary: false,
  lost: 0,
  learned: {},
});
export const canWork = ({ hurt, weary, lost }: Hand): boolean => hurt === 0 && !weary && lost === 0;
/** Good at a job once they have done it under two different kinds of tide. */
export const isSkilled = ({ learned }: Hand, job: Job): boolean =>
  (learned[job]?.length ?? 0) >= law.skillTides;
export const toolReady = ({ tool }: Town): boolean => tool !== null && tool.nightsDone >= law.tool.nights;

export function needs(town: Town, ledger: Ledger): Need[] {
  const mouths = town.hands.filter(({ lost }) => lost === 0).length;
  const short = mouths - store(ledger, 'food');
  return [
    ...(short > 0 ? [{ kind: 'food' as const, short }] : []),
    ...town.hands.filter(({ hurt }) => hurt > 0).map(({ name: who }) => ({ kind: 'healing' as const, who })),
    ...town.hands.filter(({ lost }) => lost > 0).map(({ name: who }) => ({ kind: 'search' as const, who })),
    ...(balance(ledger, 'fish', 'grounds') < law.fish.thin ? [{ kind: 'quiet-water' as const }] : []),
  ];
}

export function acceptTown(town: Town, ledger: Ledger, action: TownAction, tool: Tool): TownRefusal | null {
  switch (action.kind) {
    case 'assign': {
      const hand = town.hands.find(({ name }) => name === action.hand);
      if (!hand || !canWork(hand)) return 'cannot-work';
      hand.job = action.job;
      return null;
    }
    case 'start-tool':
      if (town.tool) return 'tool-there';
      if (store(ledger, 'timber') < law.tool.timber) return 'no-timber';
      move(ledger, 'timber', 'yard', '~built', law.tool.timber);
      town.tool = { kind: tool, nightsDone: 0, uses: law.tool.uses };
      return null;
    case 'agree': {
      const offer = town.offers.find(({ id }) => id === action.offer);
      if (!offer || town.agreed) return 'offer-gone';
      const { unit, amount } = offer.wants;
      if (store(ledger, unit) < amount) return 'not-enough-stock';
      // Set aside now, so the same goods can never be promised twice.
      move(ledger, unit, shelf(unit), 'promised', amount);
      town.agreed = offer;
      town.offers = [];
      return null;
    }
  }
}

/** Wears the tool by one use. Returns false if there is no finished tool to use. */
export function useTool(town: Town): boolean {
  if (!town.tool || !toolReady(town)) return false;
  town.tool.uses -= 1;
  if (town.tool.uses === 0) town.tool = null;
  return true;
}

export interface TownWeather {
  readonly seed: string;
  readonly night: number;
  readonly tide: TideName;
  /** Meals one gardener gets tonight, and what it costs the soil to do it. */
  readonly garden: () => number;
  /** From 0 to 2: how good the water has been for young fish. */
  readonly habitat: number;
}

/** One night in town. Everyone works, then eats, then the water breeds, and anyone on the move arrives or does not. */
export function passNight(town: Town, ledger: Ledger, weather: TownWeather): TownNight {
  const { seed, night, tide } = weather;
  const news: TownNews[] = [];
  const working = town.hands.filter(canWork);
  const doing = (job: Job) => working.filter((hand) => hand.job === job);
  const skill = (hand: Hand) => Number(isSkilled(hand, hand.job));

  let caught = 0;
  for (const hand of [...doing('line'), ...doing('net')]) {
    const net = hand.job === 'net';
    const taken = Math.min(balance(ledger, 'fish', 'grounds'), net ? law.fish.net : law.fish.line);
    move(ledger, 'fish', 'grounds', '~eaten', taken);
    // Skill makes more of the same fish. It never takes more of them.
    const meals = taken > 0 ? taken + skill(hand) : 0;
    fill(ledger, 'food', '~sea', 'larder', meals, law.larder.capacity, '~spoiled');
    caught += meals;
    // A net also takes the young, and nobody eats those.
    if (net)
      move(
        ledger,
        'fish',
        'grounds',
        '~wasted',
        Math.min(balance(ledger, 'fish', 'grounds'), law.fish.netWaste),
      );
  }
  let grown = 0;
  for (const hand of doing('garden')) {
    const crop = weather.garden();
    // Skill cannot grow anything in a dry bed.
    const meals = crop > 0 ? crop + skill(hand) : 0;
    fill(ledger, 'food', '~sun', 'larder', meals, law.larder.capacity, '~spoiled');
    grown += meals;
  }

  const { tool } = town;
  if (tool && !toolReady(town) && doing('craft').length > 0) {
    tool.nightsDone = Math.min(
      law.tool.nights,
      tool.nightsDone + doing('craft').reduce((sum, hand) => sum + 1 + skill(hand), 0),
    );
    if (toolReady(town)) news.push({ kind: 'tool-made' });
  }

  for (const hand of working) learn(hand, tide, news);
  search(town, doing('explore'), news);
  for (const hand of doing('explore')) explore(town, ledger, hand, weather, news);
  mend(town, ledger, news);
  const eaten = supper(town, ledger, news);
  breed(ledger, weather.habitat, news);
  trade(town, ledger, `${seed}/boat/${night}`, night, news);
  return { caught, grown, eaten, news };
}

function learn(hand: Hand, tide: TideName, news: TownNews[]): void {
  if (hand.job === 'rest') return;
  const before = isSkilled(hand, hand.job);
  const seen = (hand.learned[hand.job] ??= []);
  if (!seen.includes(tide)) seen.push(tide);
  if (!before && isSkilled(hand, hand.job)) news.push({ kind: 'learned', who: hand.name });
}

/** Anyone out exploring also looks for whoever has not come back. */
function search(town: Town, out: readonly Hand[], news: TownNews[]): void {
  for (const hand of town.hands) {
    if (hand.lost === 0) continue;
    hand.lost = out.length > 0 ? 0 : hand.lost - 1;
    if (hand.lost === 0) news.push({ kind: 'came-home', who: hand.name });
  }
}

function explore(
  town: Town,
  ledger: Ledger,
  hand: Hand,
  { seed, tide }: TownWeather,
  news: TownNews[],
): void {
  const draw = stream(seed, `trip/${town.trips}`);
  town.trips += 1;
  const left = PLACES_TO_FIND.filter((place) => !town.found.includes(place));
  const place = left[draw(0, Math.max(0, left.length - 1))];
  // Brown water hides the way home.
  const danger = draw(1, 10) + Number(tide !== 'first') * 2 - 2 * Number(isSkilled(hand, 'explore'));
  if (danger > 11) {
    hand.lost = law.lostNights;
    news.push({ kind: 'lost', who: hand.name });
    return;
  }
  if (danger > 9) {
    hand.hurt = law.hurtNights;
    news.push({ kind: 'hurt', who: hand.name });
  }
  if (!place) {
    move(ledger, 'timber', '~driftwood', 'yard', 1);
    return;
  }
  town.found.push(place);
  news.push({ kind: 'found', place });
  if (place === 'old-wreck' || place === 'bell-rock') move(ledger, 'timber', '~driftwood', 'yard', 2);
  if (place === 'seed-store') fill(ledger, 'food', '~before', 'larder', 4, law.larder.capacity, '~spoiled');
  if (place === 'herb-ledge') move(ledger, 'herbs', '~hills', 'larder', 2);
  const name = place === 'cold-camp' && town.strangers.shift();
  if (name) {
    town.hands.push(newHand(name, 'rest'));
    news.push({ kind: 'joined', who: name });
  }
}

/** Rest mends anyone in time. Herbs mend one person at once, wherever the herbs came from. */
function mend(town: Town, ledger: Ledger, news: TownNews[]): void {
  for (const hand of town.hands) {
    if (hand.hurt === 0 || news.some((one) => one.kind === 'hurt' && one.who === hand.name)) continue;
    if (store(ledger, 'herbs') > 0) {
      move(ledger, 'herbs', 'larder', '~used', 1);
      hand.hurt = 0;
    } else hand.hurt -= 1;
    if (hand.hurt === 0) news.push({ kind: 'healed', who: hand.name });
  }
}

/** One meal each. The hurt eat first. Whoever goes without is too weary to work the next night. */
function supper(town: Town, ledger: Ledger, news: TownNews[]): number {
  let eaten = 0;
  const table = town.hands
    .filter(({ lost }) => lost === 0)
    .sort((a, b) => b.hurt - a.hurt || Number(b.weary) - Number(a.weary));
  for (const hand of table) {
    const fed = store(ledger, 'food') > 0;
    if (fed) {
      move(ledger, 'food', 'larder', '~eaten', 1);
      eaten++;
    }
    hand.weary = !fed;
  }
  if (eaten < table.length) news.push({ kind: 'hungry' });
  return eaten;
}

/** Fish come from fish, and more of them live where the water is clear. */
function breed(ledger: Ledger, habitat: number, news: TownNews[]): void {
  const stock = balance(ledger, 'fish', 'grounds');
  const born = Math.floor((stock * (1 + habitat)) / law.fish.parents);
  // A few always wander in, so no water stays empty once it is left alone.
  fill(ledger, 'fish', '~sea', 'grounds', Math.max(born, law.fish.strays), law.fish.capacity, '~sea');
  if (balance(ledger, 'fish', 'grounds') < law.fish.thin) news.push({ kind: 'waters-thin' });
}

/** A boat settles what was agreed, or never turns up and the goods go back on the shelf. Then the next one names its prices. */
function trade(town: Town, ledger: Ledger, seed: string, night: number, news: TownNews[]): void {
  const draw = stream(seed, 'call');
  const { agreed } = town;
  if (agreed) {
    const { gives, wants } = agreed;
    const came = draw(1, 6) > 1;
    move(ledger, wants.unit, 'promised', came ? '~traded' : shelf(wants.unit), wants.amount);
    if (came) {
      move(ledger, gives.unit, '~traded', shelf(gives.unit), gives.amount);
      // Her wake drives fish off the grounds, so trading with everybody costs the fishers something.
      move(ledger, 'fish', 'grounds', '~sea', Math.min(balance(ledger, 'fish', 'grounds'), law.boat.wake));
    }
    news.push({ kind: came ? 'boat-came' : 'boat-missed' });
    town.agreed = null;
  }
  town.offers = night % law.boat.everyNights === 0 ? quote(town, ledger, night) : [];
}

/** Prices follow need: what the town is short of costs more, and what it has plenty of buys less. */
function quote(town: Town, ledger: Ledger, night: number): Offer[] {
  const food = store(ledger, 'food');
  const hungry = food < town.hands.length * 2;
  const hurt = town.hands.some((hand) => hand.hurt > 0);
  const offer = (name: string, gives: Offer['gives'], wants: Offer['wants']): Offer => ({
    id: `${night}-${name}`,
    gives,
    wants,
  });
  return [
    hungry
      ? offer('meals', { unit: 'food', amount: 4 }, { unit: 'timber', amount: 1 })
      : offer('planks', { unit: 'timber', amount: 1 }, { unit: 'food', amount: 4 }),
    offer('herbs', { unit: 'herbs', amount: 1 }, { unit: 'food', amount: hurt ? 4 : 2 }),
  ];
}

export const isTownAction = (action: { readonly kind: string }): action is TownAction =>
  ['assign', 'start-tool', 'agree'].includes(action.kind);

/** Town orders arrive over a network too, so their shape is checked here. */
export function isWellFormedTown(action: TownAction): boolean {
  if (action.kind === 'assign') return JOBS.includes(action.job) && typeof action.hand === 'string';
  return action.kind === 'start-tool' || typeof action.offer === 'string';
}
