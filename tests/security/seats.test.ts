import type { AddressInfo } from 'node:net';
import { CLOSED, MAX_MESSAGE_BYTES, type ToKeeper } from '@holobiont/protocol';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createApp, type App } from '../../apps/server/src/app';
import { Library } from '../../apps/server/src/library';
import { Store } from '../../apps/server/src/store';

const BEAT_MS = 20;
let app: App;
let store: Store;
let site: string;

beforeEach(async () => {
  store = new Store(':memory:');
  const library = new Library('unused', async () => null);
  const build = { version: '1.2.3', sha: 'abc' };
  app = createApp({ clientDir: 'nowhere', build, store, library, beatMs: BEAT_MS, mostPairs: 3 });
  await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done));
  site = `127.0.0.1:${(app.server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  app.close();
  await new Promise((done) => app.server.once('close', done));
  store.close();
});

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`http://${site}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

/** Opens a socket, sends each message once it is open, and collects what comes back until it closes or goes quiet. */
function talk(
  messages: readonly unknown[],
  { path = '/api/play', origin = `http://${site}`, forMs = 150 } = {},
) {
  return new Promise<{ heard: ToKeeper[]; code: number | null }>((done) => {
    const socket = new WebSocket(`ws://${site}${path}`, { headers: { origin } });
    const heard: ToKeeper[] = [];
    const finish = (code: number | null) => {
      socket.terminate();
      done({ heard, code });
    };
    socket.on('open', () => {
      for (const message of messages) {
        socket.send(typeof message === 'string' ? message : JSON.stringify(message));
      }
      setTimeout(() => finish(null), forMs);
    });
    socket.on('message', (data) => heard.push(JSON.parse(String(data)) as ToKeeper));
    socket.on('close', finish);
    socket.on('error', () => finish(-1));
  });
}
const hello = (seat: string) => ({ type: 'hello', seat });

describe('getting a seat', () => {
  it('takes clear consent, and nothing else in the request', async () => {
    expect((await post('/api/pairs', { side: 'coast' })).status).toBe(400);
    expect((await post('/api/pairs', { side: 'coast', consent: false })).status).toBe(400);
    expect((await post('/api/pairs', { side: 'moon', consent: true })).status).toBe(400);
    expect((await post('/api/pairs', { side: 'coast', consent: true, seed: 'mine' })).status).toBe(400);
    expect((await post('/api/pairs', '{')).status).toBe(400);
    expect((await post('/api/pairs', `"${'x'.repeat(5000)}"`)).status).toBe(400);
    expect(store.pairs).toBe(0);
    expect((await post('/api/pairs', { side: 'coast', consent: true })).status).toBe(201);
  });

  it('is refused to other sites, form posts, and anyone asking too often', async () => {
    const wanted = { side: 'coast', consent: true };
    expect((await post('/api/pairs', wanted, { Origin: 'https://elsewhere.example' })).status).toBe(403);
    expect((await post('/api/pairs', wanted, { 'Content-Type': 'text/plain' })).status).toBe(400);
    const codes: number[] = [];
    for (let i = 0; i < 25; i++) codes.push((await post('/api/pairs', wanted)).status);
    expect(codes.slice(0, 3)).toEqual([201, 201, 201]);
    // Three is as many as this server was told to keep.
    expect(codes).toContain(503);
    expect(codes.at(-1)).toBe(429);
    expect(store.pairs).toBe(3);
  });

  it('gives one person one seat for one invite, even if two ask at the same moment', async () => {
    const { invite } = store.open('coast');
    const replies = await Promise.all([1, 2, 3].map(() => post('/api/join', { invite, consent: true })));
    expect(replies.map(({ status }) => status).sort()).toEqual([201, 410, 410]);
  });
});

describe('a seat', () => {
  it('opens only its own world', async () => {
    const { seat, invite } = store.open('coast');
    const reef = store.join(invite)?.seat as string;
    const [ours, theirs] = await Promise.all([talk([hello(seat)]), talk([hello(reef)])]);
    expect(ours.heard[0]).toMatchObject({ type: 'welcome', side: 'coast' });
    expect(theirs.heard[0]).toMatchObject({ type: 'welcome', side: 'reef' });
    expect(ours.heard.length).toBeGreaterThan(2);
  });

  it('cannot be guessed, skipped or used for the other side', async () => {
    const { seat, invite } = store.open('coast');
    expect((await talk([hello('A'.repeat(43))])).code).toBe(CLOSED.seat);
    // An invite is not a seat.
    expect((await talk([hello(invite)])).code).toBe(CLOSED.seat);
    expect((await talk([{ type: 'hand', hand: null }])).code).toBe(CLOSED.refused);
    const current = { kind: 'current', from: { x: 0, y: 0 }, to: { x: 9, y: 9 } };
    const crossed = await talk([hello(seat), { type: 'hand', hand: current }]);
    expect(crossed.code).toBe(CLOSED.refused);
  });

  it.each([
    ['not JSON', 'nonsense'],
    ['an unknown type', { type: 'observe' }],
    [
      'a deed with a made-up cost',
      { type: 'deed', id: 'press-0001', beat: 0, deed: { kind: 'wash-lens', cost: 0 } },
    ],
    [
      'an id that could pass for a hand',
      { type: 'deed', id: 'hand:00001', beat: 0, deed: { kind: 'wash-lens' } },
    ],
    ['a place off the map', { type: 'hand', hand: { kind: 'beam', aim: { x: 1e9, y: 0 }, mode: 'narrow' } }],
    ['a fractional place', { type: 'hand', hand: { kind: 'beam', aim: { x: 0.5, y: 0 }, mode: 'narrow' } }],
  ])('hangs up on %s', async (_name, message) => {
    expect((await talk([hello(store.open('coast').seat), message])).code).toBe(CLOSED.refused);
  });

  it('hangs up on floods and oversized messages', async () => {
    const flood = Array.from({ length: 200 }, () => ({ type: 'hand', hand: null }));
    expect((await talk([hello(store.open('coast').seat), ...flood])).code).toBe(CLOSED.refused);
    expect((await talk([hello(store.open('coast').seat), 'x'.repeat(MAX_MESSAGE_BYTES + 1)])).code).toBe(
      1009,
    );
  });

  it('is not reachable from another site or another path', async () => {
    const seat = hello(store.open('coast').seat);
    expect((await talk([seat], { origin: 'https://elsewhere.example' })).code).toBe(-1);
    expect((await talk([seat], { path: '/api/observe' })).code).toBe(-1);
  });
});
