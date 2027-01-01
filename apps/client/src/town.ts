import { tideFamily } from '@holobiont/rules';
import {
  balance,
  canWork,
  isSkilled,
  JOBS,
  needs,
  toolReady,
  type Hand,
  type Job,
  type Ledger,
  type Need,
  type Offer,
  type Place,
  type Side,
  type Town,
  type TownAction,
  type TownNews,
  type TownNight,
  type TownRefusal,
} from '@holobiont/simulation';
import { push, text } from './page';
import type { Action } from './readout';

const law = tideFamily.town;

const JOB: Record<Job, string> = {
  line: `Line: ${law.fish.line} fish`,
  net: `Net: ${law.fish.net} fish, kills ${law.fish.netWaste}`,
  garden: 'Garden',
  craft: 'Bench',
  explore: 'Explore',
  rest: 'Rest',
};
export const CRAFT: Record<Job, string> = {
  line: 'fisher',
  net: 'netter',
  garden: 'gardener',
  craft: 'maker',
  explore: 'explorer',
  rest: 'sleeper',
};
/** What each place turned out to be, in the words of whoever found it. */
/** The worlds with a town in them. */
export type TownSide = Exclude<Side, 'sky' | 'leaf'>;

const FOUND: Record<TownSide, Record<Place, readonly [name: string, tale: string]>> = {
  coast: {
    'reading-room': [
      'The reading room',
      'Shelves of tide tables, all wrong in the same few places. Somebody has circled the errors.',
    ],
    'seed-store': ['The seed store', 'Four good meals, sealed in wax. Nobody knows the handwriting.'],
    'old-wreck': ['The old wreck', 'Two sound planks, and a bell with no name on it.'],
    'cold-camp': [
      'The cold camp',
      'A dead fire, and somebody still sitting beside it. They came home with us.',
    ],
    'herb-ledge': [
      'The herb ledge',
      'Enough to mend two people. Someone had cut the stalks before, and carefully.',
    ],
    'bell-rock': ['The bell rock', 'It rings when nothing is near it. We took two planks and did not stay.'],
  },
  reef: {
    'reading-room': [
      'The slate room',
      'Hundreds of slates, scratched with brightness, night by night. The last one stops halfway down.',
    ],
    'seed-store': ['The sealed jars', 'Four good meals under a crust of shell. The lids open the wrong way.'],
    'old-wreck': ['The hull', 'It fell from somewhere. Two sound beams, and a lamp that has never been lit.'],
    'cold-camp': [
      'The dark bell',
      'One pocket of old air, and somebody breathing it slowly. They came home with us.',
    ],
    'herb-ledge': ['The red shelf', 'Weed that mends people, enough for two. It grows in rows.'],
    'bell-rock': ['The humming stone', 'You feel it in your teeth. We took two beams and did not stay.'],
  },
};
export const TOOL: Record<TownSide, { readonly name: string; readonly use: string }> = {
  coast: {
    name: 'winch',
    use: `Frees a grounded boat in half the time. Each pull burns ${law.tool.winchLight} oil.`,
  },
  reef: {
    name: 'intake screen',
    use: `Keeps the intake clear overnight. Each night costs ${law.tool.screenHeat} warmth.`,
  },
};
const GOODS: Record<Offer['gives']['unit'], readonly [one: string, many: string]> = {
  food: ['meal', 'meals'],
  timber: ['timber', 'timber'],
  herbs: ['bunch of herbs', 'bunches of herbs'],
};
const goods = ({ unit, amount }: Offer['gives']) => `${amount} ${GOODS[unit][Number(amount !== 1)]}`;

export const TOWN_REFUSED: Record<Exclude<TownRefusal, 'not-taught-yet'>, string> = {
  'cannot-work': 'They are in no state to work tonight.',
  'no-timber': 'There is not enough timber for that.',
  'tool-there': 'There is one on the bench already.',
  'offer-gone': 'That boat has made other plans.',
  'not-enough-stock': 'The town does not have that to give.',
};

