import type { DatabaseSync } from 'node:sqlite';
import type { FromKeeper, ToKeeper } from '@holobiont/protocol';
import { HOME_GUIDE, type Guide } from '@holobiont/scientist';
import { tideFamily } from '@holobiont/rules';
import { audit, balance, canonical, stepLink, type LinkState, type Side } from '@holobiont/simulation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Room, type Keeper } from '../../apps/server/src/room';
import { LIFETIME, Store } from '../../apps/server/src/store';

const BEAT = tideFamily.beatMs;
const REPLACED = 4002;
const { west } = tideFamily.coast.beds;
const { east } = tideFamily.reef.chimneys;
const BEAM = { kind: 'beam', aim: { x: west.x, y: west.y }, mode: 'narrow' } as const;
const PUMP = { kind: 'current', from: { x: east.x, y: east.y - 200 }, to: { x: east.x, y: east.y } } as const;

let store: Store;
let pair: string;
let room: Room;
let guide: Guide;

beforeEach(() => {
  vi.useFakeTimers();
  guide = HOME_GUIDE;
  store = new Store(':memory:');
  pair = store.claim(store.open('coast').seat)?.pair as string;
  room = open();
});
afterEach(() => {
  alive.clear();
  room.stop();
  store.close();
  vi.useRealTimers();
});

const open = () =>
  new Room(
    pair,
    store,
    BEAT,
    () => guide,
    () => {},
  );
/** Real keepers speak up at least once a second or two, even with nothing new to say. */
const alive = new Set<() => void>();
function beats(n: number): void {
  for (let i = 0; i < n; i++) {
    vi.advanceTimersByTime(BEAT);
    for (const speak of alive) speak();
  }
}
const saved = (): LinkState => store.load(pair);

function arrive(side: Side, where = room) {
  const heard: ToKeeper[] = [];
  const closed: number[] = [];
  const keeper: Keeper = { send: (message) => heard.push(message), close: (code) => closed.push(code) };
  where.join(side, keeper, REPLACED);
  const say = (message: Parameters<Room['hear']>[2]) => where.hear(side, keeper, message);
  let holding: typeof BEAM | typeof PUMP | null = null;
  const speak = () => say({ type: 'hand', hand: holding } as FromKeeper);
  alive.add(speak);
  return {
    heard,
    closed,
    say,
    hand(hand: typeof BEAM | typeof PUMP | null) {
      holding = hand;
      speak();
    },
    hush: () => alive.delete(speak),
    deed: (id: string, beat = saved().beat, kind: 'water-terraces' | 'send-scout' = 'water-terraces') =>
      say({ type: 'deed', id, beat, deed: { kind } }),
    leave() {
      alive.delete(speak);
      where.part(side, keeper);
    },
    answers: () =>
      heard.flatMap((message) =>
        message.type === 'outcome' ? [message.outcome] : message.type === 'beat' ? message.outcomes : [],
      ),
    seen: () => heard.flatMap((message) => (message.type === 'beat' ? [message.beat] : [])),
  };
}

