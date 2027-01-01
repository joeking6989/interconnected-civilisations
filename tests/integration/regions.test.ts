import type { ToKeeper } from '@holobiont/protocol';
import { HOME_GUIDE } from '@holobiont/scientist';
import { tideFamily } from '@holobiont/rules';
import { audit, balance, SIDES, type LinkState, type Side } from '@holobiont/simulation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Colony } from '../../apps/server/src/colony';
import { Room, type Keeper } from '../../apps/server/src/room';
import { Store } from '../../apps/server/src/store';

const BEAT = tideFamily.beatMs;
let store: Store;
const rooms: Room[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  store = new Store(':memory:');
});
afterEach(() => {
  for (const room of rooms.splice(0)) room.stop();
  store.close();
  vi.useRealTimers();
});

function enter(pair: string) {
  const room = new Room(
    pair,
    store,
    BEAT,
    () => HOME_GUIDE,
    () => {},
  );
  rooms.push(room);
  return room;
}
function sit(room: Room, side: Side) {
  const heard: ToKeeper[] = [];
  const closed: number[] = [];
  const keeper: Keeper = { send: (message) => heard.push(message), close: (code) => closed.push(code) };
  room.join(side, keeper, 4002);
  return { heard, closed, say: (message: Parameters<Room['hear']>[2]) => room.hear(side, keeper, message) };
}
/** Plays beats with everybody at their seats but doing nothing. */
function idle(keepers: readonly ReturnType<typeof sit>[], beats: number) {
  for (let i = 0; i < beats; i++) {
    for (const { say } of keepers) say({ type: 'hand', hand: null });
    vi.advanceTimersByTime(BEAT);
  }
}

describe('beside a machine', () => {
  function beside(side: Side) {
    const { seat } = store.openBeside(side);
    const pair = store.claim(seat)?.pair as string;
    return { pair, seat, keeper: sit(enter(pair), side) };
  }

  it('says so before anything else happens, every time', () => {
    for (const side of SIDES) {
      const { pair, keeper } = beside(side);
      const machines = [side === 'coast' ? 'reef' : 'coast'];
      expect(keeper.heard[0]).toMatchObject({ type: 'welcome', machines });
      expect(sit(enter(pair), side).heard[0]).toMatchObject({ type: 'welcome', machines });
    }
  });

  it('never says it of a world kept by people', () => {
    const pair = store.claim(store.open('coast').seat)?.pair as string;
    expect(sit(enter(pair), 'coast').heard[0]).toMatchObject({ type: 'welcome', machines: [] });
  });

  it('really is kept by one: it does its night’s work with nobody in the seat', () => {
    const { pair, keeper } = beside('coast');
    idle([keeper], tideFamily.beatsPerTide + 1);
    const { reef } = store.load(pair);
    expect(reef.nights).toBe(1);
    expect(reef.lastTide?.met).toMatchObject({ nursery: true });
  });

  it('shows the one person in it everything as soon as they ask, and it replays exactly', () => {
    const { pair, keeper } = beside('coast');
    idle([keeper], 40);
    keeper.say({ type: 'reveal' });
    expect(store.reveal(pair)).toMatchObject({ exact: true, beats: 40 });
    keeper.say({ type: 'again', legacy: null });
    expect(keeper.closed).toEqual([4003]);
  });

  it('stays beside a machine for good', () => {
    const { seat, keeper } = beside('reef');
    idle([keeper], 4);
    keeper.say({ type: 'reveal' });
    keeper.say({ type: 'again', legacy: null });
    const next = store.claim(seat)?.pair as string;
    expect(store.machines(next)).toEqual(['coast']);
    expect(store.regions).toEqual({ people: 0, besideMachines: 1 });
  });

  it('stops passing anything the moment the person says so', () => {
    const { pair, keeper } = beside('coast');
    idle([keeper], 10);
    keeper.say({ type: 'leave' });
    const before = store.transfers(pair).length;
    idle([keeper], 60);
    expect(store.transfers(pair)).toHaveLength(before);
  });
});

describe('only machines', () => {
  it(
    'keeps four worlds going, with every book balanced, the same way every time',
    { timeout: 120_000 },
    () => {
      const run = () => {
        const colony = new Colony('test', BEAT);
        for (let beat = 0; beat < tideFamily.beatsPerTide * 3; beat++) colony.step();
        const { state } = colony as unknown as { state: LinkState };
        for (const side of SIDES) expect(audit(state[side].ledger)).toEqual([]);
        const told = colony.look();
        colony.stop();
        return told;
      };
      const first = run();
      expect(run()).toEqual(first);
      expect(first.worlds.map(({ nights }) => nights)).toEqual([3, 3, 3, 6]);
      expect(first.crossed).toBeGreaterThan(10);
      const lit = first.worlds.reduce((sum, world) => sum + world.lit, 0);
      const homes = first.worlds.reduce((sum, world) => sum + world.homes, 0);
      expect(lit / homes).toBeGreaterThan(0.5);
    },
  );

  it('rests when nobody is looking', () => {
    const colony = new Colony('rest', BEAT);
    colony.look();
    vi.advanceTimersByTime(10 * BEAT);
    const beat = () => (colony as unknown as { state: LinkState }).state.beat;
    expect(beat()).toBe(10);
    vi.advanceTimersByTime(5 * 60_000);
    const rested = beat();
    vi.advanceTimersByTime(60_000);
    expect(beat()).toBe(rested);
    colony.stop();
  });
});

describe('when one pair goes wrong', () => {
  it('is hung up on alone, and everybody else plays on', () => {
    const silent = vi.spyOn(console, 'error').mockImplementation(() => {});
    const [broken, fine] = [0, 1].map(() => {
      const pair = store.claim(store.open('coast').seat)?.pair as string;
      const room = enter(pair);
      return { pair, room, keeper: sit(room, 'coast') };
    });
    if (!broken || !fine) throw new Error('two pairs were not opened');
    const { link } = broken.room as unknown as { link: LinkState };
    link.coast.ledger.light = { lamp: Number.NaN };
    idle([broken.keeper, fine.keeper], 6);
    broken.keeper.say({ type: 'hand', hand: { kind: 'beam', aim: { x: 0, y: 500 }, mode: 'narrow' } });
    link.coast.ledger = null as never;
    idle([fine.keeper], 20);
    expect(broken.keeper.closed).toEqual([1011]);
    expect(fine.keeper.closed).toEqual([]);
    expect(store.load(fine.pair).beat).toBe(26);
    expect(balance(store.load(fine.pair).coast.ledger, 'light', 'lamp')).toBeGreaterThan(0);
    silent.mockRestore();
  });
});