/** What a keeper can see of their own town, and how they tell it what to do. */
export interface TownDesk {
  readonly side: TownSide;
  readonly town: Town;
  readonly ledger: Ledger;
  order(action: TownAction): void;
  /** Opens the choice of what to hand on. Missing until the season has run its course, or while the world is shared. */
  readonly retire?: () => void;
}

const NEED: { readonly [Kind in Need['kind']]: (need: Extract<Need, { kind: Kind }>) => string } = {
  food: ({ short }) => `The larder is ${short} ${short === 1 ? 'meal' : 'meals'} short for supper.`,
  healing: ({ who }) => `${who} is hurt. Herbs mend it in a night, and so does enough rest.`,
  search: ({ who }) => `${who} has not come back. Anyone who goes exploring will look for them.`,
  'quiet-water': () => 'The fishing grounds are thin. They need some nights left alone.',
};
const needText = (need: Need) => (NEED[need.kind] as (one: Need) => string)(need);

/** The button that opens the town's page, and the most pressing thing about it. */
export function townAction({ town, ledger }: TownDesk, open: () => void): Action {
  const [first] = needs(town, ledger);
  const note = first
    ? needText(first).split('. ')[0]
    : town.offers.length > 0
      ? 'A boat is asking to trade'
      : `${balance(ledger, 'food', 'larder')} meals put by`;
  return { key: 'town', title: 'The town', note: note ?? '', ready: true, press: open };
}

export function townPage(desk: TownDesk): Node[] {
  const { town, ledger } = desk;
  const wanting = needs(town, ledger);
  const meals = balance(ledger, 'food', 'larder');
  const stores = [`${meals} of ${law.larder.capacity} meals`, `${balance(ledger, 'timber', 'yard')} timber`];
  const herbs = balance(ledger, 'herbs', 'larder');
  if (herbs > 0) stores.push(goods({ unit: 'herbs', amount: herbs }));
  return [
    text('p', `${stores.join(', ')}. Everyone eats one meal a night.`),
    ...wanting.map((need) => text('p', needText(need), 'verdict')),
    text('h3', 'Tonight’s work'),
    workers(desk),
    ...bench(desk),
    ...market(desk),
    ...finds(desk),
    ...retiring(desk),
  ];
}

function workers({ town, order }: TownDesk): HTMLElement {
  const list = text('ul', '');
  for (const hand of town.hands) {
    const row = text('li', '');
    row.append(text('span', describe(hand)));
    if (canWork(hand)) {
      const pick = document.createElement('select');
      pick.setAttribute('aria-label', `What ${hand.name} does tonight`);
      for (const job of JOBS) pick.add(new Option(JOB[job], job, false, job === hand.job));
      pick.addEventListener('change', () =>
        order({ kind: 'assign', hand: hand.name, job: pick.value as Job }),
      );
      row.append(pick);
    }
    list.append(row);
  }
  return list;
}

function describe(hand: Hand): string {
  if (hand.lost > 0) return `${hand.name} is missing`;
  if (hand.hurt > 0) return `${hand.name} is hurt: ${hand.hurt} ${hand.hurt === 1 ? 'night' : 'nights'}`;
  if (hand.weary) return `${hand.name} went hungry and must rest`;
  const crafts = JOBS.filter((job) => isSkilled(hand, job)).map((job) => CRAFT[job]);
  return crafts.length > 0 ? `${hand.name}, ${crafts.join(', ')}` : hand.name;
}

function bench({ side, town, ledger, order }: TownDesk): Node[] {
  const { name, use } = TOOL[side];
  const { tool } = town;
  const nodes: Node[] = [text('h3', 'The bench')];
  if (!tool) {
    const enough = balance(ledger, 'timber', 'yard') >= law.tool.timber;
    nodes.push(text('p', `The ${name}. ${use}`));
    nodes.push(
      once(`Start it, using ${law.tool.timber} timber`, enough, () => order({ kind: 'start-tool' })),
    );
  } else if (toolReady(town)) {
    nodes.push(text('p', `The ${name} is ready, with ${tool.uses} uses left. ${use}`));
  } else {
    const left = law.tool.nights - tool.nightsDone;
    nodes.push(text('p', `The ${name} needs ${left} more ${left === 1 ? 'night' : 'nights'} at the bench.`));
  }
  return nodes;
}