describe('a room', () => {
  it('counts every beat once, on time, for as long as somebody is there', () => {
    const coast = arrive('coast');
    beats(10);
    expect(coast.seen()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    coast.leave();
    beats(50);
    expect(saved().beat).toBe(10);
  });

  it('does not rush to catch up after a stall', () => {
    const coast = arrive('coast');
    beats(2);
    vi.setSystemTime(Date.now() + 60 * BEAT);
    beats(3);
    expect(coast.seen().length).toBeLessThanOrEqual(6);
  });

  it('shelters a keeper who is away, and picks up exactly where they left', () => {
    const coast = arrive('coast');
    const reef = arrive('reef');
    beats(5);
    reef.leave();
    const before = saved().reef;
    beats(20);
    expect(saved().reef).toEqual(before);
    expect(saved().coast.beat).toBe(25);
    const back = arrive('reef');
    expect(back.heard[0]).toMatchObject({ type: 'welcome', beat: 25 });
    beats(1);
    // The jump from 5 to 26 is how a keeper can tell they missed something.
    expect(back.seen()).toEqual([26]);
    expect(coast.closed).toEqual([]);
  });

  it('treats a keeper who has gone quiet as away, so a dead connection cannot hold the lamp on', () => {
    const coast = arrive('coast');
    coast.hand(BEAM);
    coast.hush();
    beats(30);
    expect(saved().coast.beat).toBe(tideFamily.routes['surface-light'].expiryBeats);
  });

  it('gives a seat to whoever opened it last', () => {
    const oil = balance(saved().coast.ledger, 'light', 'lamp');
    const first = arrive('coast');
    const second = arrive('coast');
    expect(first.closed).toEqual([REPLACED]);
    first.leave();
    first.hand(BEAM);
    beats(2);
    expect(second.seen()).toEqual([1, 2]);
    expect(balance(saved().coast.ledger, 'light', 'lamp')).toBe(oil);
  });
});

describe('deeds', () => {
  it('happen once however often they are sent, even after reconnecting', () => {
    const coast = arrive('coast');
    beats(1);
    coast.deed('press-0001');
    coast.deed('press-0001');
    beats(1);
    const water = balance(saved().coast.ledger, 'water', 'terraces');
    const [answer] = coast.answers();
    expect(answer).toMatchObject({ id: 'press-0001', accepted: true });
    expect(coast.answers()).toHaveLength(1);
    coast.leave();
    room.stop();

    const again = arrive('coast', (room = open()));
    again.say({ type: 'deed', id: 'press-0001', beat: 1, deed: { kind: 'water-terraces' } });
    beats(1);
    expect(again.answers()).toEqual([answer]);
    expect(balance(saved().coast.ledger, 'water', 'terraces')).toBe(water);
  });

  it('are refused when they were decided too long ago, and stay refused', () => {
    const coast = arrive('coast');
    for (let i = 0; i < 12; i++) {
      coast.hand(null);
      beats(1);
    }
    coast.deed('late-0001', 2);
    expect(coast.answers()).toEqual([{ id: 'late-0001', beat: 12, accepted: false, reason: 'stale' }]);
    coast.deed('late-0001', 12);
    beats(1);
    expect(coast.answers().at(-1)).toMatchObject({ accepted: false, reason: 'stale' });
  });

  it('settle in the order they arrived', () => {
    const coast = arrive('coast');
    coast.deed('scout-0001', 0, 'send-scout');
    coast.deed('scout-0002', 0, 'send-scout');
    beats(1);
    expect(coast.answers().map(({ id, accepted }) => [id, accepted])).toEqual([
      ['scout-0001', true],
      ['scout-0002', false],
    ]);
  });
});

describe('a restart', () => {
  it('resumes the exact saved state, and the saved inputs replay to it', () => {
    const seed = saved();
    const coast = arrive('coast');
    const reef = arrive('reef');
    for (let beat = 0; beat < 60; beat++) {
      coast.hand([0, 1, 4, 5, 9, 30].includes(beat) ? BEAM : null);
      reef.hand([10, 11, 14, 40].includes(beat) ? PUMP : null);
      if (beat === 20) coast.deed('scout-0001', beat, 'send-scout');
      beats(1);
    }
    const before = canonical(saved());
    room.stop();
    room = open();
    expect(arrive('coast', room).heard[0]).toMatchObject({ beat: 60 });
    expect(canonical(saved())).toBe(before);

    let state = seed;
    for (const { coast: ours, reef: theirs } of store.recording(pair).inputs) {
      ({ state } = stepLink(state, { coast: ours, reef: theirs }));
      state = {
        ...state,
        coast: { ...state.coast, outcomes: {} },
        reef: { ...state.reef, outcomes: {} },
      };
    }
    expect(canonical(state)).toBe(before);
    expect([...audit(state.coast.ledger), ...audit(state.reef.ledger)]).toEqual([]);
  });

  it('loses nothing and invents nothing if a beat cannot be saved', () => {
    const noise = vi.spyOn(console, 'error').mockImplementation(() => {});
    const coast = arrive('coast');
    beats(3);
    const before = canonical(saved());
    vi.spyOn(store, 'saveBeat').mockImplementationOnce(() => {
      throw new Error('disk full');
    });
    beats(5);
    expect(coast.closed).toEqual([1011]);
    expect(coast.seen()).toEqual([1, 2, 3]);
    expect(canonical(saved())).toBe(before);
    noise.mockRestore();
  });
});

describe('the exchange, through the server', () => {
  const play = (
    rhythm: { beam?: number[]; pump?: number[] },
    until: number,
    on: (beat: number) => void = () => {},
  ) => {
    const coast = arrive('coast');
    const reef = arrive('reef');
    for (let beat = 0; beat < until; beat++) {
      on(beat);
      coast.hand(rhythm.beam?.includes(beat) ? BEAM : null);
      reef.hand(rhythm.pump?.includes(beat) ? PUMP : null);
      beats(1);
    }
    return { coast, reef };
  };

  it('carries an irregular rhythm both ways with exact timing', () => {
    play({ beam: [0, 1, 4], pump: [10, 11, 14] }, 30);
    expect(store.transfers(pair)).toEqual([
      ...[0, 1, 4].map((sent) => ({
        route: 'surface-light',
        place: 'west',
        sent,
        due: sent + 4,
        ended: 'arrived',
      })),
      ...[10, 11, 14].map((sent) => ({
        route: 'reef-rain',
        place: 'east',
        sent,
        due: sent + 6,
        ended: 'arrived',
      })),
    ]);
  });

  it('sends nothing when nobody signals', () => {
    play({}, 40);
    expect(store.transfers(pair)).toEqual([]);
  });

  it('drops what was due while a keeper was away, and never delivers it later', () => {
    const coast = arrive('coast');
    const reef = arrive('reef');
    coast.hand(BEAM);
    beats(4);
    coast.hand(null);
    reef.leave();
    beats(2);
    arrive('reef');
    beats(10);
    expect(store.transfers(pair).map(({ due, ended }) => [due, ended])).toEqual([
      [4, 'missed'],
      [5, 'missed'],
      [6, 'arrived'],
      [7, 'arrived'],
    ]);
  });

  it('ends at once when a keeper leaves, without telling the other', () => {
    const { coast, reef } = play({ beam: [0, 1, 2] }, 3);
    reef.say({ type: 'leave' });
    coast.hand(BEAM);
    beats(6);
    expect(store.transfers(pair).map(({ ended }) => ended)).toEqual(['blocked', 'blocked', 'blocked']);
    expect(reef.heard.some(({ type }) => type === 'left')).toBe(true);
    expect(coast.heard.some(({ type }) => type === 'left')).toBe(false);
    expect(JSON.stringify(coast.heard.at(-1))).not.toMatch(/sharing|open|blocked/);
    // Both worlds go on alone.
    expect(saved()).toMatchObject({ open: false, beat: 9 });
  });

  it('never shows either keeper the other world, the seed or where anything came from', () => {
    const { coast, reef } = play({ beam: [0, 1, 4], pump: [2, 3] }, 20);
    const words = (side: typeof coast) => JSON.stringify(side.heard);
    expect(words(coast)).not.toMatch(/kelp|nursery|spring|"seed"|"~|transfer|due|settled/);
    expect(words(reef)).not.toMatch(/skiff|cistern|lamp|"seed"|"~|transfer|due|settled/);
  });
});

describe("each keeper's own scientist, on the server", () => {
  const reports = (keeper: ReturnType<typeof arrive>) =>
    keeper.heard.flatMap((message) => (message.type === 'notebook' ? [message.report] : []));

  it('predicts, scores and remembers across a restart, from that keeper alone', () => {
    const coast = arrive('coast');
    beats(150);
    const last = reports(coast).at(-1);
    expect(last?.tests.length).toBeGreaterThanOrEqual(3);
    room.stop();
    alive.clear();
    const again = arrive('coast', (room = open()));
    expect(reports(again)[0]?.tests).toEqual(last?.tests);
    // Nobody has sat in the other seat, so the other scientist has seen nothing.
    expect(store.notebook(pair, 'reef').memory?.beats ?? []).toEqual([]);
    expect(JSON.stringify(reports(again))).not.toMatch(/reef|seed|transfer|kelp/);
  });

  it('does what its keeper says, and never acts for them', () => {
    const coast = arrive('coast');
    beats(100);
    const before = store.transfers(pair).length;
    coast.say({ type: 'notebook', order: { kind: 'accept', experiment: 'signal' } });
    beats(30);
    expect(reports(coast).some((report) => report?.trying === 'signal')).toBe(true);
    expect(store.transfers(pair)).toHaveLength(before);
    coast.say({ type: 'notebook', order: { kind: 'watch', on: false } });
    beats(30);
    expect(reports(coast).at(-1)).toBeNull();
    expect(store.notebook(pair, 'coast')).toEqual({ watching: false, memory: null });
  });

  it('tests everything again when the field guide changes', () => {
    const coast = arrive('coast');
    beats(150);
    const tests = reports(coast).at(-1)?.tests.length;
    guide = { ...HOME_GUIDE, version: '1.1.0', partsOfTide: 4 };
    beats(1);
    expect(reports(coast).at(-1)).toMatchObject({ outdated: tests, verdict: 'watching', guide });
    beats(40);
    expect(reports(coast).at(-1)?.tests.at(-1)?.guide).toBe('1.1.0');
  });
});

describe('seats and invites', () => {
  it('lets an invite be used once, and only in time', () => {
    const { invite } = store.open('reef');
    expect(store.join('x'.repeat(43))).toBeNull();
    const joined = store.join(invite);
    expect(joined?.side).toBe('coast');
    expect(store.join(invite)).toBeNull();
    const late = store.open('reef').invite;
    vi.setSystemTime(Date.now() + LIFETIME.invite);
    expect(store.join(late)).toBeNull();
  });

  it('forgets a seat a week after it was last used, and a pair two weeks after', () => {
    const { seat } = store.open('coast');
    vi.setSystemTime(Date.now() + LIFETIME.seat - 1);
    expect(store.claim(seat)).not.toBeNull();
    vi.setSystemTime(Date.now() + LIFETIME.seat);
    expect(store.claim(seat)).toBeNull();
    vi.setSystemTime(Date.now() + LIFETIME.pair);
    store.sweep();
    expect(store.pairs).toBe(0);
  });
});

describe('a change of laws', () => {
  it('retires worlds that can no longer be replayed, and keeps the rest', () => {
    store.sweep();
    const before = store.pairs;
    expect(before).toBeGreaterThan(0);
    const saved = JSON.stringify({ coast: { ruleHash: 'an older law' } });
    (store as unknown as { db: DatabaseSync }).db
      .prepare(`INSERT INTO pairs (id, state, touched, machines) VALUES (?, ?, ?, '[]')`)
      .run('old', saved, Date.now());
    store.sweep();
    expect(store.pairs).toBe(before);
  });
});

describe('the reveal', () => {
  const told = ({ heard }: ReturnType<typeof arrive>) => heard.filter(({ type }) => type === 'revealed');

  it('needs both keepers, and never tells one that the other has asked', () => {
    const [coast, reef] = [arrive('coast'), arrive('reef')];
    coast.hand(BEAM);
    beats(12);
    const before = reef.heard.length;
    coast.say({ type: 'reveal' });
    coast.say({ type: 'reveal' });
    expect(coast.heard.filter(({ type }) => type === 'asked')).toHaveLength(2);
    expect(reef.heard).toHaveLength(before);
    expect(saved().open).toBe(true);
    expect(store.reveal(pair)).toBeNull();

    reef.say({ type: 'reveal' });
    expect(saved().open).toBe(false);
    for (const keeper of [coast, reef]) {
      expect(told(keeper)).toMatchObject([
        { reveal: { exact: true, beats: 12, passages: [{ route: 'surface-light', place: 'west' }] } },
      ]);
    }
  });

  it('is waiting for whoever was away, and stays the same afterwards', () => {
    const [coast, reef] = [arrive('coast'), arrive('reef')];
    coast.hand(BEAM);
    beats(10);
    coast.say({ type: 'reveal' });
    coast.leave();
    reef.say({ type: 'reveal' });
    beats(20);
    const back = arrive('coast');
    expect(told(back)).toEqual(told(reef));
    beats(5);
    expect(saved().beat).toBe(35);
  });

  it('still works for a pair who stopped sharing earlier', () => {
    const [coast, reef] = [arrive('coast'), arrive('reef')];
    coast.hand(BEAM);
    beats(9);
    reef.say({ type: 'leave' });
    beats(30);
    coast.say({ type: 'reveal' });
    reef.say({ type: 'reveal' });
    expect(told(coast)).toMatchObject([{ reveal: { exact: true, beats: 39 } }]);
  });
});

describe('another season', () => {
  const ofType = ({ heard }: ReturnType<typeof arrive>, wanted: ToKeeper['type']) =>
    heard.filter(({ type }) => type === wanted);
  /** A pair who have both been shown everything. */
  function shown() {
    const { seat, invite } = store.open('coast');
    const other = store.join(invite);
    pair = store.claim(seat)?.pair as string;
    room = open();
    const keepers = [arrive('coast'), arrive('reef')] as const;
    beats(6);
    for (const keeper of keepers) keeper.say({ type: 'reveal' });
    return { keepers, seats: [seat, other?.seat ?? ''] as const };
  }

  it('is not on offer before the reveal, when asking would say somebody is there', () => {
    const [coast, reef] = [arrive('coast'), arrive('reef')];
    beats(3);
    const before = reef.heard.length;
    coast.say({ type: 'again', legacy: null });
    reef.say({ type: 'again', legacy: null });
    expect(ofType(coast, 'waiting')).toEqual([]);
    expect(ofType(reef, 'renewed')).toEqual([]);
    expect(reef.heard).toHaveLength(before);
  });

  it('starts only when both want it, with new waters and nothing of the old pair left behind', () => {
    const { keepers, seats } = shown();
    const [coast, reef] = keepers;
    const old = pair;
    const waters = saved().coast.waters;
    const before = reef.heard.length;
    coast.say({ type: 'again', legacy: { kind: 'tool' } });
    expect(ofType(coast, 'waiting')).toHaveLength(1);
    expect(reef.heard).toHaveLength(before);
    reef.say({ type: 'again', legacy: null });
    for (const keeper of keepers) {
      expect(ofType(keeper, 'renewed')).toHaveLength(1);
      expect(keeper.closed).toEqual([4003]);
    }
    expect(() => store.load(old)).toThrow();
    const places = seats.map((seat) => store.claim(seat));
    expect(places.map((place) => place?.side)).toEqual(['coast', 'reef']);
    pair = places[0]?.pair as string;
    expect(places[1]?.pair).toBe(pair);
    expect(saved()).toMatchObject({ beat: 0, open: true, coast: { season: 2 }, reef: { season: 2 } });
    expect(saved().coast.waters).not.toBe(waters);
    // There was no finished tool to hand on, whatever was asked for.
    expect(saved().coast.legacy).toBeNull();
    expect(store.reveal(pair)).toBeNull();
  });

  it('hands on a craft somebody in town really had, and replays exactly with it', () => {
    const { keepers, seats } = shown();
    const [fisher] = (room as unknown as { link: LinkState }).link.coast.town.hands;
    if (fisher) fisher.learned = { line: ['first', 'silted-west'] };
    keepers[0].say({ type: 'again', legacy: { kind: 'craft', hand: 'Ada', job: 'line' } });
    keepers[1].say({ type: 'again', legacy: { kind: 'craft', hand: 'Anui', job: 'craft' } });
    pair = store.claim(seats[0])?.pair as string;
    expect(saved().coast.legacy).toEqual({ kind: 'craft', hand: 'Ada', job: 'line' });
    expect(saved().reef.legacy).toBeNull();
    room = open();
    const [coast, reef] = [arrive('coast'), arrive('reef')];
    beats(8);
    for (const keeper of [coast, reef]) keeper.say({ type: 'reveal' });
    expect(ofType(coast, 'revealed')).toMatchObject([{ reveal: { exact: true } }]);
  });
});

describe('a third keeper', () => {
  function three() {
    const { seat, invite, also } = store.open('coast');
    expect(also.map(({ side }) => side)).toEqual(['sky', 'leaf']);
    expect(store.join(invite)?.side).toBe('reef');
    expect(store.join(also[0]?.invite ?? '')?.side).toBe('sky');
    pair = store.claim(seat)?.pair as string;
    room = open();
    return [arrive('coast'), arrive('reef'), arrive('sky')] as const;
  }

  it('is never told about the other two, nor they about them', () => {
    const [coast, reef, sky] = three();
    coast.hand(BEAM);
    beats(12);
    expect(JSON.stringify(sky.heard)).not.toMatch(/kelp|nursery|skiff|cistern|"seed"|"~|transfer|due/);
    for (const other of [coast, reef])
      expect(JSON.stringify(other.heard)).not.toMatch(/raft|thunder|"~|transfer/);
    expect(saved().sky.beat).toBe(12);
  });

  it('has to ask for the reveal too before anybody is shown it', () => {
    const [coast, reef, sky] = three();
    beats(6);
    for (const keeper of [coast, reef]) keeper.say({ type: 'reveal' });
    expect(store.reveal(pair)).toBeNull();
    sky.say({ type: 'reveal' });
    expect(store.reveal(pair)).toMatchObject({ exact: true, beats: 6 });
  });

  it('can come back after the others have played on, and their sky waits for them', () => {
    const [, , sky] = three();
    beats(5);
    sky.leave();
    beats(9);
    expect(saved().sky.beat).toBe(5);
    expect(saved().coast.beat).toBe(14);
  });
});
