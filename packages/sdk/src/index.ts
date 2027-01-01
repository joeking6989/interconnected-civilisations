/**
 * Lets another game feel the weather of a Holobiont world. It needs nothing but a browser or Node 22, and no other part
 * of Holobiont. A game must be whole without it: an inbox that hears nothing just stays empty.
 */

/** Goes up only if an old reader could misread a new effect. Readers refuse every version but their own. */
export const CONTRACT = 1;
export const KINDS = ['light', 'water', 'soil', 'warmth'] as const;
export type Kind = (typeof KINDS)[number];
export const PLACES = ['west', 'east'] as const;
export type Place = (typeof PLACES)[number];

/** Nothing bigger than this is an effect. */
export const LIMITS = { grains: 8, livesMs: 30_000, textBytes: 1024, aheadMs: 5_000 } as const;

/** A small, whole amount of one kind of thing, for one reader, for a short time. It is data and never instructions. */
export interface Effect {
  readonly contract: typeof CONTRACT;
  readonly id: string;
  readonly kind: Kind;
  readonly place: Place;
  readonly grains: number;
  /** Milliseconds since 1970. Outside these, it is refused. */
  readonly issued: number;
  readonly expires: number;
  /** The one inbox it is for. */
  readonly to: string;
}
export interface Signed {
  readonly effect: Effect;
  /** Ed25519 over `sealed(effect)`, in base64url. */
  readonly signature: string;
}

const FIELDS = ['contract', 'id', 'kind', 'place', 'grains', 'issued', 'expires', 'to'] as const;

/** The exact bytes that are signed: every field, in one order, so two writers cannot disagree. */
export const sealed = (effect: Effect): Uint8Array<ArrayBuffer> =>
  new TextEncoder().encode(JSON.stringify(FIELDS.map((field) => effect[field])));

const toText = (bytes: ArrayBuffer): string =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
function toBytes(text: string): Uint8Array<ArrayBuffer> | null {
  try {
    return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** An inbox's own address, worked out from the secret code that opens its feed. The code is never written in an effect. */
export async function addressOf(code: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`holobiont-inbox/${code}`));
  return toText(digest).slice(0, 22);
}

export const readKey = (text: string): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', toBytes(text) ?? new Uint8Array(), 'Ed25519', true, ['verify']);
export const writeKey = async (key: CryptoKey): Promise<string> =>
  toText(await crypto.subtle.exportKey('raw', key));

export async function sign(effect: Effect, key: CryptoKey): Promise<Signed> {
  return { effect, signature: toText(await crypto.subtle.sign('Ed25519', key, sealed(effect))) };
}

const isOneOf = <Value>(list: readonly Value[], value: unknown): value is Value =>
  list.includes(value as Value);
const isCount = (value: unknown, most: number): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 1 && (value as number) <= most;

/** Reads something that came from outside. Anything with a part missing, added or out of range is not an effect. */
export function readSigned(value: unknown): Signed | null {
  const { effect, signature, ...extra } = (value ?? {}) as Partial<Signed>;
  if (typeof effect !== 'object' || effect === null || typeof signature !== 'string') return null;
  if (Object.keys(extra).length > 0 || signature.length > 100) return null;
  const keys = Object.keys(effect);
  if (keys.length !== FIELDS.length || !FIELDS.every((field) => keys.includes(field))) return null;
  const { contract, id, kind, place, grains, issued, expires, to } = effect;
  const whole =
    contract === CONTRACT &&
    typeof id === 'string' &&
    /^[\w-]{8,64}$/.test(id) &&
    isOneOf(KINDS, kind) &&
    isOneOf(PLACES, place) &&
    isCount(grains, LIMITS.grains) &&
    isCount(issued, Number.MAX_SAFE_INTEGER) &&
    isCount(expires, Number.MAX_SAFE_INTEGER) &&
    expires > issued &&
    expires - issued <= LIMITS.livesMs &&
    typeof to === 'string' &&
    /^[\w-]{22}$/.test(to);
  return whole ? { effect, signature } : null;
}

