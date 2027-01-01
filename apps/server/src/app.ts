import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import {
  JOIN_REQUEST,
  OPEN_REQUEST,
  type Band,
  type RegionsReply,
  type SeatReply,
} from '@holobiont/protocol';
import { Colony } from './colony';
import { Feeds } from './feeds';
import type { Library } from './library';
import { Limits } from './limit';
import { isOwnSite, Play } from './play';
import type { Store } from './store';

export interface BuildInfo {
  readonly version: string;
  readonly sha: string;
}

export interface AppOptions {
  readonly clientDir: string;
  readonly build: BuildInfo;
  readonly store: Store;
  readonly beatMs: number;
  readonly library: Pick<Library, 'current'>;
  /** Most pairs kept at once. Beyond this, opening another is refused. */
  readonly mostPairs?: number;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'",
};

/** For the effects feed alone. It carries no cookies, so the code in the request is all that matters. */
const ANY_SITE = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization',
  'Access-Control-Allow-Methods': 'GET',
};

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

/** Reads a small JSON body, or undefined if it is too big, malformed or not JSON at all. */
async function readJson(req: IncomingMessage): Promise<unknown> {
  if (!req.headers['content-type']?.startsWith('application/json')) return undefined;
  let body = '';
  for await (const chunk of req) {
    body += String(chunk);
    if (body.length > 1024) return undefined;
  }
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

const band = (pairs: number): Band =>
  pairs === 0 ? 'none' : pairs < 10 ? 'under ten' : pairs < 100 ? 'under a hundred' : 'a hundred or more';

/** Closes the seats as well as the server, so nothing is left ticking. */
export interface App {
  readonly server: Server;
  close(): void;
}

export function createApp({ clientDir, build, store, beatMs, library, mostPairs = 500 }: AppOptions): App {
  const feeds = new Feeds(store);
  const play = new Play(store, beatMs, mostPairs * 2, () => library.current.guide, feeds);
  const readers = new Limits(30, 2);
  const limits = new Limits(20, 0.2);
  const colony = new Colony('colony', beatMs);
  const regions = (): RegionsReply => {
    const { people, besideMachines } = store.regions;
    return { people: band(people), besideMachines: band(besideMachines), machinesOnly: colony.look() };
  };
  const root = normalize(clientDir + sep);
  const server = createServer((req, res) => {
    void handle().catch(() => {
      if (!res.headersSent) sendJson(res, 500, { error: 'internal' });
      else res.destroy();
    });

    async function handle(): Promise<void> {
      if (req.method === 'POST' && (req.url === '/api/pairs' || req.url === '/api/join')) {
        return openSeat(req, res, req.url);
      }
      if (req.method === 'OPTIONS' && req.url?.startsWith('/api/effects')) {
        res.writeHead(204, { ...SECURITY_HEADERS, ...ANY_SITE });
        return void res.end();
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'method' });
      let path: string;
      try {
        path = decodeURIComponent(new URL(req.url ?? '/', 'http://local').pathname);
      } catch {
        return sendJson(res, 400, { error: 'path' });
      }
      if (path === '/health') return sendJson(res, 200, { status: 'ok', ...build });
      if (path === '/api/effects' || path === '/api/effects/key') return sendEffects(req, res, path);
      if (path === '/api/regions') return sendJson(res, 200, regions());
      if (path === '/api/guide') return sendJson(res, 200, library.current);
      if (path === '/ready') {
        const { healthy } = store;
        return sendJson(res, healthy ? 200 : 503, { ready: healthy });
      }

      const file = join(root, path === '/' ? 'index.html' : path);
      if (path.includes('\0') || !file.startsWith(root)) return sendJson(res, 404, { error: 'not found' });
      // The build leaves a squeezed copy beside anything worth squeezing.
      const squeezed =
        /\bgzip\b/.test(req.headers['accept-encoding'] ?? '') &&
        (await stat(`${file}.gz`).catch(() => undefined))?.isFile();
      const sent = squeezed ? `${file}.gz` : file;
      const info = await stat(sent).catch(() => undefined);
      if (!info?.isFile()) return sendJson(res, 404, { error: 'not found' });

      res.writeHead(200, {
        ...SECURITY_HEADERS,
        'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
        'Content-Length': info.size,
        Vary: 'Accept-Encoding',
        ...(squeezed && { 'Content-Encoding': 'gzip' }),
        // Vite puts a content hash in every asset name, so those can be cached for good.
        'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      });
      if (req.method === 'HEAD') res.end();
      else
        createReadStream(sent)
          .on('error', () => res.destroy())
          .pipe(res);
    }
  });
  play.attach(server);
  return {
    server,
    close() {
      play.close();
      colony.stop();
      server.close();
    },
  };

  /** The only part of the server other sites may read. It needs a code that a keeper chose to hand over. */
  async function sendEffects(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
    for (const [name, value] of Object.entries(ANY_SITE)) res.setHeader(name, value);
    if (!readers.take(req.socket.remoteAddress ?? '')) return sendJson(res, 429, { error: 'too many' });
    if (path === '/api/effects/key') return sendJson(res, 200, { key: await feeds.key() });
    const code = /^Bearer ([\w-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
    const effects = code ? await feeds.collect(code) : null;
    return effects ? sendJson(res, 200, { effects }) : sendJson(res, 404, { error: 'feed' });
  }

  async function openSeat(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
    if (!isOwnSite(req)) return sendJson(res, 403, { error: 'origin' });
    if (!limits.take(req.socket.remoteAddress ?? '')) return sendJson(res, 429, { error: 'too many' });
    const body = await readJson(req);
    if (path === '/api/join') {
      const wanted = JOIN_REQUEST.safeParse(body);
      if (!wanted.success) return sendJson(res, 400, { error: 'request' });
      const joined = store.join(wanted.data.invite);
      return joined
        ? sendJson(res, 201, joined satisfies SeatReply)
        : sendJson(res, 410, { error: 'invite' });
    }
    const wanted = OPEN_REQUEST.safeParse(body);
    if (!wanted.success) return sendJson(res, 400, { error: 'request' });
    if (store.pairs >= mostPairs) return sendJson(res, 503, { error: 'full' });
    const { side, beside } = wanted.data;
    if (beside === 'machine')
      return sendJson(res, 201, { ...store.openBeside(side), side } satisfies SeatReply);
    return sendJson(res, 201, { ...store.open(side), side } satisfies SeatReply);
  }
}
