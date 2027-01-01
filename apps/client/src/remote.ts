import type { Reveal } from '@holobiont/reveal';
import { readGuide, type Guide } from '@holobiont/scientist';
import type { FromKeeper, GuideReply, RegionsReply, SeatReply, ToKeeper } from '@holobiont/protocol';
import { CLOSED } from '@holobiont/protocol/codes';
import { tideFamily } from '@holobiont/rules';
import { SIDES, type Legacy, type Side } from '@holobiont/simulation';
import type { Host } from './host';
import type { Notebook, RemoteAgent } from './notebook';
import type { Session, WorldEvent, WorldState } from './session';

const KEY = 'holobiont.seat';
const RETRY_MS = [500, 1000, 2000, 4000, 8000];
/** How often to speak up with nothing new to say. The server takes four quiet seconds to mean nobody is there. */
const STILL_HERE_MS = 1200;
/** A moving finger is reported at most this often. The world only reads it once a beat. */
const HAND_MS = 50;

export type Seat = Pick<SeatReply, 'seat' | 'side'>;

export function savedSeat(): Seat | null {
  try {
    const { seat, side } = JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? {};
    return typeof seat === 'string' && SIDES.includes(side) ? { seat, side } : null;
  } catch {
    return null;
  }
}

function saveSeat(seat: Seat | null): void {
  try {
    if (seat) localStorage.setItem(KEY, JSON.stringify({ seat: seat.seat, side: seat.side }));
    else localStorage.removeItem(KEY);
  } catch {
    // The seat still works until this page is closed.
  }
}

/** Whether this page came from a server that can share worlds. A copy of the page on its own cannot. */
export async function canShare(): Promise<boolean> {
  try {
    const reply = await fetch('ready', { headers: { accept: 'application/json' } });
    return reply.ok && (await reply.json()).ready === true;
  } catch {
    return false;
  }
}

/** The field guide the server's scientists are using, so the one on this device can work from the same one. */
export async function currentGuide(): Promise<Guide | null> {
  try {
    const reply = await fetch('api/guide', { headers: { accept: 'application/json' } });
    return reply.ok ? readGuide(JSON.stringify(((await reply.json()) as GuideReply).guide)) : null;
  } catch {
    return null;
  }
}

/** What the worlds without any people in them are doing, and roughly how many others there are. */
export async function readRegions(): Promise<RegionsReply | null> {
  const reply = await fetch('api/regions', { headers: { accept: 'application/json' } }).catch(() => null);
  return reply?.ok ? ((await reply.json()) as RegionsReply) : null;
}

async function ask(path: string, body: object): Promise<SeatReply | null> {
  const headers = { 'Content-Type': 'application/json' };
  const reply = await fetch(path, { method: 'POST', headers, body: JSON.stringify(body) }).catch(() => null);
  if (!reply?.ok) return null;
  const seat = (await reply.json()) as SeatReply;
  saveSeat(seat);
  return seat;
}
export const openPair = (side: Side) => ask('api/pairs', { side, consent: true });
/** Opens a world beside one that a machine keeps. */
export const openBeside = (side: Side) => ask('api/pairs', { side, consent: true, beside: 'machine' });
export const joinPair = (invite: string) => ask('api/join', { invite, consent: true });

type Deed = Extract<FromKeeper, { type: 'deed' }>;

/** What can go wrong, or right, with a connection. */
export interface Line {
  /** Some other world here is kept by a machine. Said every time, before anything else happens. */
  beside(machines: readonly Side[]): void;
  /** The server moved on while this keeper was out of reach. */
  resumed(missed: number): void;
  lost(): void;
  /** Sharing has ended because this keeper asked for it. */
  left(): void;
  /** This keeper has asked for the reveal. The other has not, or not yet. */
  asked(): void;
  /** The code for another game to feel this world's weather, or null now that it can't. */
  feed(code: string | null): void;
  /** This keeper has asked for another season. */
  waiting(): void;
  /** Both asked for one, and it is starting. */
  renewed(): void;
  /** Both keepers asked, so both are shown everything. */
  revealed(reveal: Reveal): void;
  /** There is no point trying again. */
  over(why: 'gone' | 'elsewhere'): void;
}

/** One world kept by the server. The server holds the only real copy. This sends hands and presses, and shows beats. */
export class RemoteHost implements Host {
  private socket: WebSocket | null = null;
  private beat = -1;
  private tries = 0;
  private retry = 0;
  private quiet = 0;
  private shown = 'null';
  private stopped = false;
  /** Another game was given a code on this visit. */
  feeding = false;
  /** This keeper's scientist, which runs beside their world on the server. */
  private readonly agent: RemoteAgent = {
    report: null,
    order: (order) => this.send({ type: 'notebook', order }),
  };
  /** Sent but not answered. Each keeps its id, so sending it again cannot do it twice. */
  private readonly waiting = new Map<string, Deed>();

  constructor(
    private readonly seat: Seat,
    private readonly session: Session,
    private readonly line: Line,
    private readonly notebook: Notebook,
  ) {
    notebook.follow(this.agent);
    this.connect();
    document.addEventListener('visibilitychange', this.look);
  }

