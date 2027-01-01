import { addressOf, CONTRACT, Inbox, LIMITS, listen, sign, type Effect, type Signed } from '@holobiont/sdk';
import * as fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';

let keys: CryptoKeyPair;
let address: string;
const NOW = 1_800_000_000_000;
beforeAll(async () => {
  keys = (await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])) as CryptoKeyPair;
  address = await addressOf('a code');
});

const effect = (changes: Partial<Effect> = {}): Effect => ({
  contract: CONTRACT,
  id: crypto.randomUUID(),
  kind: 'water',
  place: 'west',
  grains: 1,
  issued: NOW,
  expires: NOW + 20_000,
  to: address,
  ...changes,
});
const inbox = (now = NOW, grainsPerMinute = 120) =>
  new Inbox({ key: keys.publicKey, address, now: () => now, grainsPerMinute });
const signed = (changes?: Partial<Effect>) => sign(effect(changes), keys.privateKey);

describe('an inbox in another game', () => {
  it('takes a genuine effect once', async () => {
    const gate = inbox();
    const one = await signed();
    expect(await gate.accept(one)).toEqual(one.effect);
    expect(await gate.accept(one)).toBe('seen-before');
  });

  it('takes only one of two copies that arrive together', async () => {
    const gate = inbox();
    const one = await signed();
    const answers = await Promise.all([gate.accept(one), gate.accept(structuredClone(one))]);
    expect(answers.filter((answer) => answer === 'seen-before')).toHaveLength(1);
  });

  it('refuses one that has been changed in any way', async () => {
    const one = await signed();
    const changes: Partial<Effect>[] = [
      { grains: 8 },
      { kind: 'light' },
      { place: 'east' },
      { id: crypto.randomUUID() },
      { expires: NOW + 25_000 },
      { issued: NOW - 1 },
    ];
    for (const change of changes) {
      const altered: Signed = { ...one, effect: { ...one.effect, ...change } };
      expect(await inbox().accept(altered), JSON.stringify(change)).toBe('tampered');
    }
    const stranger = (await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])) as CryptoKeyPair;
    expect(await inbox().accept(await sign(effect(), stranger.privateKey))).toBe('tampered');
  });

  it('refuses one that is stale, early, or meant for somebody else', async () => {
    const one = await signed();
    expect(await inbox(NOW + 20_000).accept(one)).toBe('too-late');
    expect(await inbox(NOW - LIMITS.aheadMs - 1).accept(one)).toBe('too-early');
    expect(await inbox().accept(await signed({ to: await addressOf('another code') }))).toBe('not-for-us');
  });

  it('takes no more than its game has room for, however genuine', async () => {
    const gate = inbox(NOW, 10);
    const answers = [];
    for (let i = 0; i < 4; i++) answers.push(await gate.accept(await signed({ grains: 4 })));
    expect(answers.slice(2)).toEqual(['too-many', 'too-many']);
  });

  it('refuses a version it does not know, and anything with something extra in it', async () => {
    const one = await signed();
    const next = { ...one, effect: { ...one.effect, contract: 2 } };
    const extra = { ...one, effect: { ...one.effect, script: 'alert(1)' } };
    for (const odd of [
      next,
      extra,
      { ...one, note: 'hello' },
      { ...one, effect: { ...one.effect, grains: 9 } },
    ])
      expect(await inbox().accept(odd)).toBe('malformed');
  });

  it('never throws and never lets in junk', async () => {
    await fc.assert(
      fc.asyncProperty(fc.jsonValue(), async (junk) => {
        expect(await inbox().accept(junk)).toBe('malformed');
      }),
    );
  });
});

describe('listening to a feed', () => {
  it('leaves the game alone when there is nothing there at all', async () => {
    const heard: Effect[] = [];
    let tries = 0;
    const broken = [
      () => Promise.reject(new Error('offline')),
      () => Promise.resolve(new Response('not json', { status: 200 })),
      () => Promise.resolve(new Response('{}', { status: 404 })),
    ];
    const feed = listen({
      server: 'https://example.invalid/',
      code: 'x',
      everyMs: 1,
      onEffect: (one) => heard.push(one),
      fetch: () => (broken[tries++ % broken.length] as () => Promise<Response>)(),
    });
    await new Promise((done) => setTimeout(done, 60));
    feed.stop();
    expect(tries).toBeGreaterThan(2);
    expect(heard).toEqual([]);
  });
});
