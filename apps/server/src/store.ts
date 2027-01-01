import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { DeedOutcome } from '@holobiont/protocol';
import type { Memory } from '@holobiont/scientist';
import { TIDE_FAMILY_HASH } from '@holobiont/rules';
import type { Recording, Reveal } from '@holobiont/reveal';
import {
  createLink,
  SIDES,
  termsOf,
  type Legacy,
  type Terms,
  type LinkIntents,
  type LinkState,
  type SettledTransfer,
  type Side,
  type Transfer,
} from '@holobiont/simulation';

const DAY = 24 * 60 * 60 * 1000;
/** An unused invite dies after a day, a seat a week after it was last used, and a pair two weeks after that. */
export const LIFETIME = { invite: DAY, seat: 7 * DAY, pair: 14 * DAY };

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS pairs (
    id TEXT PRIMARY KEY, state TEXT NOT NULL, touched INTEGER NOT NULL, cut INTEGER, reveal TEXT,
    machines TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS seats (
    token TEXT PRIMARY KEY, pair TEXT NOT NULL REFERENCES pairs ON DELETE CASCADE,
    side TEXT NOT NULL, expires INTEGER NOT NULL, UNIQUE (pair, side)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS invites (
    code TEXT PRIMARY KEY, pair TEXT NOT NULL REFERENCES pairs ON DELETE CASCADE,
    side TEXT NOT NULL, expires INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS asked (
    pair TEXT NOT NULL REFERENCES pairs ON DELETE CASCADE, side TEXT NOT NULL, PRIMARY KEY (pair, side)
  ) STRICT, WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS again (
    pair TEXT NOT NULL REFERENCES pairs ON DELETE CASCADE, side TEXT NOT NULL, legacy TEXT,
    PRIMARY KEY (pair, side)
  ) STRICT, WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS feeds (
    code TEXT PRIMARY KEY, pair TEXT NOT NULL REFERENCES pairs ON DELETE CASCADE,
    side TEXT NOT NULL, UNIQUE (pair, side)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS signing (
    one INTEGER PRIMARY KEY CHECK (one = 1), secret BLOB NOT NULL, open TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS beats (
    pair TEXT NOT NULL REFERENCES pairs ON DELETE CASCADE, beat INTEGER NOT NULL,
    coast TEXT, reef TEXT, sky TEXT, leaf TEXT, PRIMARY KEY (pair, beat)
  ) STRICT, WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS deeds (
    pair TEXT NOT NULL REFERENCES pairs ON DELETE CASCADE, side TEXT NOT NULL, id TEXT NOT NULL,
    outcome TEXT NOT NULL, PRIMARY KEY (pair, side, id)
  ) STRICT, WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS notebooks (
    pair TEXT NOT NULL REFERENCES pairs ON DELETE CASCADE, side TEXT NOT NULL,
    watching INTEGER NOT NULL, memory TEXT, PRIMARY KEY (pair, side)
  ) STRICT, WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS transfers (
    pair TEXT NOT NULL REFERENCES pairs ON DELETE CASCADE, id INTEGER NOT NULL,
    route TEXT NOT NULL, place TEXT NOT NULL, grains INTEGER NOT NULL,
    sent INTEGER NOT NULL, due INTEGER NOT NULL, ended TEXT, PRIMARY KEY (pair, id)
  ) STRICT, WITHOUT ROWID;`;

export interface SavedNotebook {
  readonly watching: boolean;
  readonly memory: Memory | null;
}

export interface Seat {
  readonly pair: string;
  readonly side: Side;
}

/** Everything one beat changed. It is written as one piece or not at all. */
export interface BeatRecord {
  readonly beat: number;
  readonly state: LinkState;
  /** What each keeper did, or null if they were away. Enough, with the seed, to replay them all exactly. */
  readonly intents: LinkIntents;
  readonly outcomes: Record<Side, readonly DeedOutcome[]>;
  readonly sent: readonly Transfer[];
  readonly settled: readonly SettledTransfer[];
}

const secret = () => randomBytes(32).toString('base64url');
/** Only hashes are stored, so reading the database does not let anyone take a seat. */
const hashed = (value: string) => createHash('sha256').update(value).digest('hex');
/** Raised whenever a table changes shape. Shared worlds are short-lived, so an older file is emptied, not converted. */
const SHAPE = 5;

/** The only thing that touches the database. One process at a time may own the file. */
export class Store {
  private readonly db: DatabaseSync;

  constructor(
    file: string,
    private readonly now: () => number = Date.now,
  ) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
    const shape = Number(this.db.prepare('PRAGMA user_version').get()?.user_version);
    if (shape !== SHAPE) this.empty();
    this.db.exec(SCHEMA);
  }

  private empty(): void {
    const tables = [
      'beats',
      'deeds',
      'notebooks',
      'transfers',
      'again',
      'feeds',
      'signing',
      'asked',
      'invites',
      'seats',
      'pairs',
    ];
    for (const table of tables) this.db.exec(`DROP TABLE IF EXISTS ${table}`);
    this.db.exec(`PRAGMA user_version = ${SHAPE}`);
  }

  private together<Result>(work: () => Result): Result {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  get healthy(): boolean {
    return this.db.prepare('SELECT 1 AS ok').get()?.ok === 1;
  }

  /** Pairs open now, among people and beside machines. */
  get regions(): { people: number; besideMachines: number } {
    const row = this.db.prepare(`SELECT count(*) AS n, sum(machines <> '[]') AS beside FROM pairs`).get();
    const besideMachines = Number(row?.beside ?? 0);
    return { people: Number(row?.n) - besideMachines, besideMachines };
  }

  get pairs(): number {
    return Number(this.db.prepare('SELECT count(*) AS n FROM pairs').get()?.n);
  }

  /** Opens a world beside one kept by a machine. There is nobody to invite, and it can never become a shared one. */
  openBeside(side: Side): { seat: string } {
    const seat = secret();
    this.together(() => {
      const id = this.create(createLink(randomUUID()), [side === 'coast' ? 'reef' : 'coast']);
      this.seat(seat, id, side);
    });
    return { seat };
  }

  /** Which worlds of a pair a machine keeps. */
  machines(pair: string): Side[] {
    const row = this.db.prepare('SELECT machines FROM pairs WHERE id = ?').get(pair);
    return row ? (JSON.parse(String(row.machines)) as Side[]) : [];
  }

  /** Opens linked worlds and seats whoever asked. Each other seat waits behind its own one-use invite. */
  open(side: Side): { seat: string; invite: string; also: { side: Side; invite: string }[] } {
    const seat = secret();
    const empty = SIDES.filter((one) => one !== side).map((one) => ({ side: one, invite: secret() }));
    this.together(() => {
      const id = this.create(createLink(randomUUID()));
      this.seat(seat, id, side);
      const add = this.db.prepare('INSERT INTO invites VALUES (?, ?, ?, ?)');
      for (const place of empty) add.run(hashed(place.invite), id, place.side, this.now() + LIFETIME.invite);
    });
    const [near, ...also] = empty;
    return { seat, invite: near?.invite ?? '', also };
  }

  /** Swaps an invite for a seat. Unknown, used and expired invites all look the same from outside. */
  join(invite: string): { seat: string; side: Side } | null {
    return this.together(() => {
      const row = this.db
        .prepare('DELETE FROM invites WHERE code = ? RETURNING pair, side, expires')
        .get(hashed(invite));
      if (!row || Number(row.expires) <= this.now()) return null;
      const [seat, side] = [secret(), row.side as Side];
      this.seat(seat, String(row.pair), side);
      return { seat, side };
    });
  }

  private seat(token: string, pair: string, side: Side): void {
    this.db
      .prepare('INSERT INTO seats VALUES (?, ?, ?, ?)')
      .run(hashed(token), pair, side, this.now() + LIFETIME.seat);
  }

  /** Finds the seat a token opens, and keeps it alive for another week. */
  claim(token: string): Seat | null {
    const row = this.db
      .prepare('UPDATE seats SET expires = ? WHERE token = ? AND expires > ? RETURNING pair, side')
      .get(this.now() + LIFETIME.seat, hashed(token), this.now());
    return row ? { pair: String(row.pair), side: row.side as Side } : null;
  }

  load(pair: string): LinkState {
    const row = this.db.prepare('SELECT state FROM pairs WHERE id = ?').get(pair);
    if (!row) throw new Error('that pair does not exist');
    return JSON.parse(String(row.state)) as LinkState;
  }

  /** The answer a deed got the first time, if it has been answered. */
  outcome(pair: string, side: Side, id: string): DeedOutcome | null {
    const row = this.db
      .prepare('SELECT outcome FROM deeds WHERE pair = ? AND side = ? AND id = ?')
      .get(pair, side, id);
    return row ? (JSON.parse(String(row.outcome)) as DeedOutcome) : null;
  }

  answer(pair: string, side: Side, outcome: DeedOutcome): void {
    this.db
      .prepare('INSERT INTO deeds VALUES (?, ?, ?, ?)')
      .run(pair, side, outcome.id, JSON.stringify(outcome));
  }

  saveBeat(pair: string, { beat, state, intents, outcomes, sent, settled }: BeatRecord): void {
    this.together(() => {
      this.saveState(pair, state);
      this.db
        .prepare('INSERT INTO beats VALUES (?, ?, ?, ?, ?, ?)')
        .run(
          pair,
          beat,
          intents.coast && JSON.stringify(intents.coast),
          intents.reef && JSON.stringify(intents.reef),
          intents.sky ? JSON.stringify(intents.sky) : null,
          intents.leaf ? JSON.stringify(intents.leaf) : null,
        );
      for (const side of SIDES) {
        for (const outcome of outcomes[side]) this.answer(pair, side, outcome);
      }
      const insert = this.db.prepare('INSERT INTO transfers VALUES (?, ?, ?, ?, ?, ?, ?, NULL)');
      for (const { id, route, place, grains, sent: at, due } of sent) {
        insert.run(pair, id, route, place, grains, at, due);
      }
      this.settle(pair, settled);
    });
  }

  /** Records that a keeper ended the sharing, and that whatever was on its way is lost. */
  saveCut(pair: string, state: LinkState, settled: readonly SettledTransfer[]): void {
    this.together(() => {
      this.saveState(pair, state);
      this.settle(pair, settled);
      this.db.prepare('UPDATE pairs SET cut = coalesce(cut, ?) WHERE id = ?').run(state.beat, pair);
      this.db.prepare('DELETE FROM invites WHERE pair = ?').run(pair);
    });
  }

  private saveState(pair: string, state: LinkState): void {
    this.db
      .prepare('UPDATE pairs SET state = ?, touched = ? WHERE id = ?')
      .run(JSON.stringify(state), this.now(), pair);
  }

  private settle(pair: string, settled: readonly SettledTransfer[]): void {
    const update = this.db.prepare('UPDATE transfers SET ended = ? WHERE pair = ? AND id = ?');
    for (const { id, end } of settled) update.run(end, pair, id);
  }

  /** How many people have to agree. One alone still waits for a second, unless the second is a machine. */
  private seated(pair: string): number {
    return Math.max(
      this.machines(pair).length > 0 ? 1 : 2,
      Number(this.db.prepare('SELECT count(*) AS n FROM seats WHERE pair = ?').get(pair)?.n),
    );
  }

  /** Remembers that a keeper wants the reveal. True once everybody does. */
  ask(pair: string, side: Side): boolean {
    this.db.prepare('INSERT OR IGNORE INTO asked VALUES (?, ?)').run(pair, side);
    return (
      this.db.prepare('SELECT count(*) AS n FROM asked WHERE pair = ?').get(pair)?.n === this.seated(pair)
    );
  }

  saveReveal(pair: string, reveal: Reveal): void {
    this.db.prepare('UPDATE pairs SET reveal = ? WHERE id = ?').run(JSON.stringify(reveal), pair);
  }

  /** The reveal both keepers agreed to, or null if they have not. */
  reveal(pair: string): Reveal | null {
    const row = this.db.prepare('SELECT reveal FROM pairs WHERE id = ?').get(pair);
    return typeof row?.reveal === 'string' ? (JSON.parse(row.reveal) as Reveal) : null;
  }

  /**
   * Remembers that a keeper wants another season and what they would hand on. Once both do, their seats open a new pair
   * of worlds and the old pair is deleted, so nothing carries over except what each of them chose.
   */
  again(pair: string, side: Side, legacy: Legacy | null): boolean {
    return this.together(() => {
      this.db
        .prepare('INSERT OR REPLACE INTO again VALUES (?, ?, ?)')
        .run(pair, side, legacy && JSON.stringify(legacy));
      const rows = this.db.prepare('SELECT side, legacy FROM again WHERE pair = ?').all(pair);
      if (rows.length < this.seated(pair)) return false;
      const of = (wanted: Side) => {
        const kept = rows.find((row) => row.side === wanted)?.legacy;
        return typeof kept === 'string' ? (JSON.parse(kept) as Legacy) : null;
      };
      const terms: Terms = {
        season: this.load(pair).coast.season + 1,
        legacies: { coast: of('coast'), reef: of('reef'), sky: null, leaf: null },
      };
      const next = this.create(createLink(randomUUID(), terms), this.machines(pair));
      this.db.prepare('UPDATE seats SET pair = ? WHERE pair = ?').run(next, pair);
      this.db.prepare('DELETE FROM pairs WHERE id = ?').run(pair);
      return true;
    });
  }

  private create(state: LinkState, machines: readonly Side[] = []): string {
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO pairs (id, state, touched, machines) VALUES (?, ?, ?, ?)')
      .run(id, JSON.stringify(state), this.now(), JSON.stringify(machines));
    return id;
  }

  /** Lets a keeper's own doings be felt in another game, or stops it. A new code replaces the old one. */
  setFeed(pair: string, side: Side, on: boolean): string | null {
    const code = secret();
    this.together(() => {
      this.db.prepare('DELETE FROM feeds WHERE pair = ? AND side = ?').run(pair, side);
      if (on) this.db.prepare('INSERT INTO feeds VALUES (?, ?, ?)').run(hashed(code), pair, side);
    });
    return on ? code : null;
  }

  /** The name a feed is kept under here, or null. Nothing that leaves the server mentions it. */
  feedOf(pair: string, side: Side): string | null {
    const row = this.db.prepare('SELECT code FROM feeds WHERE pair = ? AND side = ?').get(pair, side);
    return row ? String(row.code) : null;
  }

  feed(code: string): string | null {
    const row = this.db.prepare('SELECT code FROM feeds WHERE code = ?').get(hashed(code));
    return row ? String(row.code) : null;
  }

  signingKey(): { secret: Uint8Array<ArrayBuffer>; open: string } | null {
    const row = this.db.prepare('SELECT secret, open FROM signing').get();
    return row ? { secret: new Uint8Array(row.secret as Uint8Array), open: String(row.open) } : null;
  }

  saveSigningKey({ secret: key, open }: { secret: Uint8Array; open: string }): void {
    this.db.prepare('INSERT OR IGNORE INTO signing VALUES (1, ?, ?)').run(key, open);
  }

  /** What was sent and what became of it, for tests. No route on the server shows this. */
  transfers(
    pair: string,
  ): { route: string; place: string; sent: number; due: number; ended: string | null }[] {
    return this.db
      .prepare('SELECT route, place, sent, due, ended FROM transfers WHERE pair = ? ORDER BY id')
      .all(pair) as ReturnType<Store['transfers']>;
  }

  /** Everything needed to replay a pair exactly. */
  recording(pair: string): Recording {
    const row = this.db.prepare('SELECT state, cut FROM pairs WHERE id = ?').get(pair);
    const read = (text: unknown) => (typeof text === 'string' ? JSON.parse(text) : null);
    const state = read(row?.state) as LinkState;
    return {
      seed: state.coast.waters,
      terms: termsOf(state),
      cutAt: typeof row?.cut === 'number' ? row.cut : null,
      inputs: this.db
        .prepare('SELECT coast, reef, sky, leaf FROM beats WHERE pair = ? ORDER BY beat')
        .all(pair)
        .map(({ coast, reef, sky, leaf }) => ({
          coast: read(coast),
          reef: read(reef),
          sky: read(sky),
          leaf: read(leaf),
        })),
    };
  }

  /** A keeper's notebook. Forgetting it, or turning it off, leaves nothing behind but the choice. */
  saveNotebook(pair: string, side: Side, { watching, memory }: SavedNotebook): void {
    this.db
      .prepare('INSERT OR REPLACE INTO notebooks VALUES (?, ?, ?, ?)')
      .run(pair, side, Number(watching), memory && JSON.stringify(memory));
  }

  notebook(pair: string, side: Side): SavedNotebook {
    const row = this.db
      .prepare('SELECT watching, memory FROM notebooks WHERE pair = ? AND side = ?')
      .get(pair, side);
    if (!row) return { watching: true, memory: null };
    const memory = typeof row.memory === 'string' ? (JSON.parse(row.memory) as Memory) : null;
    return { watching: row.watching === 1, memory };
  }

  sweep(): void {
    this.together(() => {
      // A world can only be replayed by the laws it was played under, so a change of laws retires it.
      this.db
        .prepare(`DELETE FROM pairs WHERE json_extract(state, '$.coast.ruleHash') IS NOT ?`)
        .run(TIDE_FAMILY_HASH);
      this.db.prepare('DELETE FROM pairs WHERE touched < ?').run(this.now() - LIFETIME.pair);
      this.db.prepare('DELETE FROM invites WHERE expires <= ?').run(this.now());
    });
  }

  close(): void {
    this.db.close();
  }
}
