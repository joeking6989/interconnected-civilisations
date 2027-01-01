import { randomUUID, webcrypto } from 'node:crypto';
import type { RouteName } from '@holobiont/rules';
import type { Side } from '@holobiont/simulation';
import { addressOf, CONTRACT, LIMITS, sign, writeKey, type Kind, type Signed } from '@holobiont/sdk';
import type { Store } from './store';

const KIND: Record<RouteName, Kind | null> = {
  'surface-light': 'light',
  moonlight: 'light',
  'reef-rain': 'water',
  'cloud-rain': 'water',
  'river-silt': 'soil',
  'lamp-warmth': 'warmth',
  // These would tell the other game about somebody else's world, or only happen between two.
  'vent-warmth': null,
  'bank-rain': null,
  'bank-light': null,
  'leaf-drip': null,
  'leaf-glint': null,
};
/** Effects waiting to be collected. Past this, the oldest are dropped, because they are nearly too old anyway. */
const MOST_WAITING = 64;

interface Waiting {
  readonly kind: Kind;
  readonly place: 'west' | 'east';
  readonly at: number;
}
interface Keys {
  readonly secret: CryptoKey;
  readonly open: string;
}

/**
 * Lets a keeper's own doings be felt in another game, if they ask for it. It carries what their world sent out, whether
 * or not anybody was there to receive it, and never anything about a neighbour.
 */
export class Feeds {
  private readonly waiting = new Map<string, Waiting[]>();
  private keys: Promise<Keys> | null = null;

  constructor(private readonly store: Store) {}

  /** What one world sent out on one beat. */
  note(pair: string, side: Side, sent: readonly { route: RouteName; place: 'west' | 'east' }[]): void {
    const feed = this.store.feedOf(pair, side);
    if (!feed) return;
    const at = Date.now();
    const fresh = sent.flatMap(({ route, place }) => {
      const kind = KIND[route];
      return kind ? [{ kind, place, at }] : [];
    });
    if (fresh.length === 0) return;
    this.waiting.set(feed, [...(this.waiting.get(feed) ?? []), ...fresh].slice(-MOST_WAITING));
  }

  /** Everything new on one feed, signed for that feed alone. Null if there is no such feed. */
  async collect(code: string): Promise<Signed[] | null> {
    const feed = this.store.feed(code);
    if (!feed) return null;
    const { secret } = await this.ready();
    const [to, now] = [await addressOf(code), Date.now()];
    const fresh = (this.waiting.get(feed) ?? []).filter(({ at }) => at > now - LIMITS.livesMs);
    this.waiting.delete(feed);
    return Promise.all(
      fresh.map(({ kind, place, at }) => {
        const expires = at + LIMITS.livesMs;
        const effect = {
          contract: CONTRACT,
          id: randomUUID(),
          kind,
          place,
          grains: 1,
          issued: at,
          expires,
          to,
        };
        return sign({ ...effect, contract: CONTRACT }, secret);
      }),
    );
  }

  /** The half of the key anybody may have. */
  async key(): Promise<string> {
    return (await this.ready()).open;
  }

  private ready(): Promise<Keys> {
    return (this.keys ??= this.load());
  }

  /** One key for as long as the database lasts, so a game that has read it does not have to ask again. */
  private async load(): Promise<Keys> {
    const saved = this.store.signingKey();
    if (saved) {
      const secret = await webcrypto.subtle.importKey('pkcs8', saved.secret, 'Ed25519', false, ['sign']);
      return { secret, open: saved.open };
    }
    const made = (await webcrypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])) as CryptoKeyPair;
    const open = await writeKey(made.publicKey);
    const secret = new Uint8Array(await webcrypto.subtle.exportKey('pkcs8', made.privateKey));
    this.store.saveSigningKey({ secret, open });
    return { secret: made.privateKey, open };
  }
}
