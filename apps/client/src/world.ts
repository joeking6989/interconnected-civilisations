import type { Side } from '@holobiont/simulation';
import type { Cue } from './audio';
import type { Card } from './coach';
import type { SoloHost } from './host';
import type { Notebook } from './notebook';
import type { Readout } from './readout';
import type { Guide } from './scene/guide';
import type { Stage } from './scene/screen';
import type { Session, WorldEvent } from './session';
import type { TownDesk } from './town';

/** Everything one world has to supply. The page, the coach and the sound treat both worlds the same. */
export interface World {
  readonly side: Side;
  readonly session: Session;
  readonly solo: SoloHost;
  readonly stage: Stage;
  readonly script: Script;
  /** This keeper's own scientist. The other world never sees it. */
  readonly notebook: Notebook;
  /** The town's own affairs, or null while the lessons are still on. */
  readonly desk: TownDesk | null;
  draw(guide: Guide | null, milliseconds: number): void;
  readout(guide: Guide | null): Readout;
  /** One line about something that just happened, or null if the picture says enough. */
  news(event: WorldEvent): string | null;
  /** Why a button did nothing. */
  refusal(reason: string): string | undefined;
  /** Something worth saying about what the hand is trying to do. */
  hint(): string | null;
  sound(): Ambience;
  cue(event: WorldEvent): Cue | null;
}

/** How loud each continuous sound should be, from 0 to 1. */
export interface Ambience {
  readonly rain: number;
  readonly hum: number;
  readonly under: boolean;
}

/** The words that teach one world. */
export interface Script {
  lesson(lead?: string): Card;
  fullTides(lead?: string): Card;
  /** The card for a tide that has just ended, given its report. */
  report(event: WorldEvent): Card;
  /** Said when a lesson ends. Null if that tide was not a lesson. */
  verdict(event: WorldEvent): { readonly passed: boolean; readonly lead: string } | null;
  /** The first time something goes wrong, the game stops to explain it. */
  mishap(event: WorldEvent): Card | null;
  /** The player has run out of what a lesson needs and has to start it again. */
  stuck(): Card | null;
  /** What to point at during the first lesson. */
  guide(): Guide | null;
}
