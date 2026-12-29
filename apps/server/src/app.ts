import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, type Server, type ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';

export interface BuildInfo {
  readonly version: string;
  readonly sha: string;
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

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

export function createApp(clientDir: string, build: BuildInfo): Server {
  const root = normalize(clientDir + sep);
  return createServer((req, res) => {
    void handle().catch(() => {
      if (!res.headersSent) sendJson(res, 500, { error: 'internal' });
      else res.destroy();
    });

    async function handle(): Promise<void> {
      if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'method' });
      let path: string;
      try {
        path = decodeURIComponent(new URL(req.url ?? '/', 'http://local').pathname);
      } catch {
        return sendJson(res, 400, { error: 'path' });
      }
      if (path === '/health') return sendJson(res, 200, { status: 'ok', ...build });

      const file = join(root, path === '/' ? 'index.html' : path);
      if (path.includes('\0') || !file.startsWith(root)) return sendJson(res, 404, { error: 'not found' });
      const info = await stat(file).catch(() => undefined);
      if (!info?.isFile()) return sendJson(res, 404, { error: 'not found' });

      res.writeHead(200, {
        ...SECURITY_HEADERS,
        'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
        'Content-Length': info.size,
        // Vite puts a content hash in every asset name, so those can be cached for good.
        'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      });
      if (req.method === 'HEAD') res.end();
      else
        createReadStream(file)
          .on('error', () => res.destroy())
          .pipe(res);
    }
  });
}
