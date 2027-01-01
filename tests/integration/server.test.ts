import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createApp, type App } from '../../apps/server/src/app';
import { Library } from '../../apps/server/src/library';
import { Store } from '../../apps/server/src/store';

let app: App;
let store: Store;
let port: number;

beforeAll(async () => {
  const dir = await mkdtemp(join(tmpdir(), 'holobiont-'));
  await mkdir(join(dir, 'client'));
  await writeFile(join(dir, 'client', 'index.html'), '<h1>ok</h1>');
  await writeFile(join(dir, 'secret.txt'), 'secret');
  store = new Store(':memory:');
  const library = new Library('unused', async () => null);
  const build = { version: '1.2.3', sha: 'abc' };
  app = createApp({ clientDir: join(dir, 'client'), build, store, library, beatMs: 500 });
  await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done));
  port = (app.server.address() as AddressInfo).port;
});
afterAll(() => {
  app.close();
  store.close();
});

// fetch() tidies ".." away before sending, so use a raw request to test traversal.
const raw = (path: string, method = 'GET') =>
  new Promise<{ status: number; body: string }>((done, fail) => {
    request({ host: '127.0.0.1', port, path, method }, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => done({ status: res.statusCode ?? 0, body }));
    })
      .on('error', fail)
      .end();
  });

it('reports the real build on /health', async () => {
  const res = await raw('/health');
  expect(JSON.parse(res.body)).toEqual({ status: 'ok', version: '1.2.3', sha: 'abc' });
});
it('says it is ready without saying what it holds', async () => {
  expect(await raw('/ready')).toEqual({ status: 200, body: '{"ready":true}' });
});
it('serves the client', async () => {
  expect(await raw('/')).toEqual({ status: 200, body: '<h1>ok</h1>' });
});
it.each(['/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/missing.js'])(
  'refuses %s',
  async (path) => {
    const res = await raw(path);
    expect(res.status).toBe(404);
    expect(res.body).not.toContain('secret');
  },
);
it('refuses malformed paths and writes', async () => {
  expect((await raw('/%zz')).status).toBe(400);
  expect((await raw('/health', 'POST')).status).toBe(405);
});
