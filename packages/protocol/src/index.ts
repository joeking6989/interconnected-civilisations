import type { Reveal } from '@holobiont/reveal';
import {
  JOBS,
  NAMES,
  type CoastEvent,
  type CoastView,
  type Outcome,
  type ReefEvent,
  type ReefView,
  type Refusal,
  type ReefRefusal,
  SIDES,
  type Side,
  type SkyEvent,
  type SkyRefusal,
  type SkyView,
  type LeafEvent,
  type LeafRefusal,
  type LeafView,
} from '@holobiont/simulation';
import { tideFamily } from '@holobiont/rules';
import type { Guide, Report } from '@holobiont/scientist';
import { z } from 'zod';

export { CLOSED } from './codes';

/** Longest message a keeper can send, in bytes. Real ones are a small fraction of this. */
export const MAX_MESSAGE_BYTES = 1024;

const place = z.strictObject({ x: z.int().min(-2000).max(2000), y: z.int().min(-2000).max(2000) });
const code = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

/** What a hand can be doing. It is sent when it changes, and the server reads it once a beat. */
const coastHand = z.strictObject({ kind: z.literal('beam'), aim: place, mode: z.enum(['narrow', 'broad']) });
const reefHand = z.strictObject({ kind: z.literal('current'), from: place, to: place });

/** The sky's hand has nothing to say but that it is down. */
const skyHand = z.strictObject({ kind: z.literal('burn') });

const leaning = z.int().min(-tideFamily.leaf.roll.leanMost).max(tideFamily.leaf.roll.leanMost);
const leafHand = z.strictObject({ kind: z.literal('lean'), x: leaning, y: leaning });

const townHand = z.enum([...NAMES.coast, ...NAMES.reef]);
const townDeeds = [
  z.strictObject({
    kind: z.literal('assign'),
    hand: townHand,
    job: z.enum(JOBS),
  }),
  z.strictObject({ kind: z.literal('start-tool') }),
  z.strictObject({ kind: z.literal('agree'), offer: z.string().regex(/^[a-z0-9-]{1,32}$/) }),
] as const;

/** What a button can do. Each press has its own id, so sending it twice does it once. */
const coastDeed = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.enum([
      'water-terraces',
      'wash-lens',
      'send-scout',
      'fell-willow',
      'salvage-pier',
      'mend-ferry',
      'plant-reeds',
    ]),
  }),
  z.strictObject({ kind: z.literal('repair'), district: z.enum(['quay', 'lofts', 'terraces']) }),
  ...townDeeds,
]);
const reefDeed = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('open-reserve'), home: z.enum(['nursery', 'hall']) }),
  z.strictObject({ kind: z.enum(['send-diver', 'empty-trap']) }),
  z.strictObject({ kind: z.literal('set-trap'), bed: z.enum(['west', 'east']) }),
  ...townDeeds,
]);

const skyDeed = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('drop-water') }),
  z.strictObject({ kind: z.literal('part-clouds'), side: z.enum(['west', 'east']) }),
]);

const leafDeed = z.discriminatedUnion('kind', [z.strictObject({ kind: z.literal('curl') })]);

const legacyChoice = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('tool') }),
  z.strictObject({ kind: z.literal('craft'), hand: townHand, job: z.enum(JOBS) }),
]);
export type LegacyChoice = z.infer<typeof legacyChoice>;

export const HELLO = z.strictObject({ type: z.literal('hello'), seat: code });

const experiment = z.enum(['dark', 'signal']);
const notebookOrder = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.enum(['accept', 'dismiss']), experiment }),
  z.strictObject({ kind: z.literal('strike'), test: z.int().min(1), struck: z.boolean() }),
  z.strictObject({ kind: z.literal('watch'), on: z.boolean() }),
  z.strictObject({ kind: z.literal('forget') }),
]);
export type NotebookOrder = z.infer<typeof notebookOrder>;

const from = <Hand extends z.ZodType, Deed extends z.ZodType>(hand: Hand, deed: Deed) =>
  z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('hand'), hand: hand.nullable() }),
    z.strictObject({
      type: z.literal('deed'),
      id: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
      /** The beat the keeper was looking at when they pressed. */
      beat: z.int().min(0),
      deed,
    }),
    z.strictObject({ type: z.literal('leave') }),
    /** What this keeper tells their own scientist. It can suggest things to them and can do nothing else. */
    z.strictObject({ type: z.literal('notebook'), order: notebookOrder }),
    /** Asks to be shown everything that passed. It needs both keepers to ask. */
    z.strictObject({ type: z.literal('reveal') }),
    /** Starts or stops letting another game feel what this world sends out. */
    z.strictObject({ type: z.literal('feed'), on: z.boolean() }),
    /** After the reveal: asks to keep two worlds side by side for another season, and says what to hand on. */
    z.strictObject({ type: z.literal('again'), legacy: legacyChoice.nullable() }),
  ]);
