import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ToKeeper } from '@holobiont/protocol';
import { addressOf, Inbox, readKey, type Signed } from '@holobiont/sdk';
import { HOME_GUIDE } from '@holobiont/scientist';
import { tideFamily } from '@holobiont/rules';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createApp, type App } from '../../apps/server/src/app';
import { Store } from '../../apps/server/src/store';

const { west } = tideFamily.coast.beds;
let app: App;
let store: Store;
let site: string;

beforeEach(async () => {
  store = new Store(join(mkdtempSync(join(tmpdir(), 'holobiont-')), 'pairs.sqlite'));
  app = createApp({
    clientDir: 'apps/client',
    build: { version: 'test', sha: 'test' },
    store,
    beatMs: 20,
    library: { current: { guide: HOME_GUIDE, source: 'packed', revision: null, readAt: null } },
  });
  await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done));
  site = `127.0.0.1:${(app.server.address() as AddressInfo).port}`;
});
afterEach(() => {
  app.close();
  store.close();
});

/** Somebody at the lighthouse with the lamp held on the western deep. */
async function keeper() {
  const { seat } = store.open('coast');
  const socket = new WebSocket(`ws://${site}/api/play`);
  const heard: ToKeeper[] = [];
  socket.on('message', (data) => heard.push(JSON.parse(String(data)) as ToKeeper));
  await new Promise((done) => socket.once('open', done));
  const say = (message: object) => socket.send(JSON.stringify(message));
  say({ type: 'hello', seat });
  const hand = { kind: 'beam', aim: { x: west.x, y: west.y }, mode: 'narrow' };
  const holding = setInterval(() => say({ type: 'hand', hand }), 20);
  const code = async (on: boolean) => {
    const before = heard.length;
    say({ type: 'feed', on });
    for (;;) {
      const answer = heard.slice(before).find(({ type }) => type === 'feed');
      if (answer?.type === 'feed') return answer.code;
      await new Promise((done) => setTimeout(done, 5));
    }
  };
  return {
    code,
    heard,
    go() {
      clearInterval(holding);
      socket.close();
    },
  };
}
const read = async (code: string) => {
  const reply = await fetch(`http://${site}/api/effects`, { headers: { authorization: `Bearer ${code}` } });
  const body = (await reply.json()) as { effects?: Signed[] };
  return { status: reply.status, effects: body.effects ?? [], headers: reply.headers };
};
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

it('hands another game what this keeper sent out, signed for it alone, once', async () => {
  const one = await keeper();
  const code = (await one.code(true)) as string;
  await pause(500);
  const first = await read(code);
  expect(first.headers.get('access-control-allow-origin')).toBe('*');
  expect(first.effects.length).toBeGreaterThan(3);
  const { key } = (await (await fetch(`http://${site}/api/effects/key`)).json()) as { key: string };
  const gate = new Inbox({ key: await readKey(key), address: await addressOf(code) });
  for (const effect of first.effects) expect(await gate.accept(effect)).toEqual(effect.effect);
  expect(new Set(first.effects.map(({ effect }) => effect.kind))).toContain('light');
  for (const effect of (await read(code)).effects) expect(typeof (await gate.accept(effect))).toBe('object');
  // Another game's inbox cannot be fed with these.
  const other = new Inbox({ key: await readKey(key), address: await addressOf('x'.repeat(43)) });
  expect(await other.accept(first.effects[0])).toBe('not-for-us');
  one.go();
});

it('gives nothing without the code, and stops the moment the keeper says so', async () => {
  const one = await keeper();
  const old = (await one.code(true)) as string;
  const fresh = (await one.code(true)) as string;
  expect(fresh).not.toBe(old);
  expect((await read(old)).status).toBe(404);
  expect((await read('x'.repeat(43))).status).toBe(404);
  expect((await fetch(`http://${site}/api/effects`)).status).toBe(404);
  await pause(200);
  expect(await one.code(false)).toBeNull();
  expect((await read(fresh)).status).toBe(404);
  one.go();
});

it('opens nothing else to other sites', async () => {
  for (const path of ['', 'health', 'api/guide', 'api/regions'])
    expect((await fetch(`http://${site}/${path}`)).headers.get('access-control-allow-origin')).toBeNull();
});