  /** Phones freeze hidden pages without warning, so step away cleanly and let the world shelter. */
  private readonly look = (): void => {
    if (document.hidden) this.socket?.close(1000);
    else if (!this.socket) this.connect();
  };

  private connect(): void {
    clearTimeout(this.retry);
    const address = new URL('api/play', location.href);
    address.protocol = address.protocol === 'https:' ? 'wss:' : 'ws:';
    address.hash = address.search = '';
    const socket = (this.socket = new WebSocket(address));
    socket.onopen = () => socket.send(JSON.stringify({ type: 'hello', seat: this.seat.seat }));
    socket.onmessage = ({ data }) => this.hear(JSON.parse(String(data)) as ToKeeper);
    socket.onclose = ({ code }) => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.session.drop();
      if (this.stopped) return;
      if (code === CLOSED.seat) {
        saveSeat(null);
        return this.finish('gone');
      }
      if (code === CLOSED.replaced) return this.finish('elsewhere');
      if (document.hidden) return;
      if (code === CLOSED.renewed) return this.connect();
      if (this.tries === 0) this.line.lost();
      this.retry = window.setTimeout(() => this.connect(), RETRY_MS[Math.min(this.tries++, 4)]);
    };
  }

  private finish(why: 'gone' | 'elsewhere'): void {
    this.stop();
    this.line.over(why);
  }

  private hear(message: ToKeeper): void {
    const { session } = this;
    switch (message.type) {
      case 'welcome': {
        if (message.machines.length > 0) this.line.beside(message.machines);
        const missed = this.beat < 0 ? 0 : message.beat - this.beat;
        // A lower beat means the seat now opens a newer pair of worlds.
        if (this.beat < 0 || missed !== 0) session.reset(message.world as WorldState);
        if (missed < 0) this.line.renewed();
        else if (this.tries > 0 || missed > 0) this.line.resumed(missed);
        this.tries = 0;
        this.beat = message.beat;
        this.shown = 'null';
        for (const deed of this.waiting.values()) this.send(deed);
        return;
      }
      case 'beat': {
        this.beat = message.beat;
        session.elapsed = 0;
        for (const { id } of message.outcomes) this.waiting.delete(id);
        const refused = message.outcomes.flatMap(({ reason }) => (reason ? [reason] : []));
        session.land(message.world as WorldState, message.events as readonly WorldEvent[], refused);
        return;
      }
      case 'outcome':
        this.waiting.delete(message.outcome.id);
        session.listener?.hear([], message.outcome.reason ? [message.outcome.reason] : []);
        return;
      case 'notebook':
        this.agent.report = message.report;
        return this.notebook.refresh();
      case 'asked':
        return this.line.asked();
      case 'feed':
        this.feeding = message.code !== null;
        return this.line.feed(message.code);
      case 'waiting':
        return this.line.waiting();
      case 'renewed':
        this.beat = -1;
        this.waiting.clear();
        return this.line.renewed();
      case 'revealed':
        return this.line.revealed(message.reveal);
      case 'left':
        this.line.left();
    }
  }

  private send(message: FromKeeper): void {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    this.socket.send(JSON.stringify(message));
    this.quiet = 0;
  }

  advance(milliseconds: number): void {
    const { session } = this;
    session.elapsed = Math.min(session.elapsed + milliseconds, tideFamily.beatMs);
    this.quiet += milliseconds;
    if (this.beat < 0) return;
    for (const deed of session.takeQueued() as Deed['deed'][]) {
      const message = { type: 'deed', id: crypto.randomUUID(), beat: this.beat, deed } as Deed;
      this.waiting.set(message.id, message);
      this.send(message);
    }
    const hand = session.grip as Extract<FromKeeper, { type: 'hand' }>['hand'];
    const shown = JSON.stringify(hand);
    const news = shown !== this.shown && (hand === null || this.shown === 'null' || this.quiet >= HAND_MS);
    if (!news && this.quiet < STILL_HERE_MS) return;
    this.shown = shown;
    this.send({ type: 'hand', hand } as FromKeeper);
  }

  /** Stops the weather passing between this world and the other one, for good. */
  leave(): void {
    this.send({ type: 'leave' });
  }

  /** Asks to be shown what passed. It happens only if the other keeper asks too. */
  askForReveal(): void {
    this.send({ type: 'reveal' });
  }

  /** Lets another game feel what this world sends out, or stops it. */
  setFeed(on: boolean): void {
    this.send({ type: 'feed', on });
  }

  /** Asks for another season with the same keeper, once the reveal is done. */
  askForAnother(legacy: Legacy | null): void {
    if (legacy?.kind === 'craft') {
      const { kind, hand, job } = legacy;
      return this.send({ type: 'again', legacy: { kind, hand, job } } as FromKeeper);
    }
    this.send({ type: 'again', legacy: legacy && { kind: 'tool' } });
  }

  stop(): void {
    this.stopped = true;
    this.notebook.follow(null);
    clearTimeout(this.retry);
    document.removeEventListener('visibilitychange', this.look);
    this.socket?.close(1000);
  }
}