function market({ town, ledger, order }: TownDesk): Node[] {
  if (town.agreed) {
    const { gives, wants } = town.agreed;
    const deal = `${goods(wants)} put aside for ${goods(gives)}. Boats don't always make it.`;
    return [text('h3', 'The boat'), text('p', deal)];
  }
  if (town.offers.length === 0) return [];
  const body = town.offers.map(({ id, gives, wants }) => {
    const shelf = wants.unit === 'timber' ? 'yard' : 'larder';
    const enough = balance(ledger, wants.unit, shelf) >= wants.amount;
    return once(`${goods(gives)} for ${goods(wants)}`, enough, () => order({ kind: 'agree', offer: id }));
  });
  const row = text('div', '', 'pair');
  row.append(...body);
  return [
    text('h3', 'A boat is asking to trade'),
    text('p', 'She takes one deal and comes back tomorrow night. Her wake frightens the fish.'),
    row,
  ];
}

/** A button for something that can be asked once. Asking uses up its whole row. */
function once(words: string, ready: boolean, press: () => void): HTMLButtonElement {
  const button = push(words, () => {
    const row = button.closest('.pair');
    for (const one of row ? row.querySelectorAll('button') : [button]) one.disabled = true;
    button.textContent = `Agreed: ${words}`;
    press();
  });
  button.disabled = !ready;
  return button;
}

function finds({ side, town: { found } }: TownDesk): Node[] {
  if (found.length === 0) return [];
  const list = text('ul', '', 'passages');
  for (const place of found) {
    const row = text('li', '');
    const [name, tale] = FOUND[side][place];
    row.append(text('strong', name), text('p', tale));
    list.append(row);
  }
  return [text('h3', 'Places we have found'), list];
}

function retiring({ retire }: TownDesk): Node[] {
  if (!retire) return [];
  return [
    text('h3', 'Handing it on'),
    text('p', 'You have kept this place long enough to give it to somebody else, if you want to.'),
    push('Choose what to leave them', retire),
  ];
}

const TOLD: Record<TownNews['kind'], (news: { who: string; place: string; tool: string }) => string> = {
  hungry: () => 'There was not enough supper to go round. Whoever went without cannot work tonight.',
  'waters-thin': () => 'The nets and lines are coming up light.',
  'boat-came': () => 'The boat came, and the trade was fair.',
  'boat-missed': () => 'The boat never came. What we put aside is back on the shelf.',
  'tool-made': ({ tool }) => `The ${tool} is finished.`,
  hurt: ({ who }) => `${who} came home hurt.`,
  healed: ({ who }) => `${who} is well again.`,
  lost: ({ who }) => `${who} did not come home.`,
  'came-home': ({ who }) => `${who} is home.`,
  joined: ({ who }) => `${who} has come to live with us.`,
  learned: ({ who }) => `${who} has worked by clear water and brown, and is good at it now.`,
  found: ({ place }) => `Explorers found ${place.replace(/^The/, 'the')}.`,
};
const TELL_AT_MOST = 3;
/** What the morning mentions first. */
const ORDER: readonly TownNews['kind'][] = [
  'lost',
  'hurt',
  'hungry',
  'joined',
  'found',
  'came-home',
  'tool-made',
  'boat-came',
  'boat-missed',
  'learned',
  'healed',
  'waters-thin',
];

/** Last night in town, in a few lines for the morning card. */
export function townStory(side: TownSide, night: TownNight | null): string[] {
  if (!night) return [];
  const rank = ({ kind }: TownNews) => ORDER.indexOf(kind);
  return [...night.news]
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, TELL_AT_MOST)
    .map((news) =>
      TOLD[news.kind]({
        who: 'who' in news ? news.who : '',
        place: 'place' in news ? FOUND[side][news.place][0] : '',
        tool: TOOL[side].name,
      }),
    );
}