export type Refused =
  'malformed' | 'not-for-us' | 'too-late' | 'too-early' | 'seen-before' | 'too-many' | 'tampered';

export interface InboxOptions {
  /** The public half of the key the effects are signed with. */
  readonly key: CryptoKey;
  readonly address: string;
  /** Most grains it will take in any one minute. The rest are refused, however well signed. */
  readonly grainsPerMinute?: number;
  readonly now?: () => number;
}

const MINUTE = 60_000;

/** Decides what gets in. Whatever it lets through is genuine, new, in time, meant for this game and not too much. */
export class Inbox {
  /** Effects already taken, and when each can be forgotten because it would be too late anyway. */
  private readonly seen = new Map<string, number>();
  private taken: { at: number; grains: number }[] = [];
  private readonly key: CryptoKey;
  private readonly address: string;
  private readonly most: number;
  private readonly now: () => number;

  constructor({ key, address, grainsPerMinute = 120, now = Date.now }: InboxOptions) {
    this.key = key;
    this.address = address;
    this.most = grainsPerMinute;
    this.now = now;
  }

  async accept(value: unknown): Promise<Effect | Refused> {
    const signed = readSigned(value);
    if (!signed) return 'malformed';
    const { effect, signature } = signed;
    const now = this.now();
    if (effect.to !== this.address) return 'not-for-us';
    if (effect.expires <= now) return 'too-late';
    if (effect.issued > now + LIMITS.aheadMs) return 'too-early';
    const bytes = toBytes(signature);
    if (!bytes || !(await crypto.subtle.verify('Ed25519', this.key, bytes, sealed(effect))))
      return 'tampered';
    // Checked after the signature, and with nothing awaited in between, so two copies at once cannot both get in.
    for (const [id, until] of this.seen) if (until <= now) this.seen.delete(id);
    if (this.seen.has(effect.id)) return 'seen-before';
    this.taken = this.taken.filter(({ at }) => at > now - MINUTE);
    const grains = this.taken.reduce((sum, one) => sum + one.grains, 0);
    if (grains + effect.grains > this.most) return 'too-many';
    this.seen.set(effect.id, effect.expires);
    this.taken.push({ at: now, grains: effect.grains });
    return effect;
  }
}

export interface FeedOptions {
  /** Where the Holobiont server is, such as `https://example.org/`. */
  readonly server: string;
  /** The code a keeper was given when they chose to let another game feel their weather. */
  readonly code: string;
  readonly onEffect: (effect: Effect) => void;
  readonly everyMs?: number;
  readonly fetch?: typeof fetch;
}

/**
 * Listens to one feed until it is stopped. Every kind of failure ends the same way: nothing happens, and it tries again
 * later. The game never has to handle one.
 */
export function listen({ server, code, onEffect, everyMs = 2000, fetch: get = fetch }: FeedOptions): {
  stop(): void;
} {
  let stopped = false;
  let inbox: Promise<Inbox> | null = null;
  let wait = everyMs;
  const open = async (): Promise<Inbox> => {
    const reply = await get(new URL('api/effects/key', server));
    if (!reply.ok) throw new Error('no key');
    const { key } = (await reply.json()) as { key: string };
    return new Inbox({ key: await readKey(key), address: await addressOf(code) });
  };
  const turn = async (): Promise<void> => {
    try {
      const gate = await (inbox ??= open());
      const reply = await get(new URL('api/effects', server), {
        headers: { authorization: `Bearer ${code}` },
      });
      if (!reply.ok) throw new Error('no feed');
      const { effects } = (await reply.json()) as { effects: unknown[] };
      for (const one of Array.isArray(effects) ? effects : []) {
        const taken = await gate.accept(one);
        if (!stopped && typeof taken === 'object') onEffect(taken);
      }
      wait = everyMs;
    } catch {
      inbox = null;
      wait = Math.min(wait * 2, 60_000);
    }
    if (!stopped) timer = setTimeout(() => void turn(), wait);
  };
  let timer = setTimeout(() => void turn(), 0);
  return {
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