/** Everything a keeper may send, which depends on which world is theirs. */
export const FROM_KEEPER = {
  coast: from(coastHand, coastDeed),
  reef: from(reefHand, reefDeed),
  sky: from(skyHand, skyDeed),
  leaf: from(leafHand, leafDeed),
} as const;

export type CoastHand = z.infer<typeof coastHand>;
export type ReefHand = z.infer<typeof reefHand>;
export type SkyHand = z.infer<typeof skyHand>;
export type LeafHand = z.infer<typeof leafHand>;
export type LeafDeed = z.infer<typeof leafDeed>;
export type SkyDeed = z.infer<typeof skyDeed>;
export type CoastDeed = z.infer<typeof coastDeed>;
export type ReefDeed = z.infer<typeof reefDeed>;
export type FromKeeper = z.infer<(typeof FROM_KEEPER)[Side]>;

/** The answer to a deed. Stale means it was decided too long ago to still be what the keeper wants. */
export type DeedOutcome = Outcome<Refusal | ReefRefusal | SkyRefusal | LeafRefusal | 'stale'>;

export type ToKeeper =
  | {
      readonly type: 'welcome';
      readonly side: Side;
      readonly beat: number;
      /** Whether this world still shares its weather. */
      readonly sharing: boolean;
      /** Which other worlds here are kept by machines. Empty when everybody else is a person. */
      readonly machines: readonly Side[];
      readonly world: CoastView | ReefView | SkyView | LeafView;
    }
  | {
      readonly type: 'beat';
      /** Counts up by one. A jump means this keeper was away. */
      readonly beat: number;
      readonly world: CoastView | ReefView | SkyView | LeafView;
      readonly events: readonly (CoastEvent | ReefEvent | SkyEvent | LeafEvent)[];
      readonly outcomes: readonly DeedOutcome[];
    }
  | { readonly type: 'outcome'; readonly outcome: DeedOutcome }
  /** A keeper's own notebook, sent to them alone when it has something new to say. Null while it is turned off. */
  | { readonly type: 'notebook'; readonly report: Report | null }
  | { readonly type: 'asked' }
  /** This keeper has asked for another season. Nothing is said about the other. */
  | { readonly type: 'waiting' }
  /** The code another game needs to feel this world's weather, or null once that has stopped. */
  | { readonly type: 'feed'; readonly code: string | null }
  /** Both asked. The same seat now opens a new pair of worlds. */
  | { readonly type: 'renewed' }
  | { readonly type: 'revealed'; readonly reveal: Reveal }
  | { readonly type: 'left' };

/** The field guide in use, and where it was read. */
export interface GuideReply {
  readonly guide: Guide;
  /** `connector` was read through the host's GitHub connector, and `saved` is the last one that was. */
  readonly source: 'connector' | 'saved' | 'packed';
  /** Git's own fingerprint of the file that was read, or null for the packed one. */
  readonly revision: string | null;
  readonly readAt: string | null;
}

export const OPEN_REQUEST = z.strictObject({
  side: z.enum(SIDES),
  consent: z.literal(true),
  /** Who keeps the other side. People, by invite, unless somebody has asked for a machine by name. */
  beside: z.enum(['people', 'machine']).default('people'),
});
export const JOIN_REQUEST = z.strictObject({ invite: code, consent: z.literal(true) });
/** How many pairs are open, said roughly enough that nobody can tell when one person comes or goes. */
export type Band = 'none' | 'under ten' | 'under a hundred' | 'a hundred or more';
/** The worlds kept only by machines. */
export interface ColonyReply {
  readonly crossed: number;
  readonly worlds: readonly {
    readonly side: Side;
    readonly nights: number;
    readonly homes: number;
    readonly lit: number;
  }[];
}
/** The three kinds of place there are. Every pair belongs to one, for good. */
export interface RegionsReply {
  readonly people: Band;
  readonly besideMachines: Band;
  readonly machinesOnly: ColonyReply;
}

/** `invite` is only there for whoever opened the pair. */
export interface SeatReply {
  readonly seat: string;
  readonly side: Side;
  readonly invite?: string;
  /** One more invite for each world still empty, and only for whoever opened this one. */
  readonly also?: readonly { readonly side: Side; readonly invite: string }[];
}
