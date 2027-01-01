import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FromKeeper } from '@holobiont/protocol';
import { HOME_GUIDE } from '@holobiont/scientist';
import { tideFamily } from '@holobiont/rules';
import { expect, it } from 'vitest';
import { Room, type Keeper } from '../../apps/server/src/room';
import { Store } from '../../apps/server/src/store';

/** Run it bigger by hand: PAIRS=200 npx vitest run tests/capacity. With BESIDE=machine, half of each pair is one. */
const PAIRS = Number(process.env.PAIRS ?? 40);
const MACHINE = process.env.BESIDE === 'machine';
const ROUNDS = 40;

/** One beat for every pair, one after another, written to a real file the way a server would. */
it('fits every pair into one beat, with room to spare', { timeout: 300_000 }, () => {
  const folder = mkdtempSync(join(tmpdir(), 'holobiont-capacity-'));
  const store = new Store(join(folder, 'worlds.sqlite'));
  const nobody = () => {};
  const rooms = Array.from({ length: PAIRS }, () => {
    const { seat } = MACHINE ? store.openBeside('coast') : store.open('coast');
    const pair = store.claim(seat)?.pair as string;
    // The clock is turned by hand here, so its own is set too slow to ever go off.
    const room = new Room(pair, store, 1e6, () => HOME_GUIDE, nobody);
    const keeper: Keeper = { send: (message) => void JSON.stringify(message), close: nobody };
    for (const side of MACHINE ? (['coast'] as const) : (['coast', 'reef'] as const))
      room.join(side, keeper, 4002);
    const { west } = tideFamily.coast.beds;
    const hand = { kind: 'beam', aim: { x: west.x, y: west.y }, mode: 'narrow' };
    room.hear('coast', keeper, { type: 'hand', hand } as FromKeeper);
    return room as unknown as { beat(): void; stop(): void };
  });
  const times = Array.from({ length: ROUNDS }, () => {
    const start = performance.now();
    for (const room of rooms) room.beat();
    return performance.now() - start;
  }).sort((a, b) => a - b);
  for (const room of rooms) room.stop();
  store.close();
  rmSync(folder, { recursive: true });
  const at = (share: number) => times[Math.floor((times.length - 1) * share)] ?? 0;
  const each = at(0.5) / PAIRS;
  console.log(
    `${PAIRS} pairs: ${at(0.5).toFixed(0)} ms a beat, worst in twenty ${at(0.95).toFixed(0)} ms, ` +
      `${each.toFixed(2)} ms a pair, so about ${Math.floor(tideFamily.beatMs / each)} pairs would fill a beat`,
  );
  expect(at(0.95)).toBeLessThan(tideFamily.beatMs / 2);
});
