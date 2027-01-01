import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { tideFamily, type TideName } from '@holobiont/rules';
import {
  acceptTown,
  audit,
  balance,
  createLedger,
  createTown,
  isSkilled,
  JOBS,
  move,
  NAMES,
  needs,
  passNight,
  toolReady,
  useTool,
  type Job,
  type Ledger,
  type Town,
  type TownNews,
  type TownNight,
} from '@holobiont/simulation';

const law = tideFamily.town;
const TIDES: TideName[] = ['silted-west', 'silted-east'];
const SEEDS = Array.from({ length: 30 }, (_, i) => `town-${i}`);

interface Place {
  readonly town: Town;
  readonly ledger: Ledger;
  readonly nights: TownNight[];
}
const settle = (planks = 1): Place => {
  const ledger = createLedger();
  move(ledger, 'timber', '~forest', 'yard', planks);
  return { town: createTown(ledger, NAMES.coast, null), ledger, nights: [] };
};
function live(
  place: Place,
  nights: number,
  { seed = 'town', habitat = 2, garden = law.garden.coast, each = () => {} } = {},
) {
  for (let i = 0; i < nights; i++) {
    const night = place.nights.length + 1;
    each();
    const tide = TIDES[night % 2] as TideName;
    place.nights.push(
      passNight(place.town, place.ledger, { seed, night, tide, garden: () => garden, habitat }),
    );
    expect(audit(place.ledger), `${seed} night ${night}`).toEqual([]);
  }
  return place;
}
const put = ({ town, ledger }: Place, jobs: readonly Job[]) =>
  jobs.forEach((job, i) => {
    const hand = town.hands[i]?.name ?? '';
    acceptTown(town, ledger, { kind: 'assign', hand, job }, 'winch');
  });
const fish = ({ ledger }: Place) => balance(ledger, 'fish', 'grounds');
const news = ({ nights }: Place): TownNews[] => nights.flatMap((night) => [...night.news]);
const has = (place: Place, kind: TownNews['kind']) => news(place).some((one) => one.kind === kind);

describe('a town left alone', () => {
  it('feeds itself for a month where the water is good', () => {
    for (const seed of SEEDS) {
      const place = live(settle(), 30, { seed });
      expect(has(place, 'hungry'), seed).toBe(false);
      expect(fish(place)).toBeGreaterThan(law.fish.thin);
    }
  });

  it('goes short once its habitat is ruined, and recovers when the water does and the lines come in', () => {
    const place = live(settle(), 40, { habitat: 0, garden: 0 });
    expect(has(place, 'hungry')).toBe(true);
    live(place, 25, { each: () => put(place, ['garden', 'garden', 'garden', 'rest']) });
    expect(fish(place)).toBeGreaterThan(law.fish.thin);
    live(place, 1, { each: () => put(place, ['line', 'line', 'garden', 'rest']) });
    const since = place.nights.length;
    live(place, 30);
    const after = place.nights.slice(since).flatMap(({ news: told }) => told);
    expect(after.some(({ kind }) => kind === 'hungry')).toBe(false);
  });
});

describe('the fishing grounds', () => {
  it('give nets more tonight and less for weeks', () => {
    const nets = settle();
    const lines = settle();
    put(nets, ['net', 'net', 'garden', 'rest']);
    live(nets, 20, { habitat: 1 });
    live(lines, 20, { habitat: 1 });
    expect(nets.nights[0]?.caught).toBeGreaterThan(lines.nights[0]?.caught ?? 0);
    const last = ({ nights }: Place) => nights.slice(-5).reduce((sum, { caught }) => sum + caught, 0);
    expect(last(nets)).toBeLessThan(last(lines));
    expect(has(nets, 'waters-thin')).toBe(true);
  });

  it('come back from nothing if they are left alone', () => {
    const place = settle();
    move(place.ledger, 'fish', 'grounds', '~sea', fish(place));
    put(place, ['garden', 'garden', 'garden', 'rest']);
    live(place, 25);
    expect(fish(place)).toBeGreaterThan(law.fish.thin);
  });
});

describe('making things', () => {
  it('uses the same plank once, however it is asked for', () => {
    const place = settle(law.tool.timber);
    const start = { kind: 'start-tool' } as const;
    expect(acceptTown(place.town, place.ledger, start, 'winch')).toBeNull();
    expect(balance(place.ledger, 'timber', 'yard')).toBe(0);
    expect(acceptTown(place.town, place.ledger, start, 'winch')).toBe('tool-there');
    expect(acceptTown(settle(1).town, settle(1).ledger, start, 'winch')).toBe('no-timber');
  });

  it('needs somebody at the bench, and wears out', () => {
    const place = settle(law.tool.timber);
    acceptTown(place.town, place.ledger, { kind: 'start-tool' }, 'winch');
    live(place, 3);
    expect(toolReady(place.town)).toBe(false);
    expect(useTool(place.town)).toBe(false);
    put(place, ['line', 'line', 'garden', 'craft']);
    live(place, law.tool.nights);
    expect(toolReady(place.town)).toBe(true);
    for (let use = 0; use < law.tool.uses; use++) expect(useTool(place.town)).toBe(true);
    expect(useTool(place.town)).toBe(false);
    expect(place.town.tool).toBeNull();
  });

  it('teaches nobody anything by doing the same night over and over', () => {
    const place = settle();
    const same = { seed: 's', night: 1, tide: 'silted-west' as const, garden: () => 3, habitat: 2 };
    for (let i = 0; i < 10; i++) passNight(place.town, place.ledger, same);
    const [fisher] = place.town.hands;
    expect(fisher && isSkilled(fisher, 'line')).toBe(false);
    passNight(place.town, place.ledger, { ...same, tide: 'silted-east' });
    expect(fisher && isSkilled(fisher, 'line')).toBe(true);
  });
});

