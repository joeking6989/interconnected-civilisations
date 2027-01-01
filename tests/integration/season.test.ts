import { describe, expect, it } from 'vitest';
import { tideFamily, type BedName } from '@holobiont/rules';
import {
  balance,
  createCoast,
  createLink,
  isSkilled,
  legaciesOf,
  stepLink,
  toolReady,
  type CoastState,
  type Intent,
  type LinkState,
  type ReefIntent,
  type ReefState,
} from '@holobiont/simulation';

const { beatsPerTide, coast: law, reef } = tideFamily;
const SEEDS = Array.from({ length: 10 }, (_, i) => `custom-${i}`);

/*
 * Two scripted keepers, standing in for people only to show that the rules leave room for different customs. The caller
 * wants rain on the farm and always asks for it the same way. The listener guesses what being lit means, and changes its
 * mind when it is asked again straight after answering.
 */
const ASK_EVERY = 40;
const wet = ({ ledger }: CoastState) => balance(ledger, 'water', 'terraces') >= law.terraceWater;

const caller =
  (lights: BedName) =>
  (state: CoastState): Intent[] => {
    const calling = state.tideBeat % ASK_EVERY < 4 && !wet(state);
    const { x, y } = law.beds[lights];
    return calling ? [{ kind: 'beam', mode: 'narrow', aim: { x, y }, id: `call-${state.beat}` }] : [];
  };

type Custom = Record<BedName, BedName>;
const opposite = (bed: BedName): BedName => (bed === 'west' ? 'east' : 'west');

function listener(custom: Custom = { west: 'west', east: 'east' }) {
  const lit = { west: 0, east: 0 };
  let answering: { side: BedName; until: number } | null = null;
  let answered: { bed: BedName; tide: number } | null = null;
  const act = (state: ReefState): ReefIntent[] => {
    for (const bed of ['west', 'east'] as const) {
      lit[bed] = state.shining[bed] > 0 ? lit[bed] + 1 : 0;
      if (lit[bed] !== 3 || answering) continue;
      // Asked again on the same night, so the last answer was not what they wanted.
      if (answered?.bed === bed && answered.tide === state.tide) custom[bed] = opposite(custom[bed]);
      answered = { bed, tide: state.tide };
      answering = { side: custom[bed], until: state.beat + 18 };
    }
    if (!answering) return [];
    const { x, y } = reef.chimneys[answering.side];
    if (state.beat >= answering.until) answering = null;
    return [{ kind: 'current', from: { x, y: y - 200 }, to: { x, y }, id: `answer-${state.beat}` }];
  };
  return { act, custom };
}

/** Keeps a pair going for some nights. Returns what the last night cost and how long the farm waited for water. */
function keep(seed: string, lights: BedName, listens: ReturnType<typeof listener>, nights: number) {
  let state: LinkState = createLink(seed);
  const call = caller(lights);
  let waited = beatsPerTide;
  for (let beat = 0; beat < nights * beatsPerTide; beat++) {
    ({ state } = stepLink(state, { coast: call(state.coast), reef: listens.act(state.reef) }));
    if (state.coast.tideBeat === 1) waited = beatsPerTide;
    if (wet(state.coast)) waited = Math.min(waited, state.coast.tideBeat);
  }
  return waited;
}
const mean = (values: readonly number[]) => values.reduce((sum, one) => sum + one, 0) / values.length;

describe('two pairs under the same rules', () => {
  it('can settle on opposite customs, each of which works', () => {
    for (const seed of SEEDS) {
      const [first, second] = [listener(), listener()];
      keep(seed, 'west', first, 3);
      keep(seed, 'east', second, 3);
      expect(first.custom.west, seed).toBe('west');
      expect(second.custom.east, seed).toBe('west');
    }
  });

  it('get their rain sooner for knowing each other', () => {
    const strangers: number[] = [];
    const friends: number[] = [];
    for (const seed of SEEDS) {
      const learned = listener();
      keep(seed, 'east', learned, 3);
      friends.push(keep(`${seed}/next`, 'east', listener({ ...learned.custom }), 1));
      strangers.push(keep(`${seed}/next`, 'east', listener(), 1));
    }
    expect(mean(friends)).toBeLessThan(mean(strangers) - 10);
  });
});

describe('handing a world on', () => {
  it('passes one thing, and everything else starts again', () => {
    const old = createCoast('old');
    const [ada] = old.town.hands;
    if (ada) ada.learned = { line: ['first', 'silted-east'] };
    old.town.tool = { kind: 'winch', nightsDone: tideFamily.town.tool.nights, uses: 2 };
    const choices = legaciesOf(old.town);
    expect(choices).toEqual([
      { kind: 'tool', tool: 'winch', uses: 2 },
      { kind: 'craft', hand: 'Ada', job: 'line' },
    ]);
    const fresh = createCoast('new');
    for (const legacy of choices) {
      const { town, season, ledger } = createCoast('new', { season: 2, legacy });
      expect(season).toBe(2);
      expect(ledger).toEqual(fresh.ledger);
      expect(toolReady(town)).toBe(legacy.kind === 'tool');
      expect(town.hands.some((hand) => isSkilled(hand, 'line'))).toBe(legacy.kind === 'craft');
      expect(town.found).toEqual([]);
    }
  });

  it('offers nothing a town does not have', () => {
    expect(legaciesOf(createCoast('bare').town)).toEqual([]);
  });
});
