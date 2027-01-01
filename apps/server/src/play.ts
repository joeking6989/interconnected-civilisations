import type { IncomingMessage, Server } from 'node:http';
import { CLOSED, FROM_KEEPER, HELLO, MAX_MESSAGE_BYTES } from '@holobiont/protocol';
import type { Guide } from '@holobiont/scientist';
import { WebSocketServer, type RawData, type WebSocket } from 'ws';
import type { Feeds } from './feeds';
import { Limit } from './limit';
import { Room, type Keeper } from './room';
import type { Seat, Store } from './store';

const HELLO_WITHIN_MS = 5000;

/** A browser always says which site it is on. Only this one may open a seat. */
export function isOwnSite({ headers: { origin, host } }: IncomingMessage): boolean {
  if (origin === undefined) return true;
  return URL.canParse(origin) && new URL(origin).host === host;
}

function read(data: RawData): unknown {
  try {
    return JSON.parse(String(data));
  } catch {
    return undefined;
  }
}

/** Seats keepers at `/api/play`. The seat token travels in the first message, never in an address. */
export class Play {
  private readonly rooms = new Map<string, Room>();
  private readonly sockets = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_MESSAGE_BYTES,
    // One beat looks a lot like the last, so remembering a little of it makes each one several times smaller to send.
    perMessageDeflate: {
      threshold: 256,
      clientNoContextTakeover: true,
      serverMaxWindowBits: 13,
      zlibDeflateOptions: { level: 3, memLevel: 6 },
    },
  });

  constructor(
    private readonly store: Store,
    private readonly beatMs: number,
    private readonly mostSockets: number,
    private readonly guide: () => Guide,
    private readonly feeds: Feeds,
  ) {}

  attach(server: Server): void {
    server.on('upgrade', (request, socket, head) => {
      const welcome =
        request.url === '/api/play' && isOwnSite(request) && this.sockets.clients.size < this.mostSockets;
      if (!welcome) return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      this.sockets.handleUpgrade(request, socket, head, (opened) => this.greet(opened));
    });
  }

  private greet(socket: WebSocket): void {
    const late = setTimeout(() => socket.close(CLOSED.refused, 'no hello'), HELLO_WITHIN_MS);
    // A message that breaks the rules already closes the socket with the reason, and says so here as well.
    socket.on('error', () => {});
    socket.once('close', () => clearTimeout(late));
    socket.once('message', (data) => {
      clearTimeout(late);
      const hello = HELLO.safeParse(read(data));
      const seat = hello.success ? this.store.claim(hello.data.seat) : null;
      if (seat) this.sit(socket, seat);
      else socket.close(hello.success ? CLOSED.seat : CLOSED.refused, 'no such seat');
    });
  }

  private sit(socket: WebSocket, { pair, side }: Seat): void {
    let room = this.rooms.get(pair);
    if (!room) {
      room = new Room(pair, this.store, this.beatMs, this.guide, () => this.rooms.delete(pair), this.feeds);
      this.rooms.set(pair, room);
    }
    const here = room;
    const keeper: Keeper = {
      send: (message) => socket.readyState === socket.OPEN && socket.send(JSON.stringify(message)),
      close: (code, reason) => socket.close(code, reason),
    };
    const limit = new Limit(60, 30);
    socket.on('message', (data) => {
      const message = FROM_KEEPER[side].safeParse(read(data));
      if (message.success && limit.take()) here.hear(side, keeper, message.data);
      else socket.close(CLOSED.refused, 'refused');
    });
    socket.once('close', () => here.part(side, keeper));
    here.join(side, keeper, CLOSED.replaced);
  }

  close(): void {
    for (const room of [...this.rooms.values()]) room.stop();
    for (const socket of this.sockets.clients) socket.close(1001, 'the server is restarting');
    this.sockets.close();
  }
}