describe('care', () => {
  const hurtOne = () => {
    const place = settle();
    const [first] = place.town.hands;
    if (first) first.hurt = 3;
    return { place, first };
  };

  it('counts a need as met however it was met', () => {
    const resting = hurtOne();
    expect(needs(resting.place.town, resting.place.ledger)).toContainEqual({ kind: 'healing', who: 'Ada' });
    live(resting.place, 2);
    expect(needs(resting.place.town, resting.place.ledger)).toContainEqual({ kind: 'healing', who: 'Ada' });
    live(resting.place, 1);
    expect(needs(resting.place.town, resting.place.ledger)).toEqual([]);

    const treated = hurtOne();
    move(treated.place.ledger, 'herbs', '~hills', 'larder', 1);
    live(treated.place, 1);
    expect(needs(treated.place.town, treated.place.ledger)).toEqual([]);
    expect(balance(treated.place.ledger, 'herbs', 'larder')).toBe(0);
  });

  it('brings a lost explorer home sooner if somebody goes to look', () => {
    const lost = () => {
      const place = settle();
      const [first] = place.town.hands;
      if (first) first.lost = law.lostNights;
      return place;
    };
    const waited = live(lost(), 1);
    expect(has(waited, 'came-home')).toBe(false);
    expect(has(live(waited, law.lostNights - 1), 'came-home')).toBe(true);
    const sought = lost();
    put(sought, ['line', 'explore', 'garden', 'line']);
    expect(has(live(sought, 1), 'came-home')).toBe(true);
  });

  it('finds every place once, and never more people than it has room for', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      const place = settle();
      live(place, 40, { seed, each: () => put(place, ['line', 'line', 'garden', 'explore']) });
      expect(new Set(place.town.found).size).toBe(place.town.found.length);
      expect(place.town.hands.length).toBeLessThanOrEqual(law.handsMost);
      expect(place.town.found.length, seed).toBeGreaterThanOrEqual(4);
    }
  });
});

describe('the trading boat', () => {
  /** Plays until a boat has named its prices. */
  const quoted = (seed: string) => live(settle(3), law.boat.everyNights, { seed });

  it('never lets the same goods be promised twice', () => {
    const place = quoted('market');
    const [offer] = place.town.offers;
    const { unit, amount } = offer?.wants ?? { unit: 'food', amount: 0 };
    const shelf = unit === 'timber' ? 'yard' : 'larder';
    const before = balance(place.ledger, unit, shelf);
    const agree = { kind: 'agree', offer: offer?.id ?? '' } as const;
    expect(acceptTown(place.town, place.ledger, agree, 'winch')).toBeNull();
    expect(balance(place.ledger, unit, shelf)).toBe(before - amount);
    expect(balance(place.ledger, unit, 'promised')).toBe(amount);
    expect(acceptTown(place.town, place.ledger, agree, 'winch')).toBe('offer-gone');
  });

  it('swaps what was agreed, or gives it all back if she never comes', () => {
    const ended = { came: 0, missed: 0 };
    for (const seed of SEEDS) {
      const place = quoted(seed);
      const offer = place.town.offers[1];
      if (!offer) throw new Error('there was no offer');
      acceptTown(place.town, place.ledger, { kind: 'agree', offer: offer.id }, 'winch');
      const herbs = balance(place.ledger, 'herbs', 'larder');
      live(place, 1, { seed });
      expect(balance(place.ledger, offer.wants.unit, 'promised')).toBe(0);
      const got = balance(place.ledger, 'herbs', 'larder') - herbs;
      if (has(place, 'boat-came')) {
        ended.came++;
        expect(got).toBe(offer.gives.amount);
      } else {
        ended.missed++;
        expect(got).toBe(0);
      }
    }
    expect(ended.came).toBeGreaterThan(ended.missed);
    expect(ended.missed).toBeGreaterThan(0);
  });

  it('asks more of a town that needs more', () => {
    const well = quoted('price');
    const hurt = settle(3);
    for (const hand of hurt.town.hands.slice(3)) hand.hurt = 9;
    live(hurt, law.boat.everyNights, { seed: 'price' });
    const cost = ({ town }: Place) =>
      town.offers.find(({ gives }) => gives.unit === 'herbs')?.wants.amount ?? 0;
    expect(cost(hurt)).toBeGreaterThan(cost(well));
  });
});

it('keeps its books whatever anybody orders', () => {
  const order = fc.record({ hand: fc.nat(5), job: fc.constantFrom(...JOBS), other: fc.nat(3) });
  fc.assert(
    fc.property(fc.string({ minLength: 1 }), fc.array(order, { maxLength: 60 }), (seed, orders) => {
      const place = settle(3);
      for (const { hand, job, other } of orders) {
        const name = place.town.hands[hand]?.name ?? 'nobody';
        acceptTown(place.town, place.ledger, { kind: 'assign', hand: name, job }, 'winch');
        if (other === 1) acceptTown(place.town, place.ledger, { kind: 'start-tool' }, 'winch');
        const offer = place.town.offers[0]?.id ?? 'none';
        if (other === 2) acceptTown(place.town, place.ledger, { kind: 'agree', offer }, 'winch');
        live(place, 1, { seed, habitat: other % 3, garden: other });
      }
    }),
  );
});
