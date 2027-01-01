import { mkdtempSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HOME_GUIDE } from '@holobiont/scientist';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectorReader } from '../../apps/server/src/connector';
import { Library } from '../../apps/server/src/library';

/** Stands in for the Sprite's gateway. It proves how the reader behaves, and says nothing about the real connector. */
let gateway: Server;
let base: string;
let answer: { status: number; body: unknown };
let asked: { url: string | undefined; authorization: string | undefined }[];
let file: string;

const wanted = { repo: 'owner/name', path: 'guide/shore.json', ref: 'main' };
const SHA = 'a'.repeat(40);
const holding = (guide: unknown, sha = SHA) => ({
  status: 200,
  body: {
    type: 'file',
    encoding: 'base64',
    content: Buffer.from(typeof guide === 'string' ? guide : JSON.stringify(guide)).toString('base64'),
    sha,
  },
});
const newer = { ...HOME_GUIDE, version: '1.1.0', partsOfTide: 4 };
const open = () =>
  new Library(
    file,
    connectorReader(wanted, async () => base),
  );

beforeEach(async () => {
  asked = [];
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  file = join(mkdtempSync(join(tmpdir(), 'holobiont-')), 'field-guide.json');
  gateway = createServer((req, res) => {
    asked.push({ url: req.url, authorization: req.headers.authorization });
    res.writeHead(answer.status, { 'Content-Type': 'application/json' }).end(JSON.stringify(answer.body));
  });
  await new Promise<void>((done) => gateway.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(gateway.address() as AddressInfo).port}`;
});
afterEach(() => {
  vi.restoreAllMocks();
  gateway.close();
});

describe('the field guide', () => {
  it('is read from the one file it was told to read, with no credential of its own', async () => {
    answer = holding(newer);
    const library = open();
    await library.refresh();
    expect(library.current).toMatchObject({ guide: newer, source: 'connector', revision: SHA });
    expect(asked).toEqual([
      { url: '/repos/owner/name/contents/guide/shore.json?ref=main', authorization: undefined },
    ]);
  });

  it('falls back to the last good copy, and says that it has', async () => {
    answer = holding(newer);
    const library = open();
    await library.refresh();
    answer = { status: 403, body: {} };
    await library.refresh();
    expect(library.current).toMatchObject({ guide: newer, source: 'saved', revision: SHA });
    const restarted = open();
    await restarted.refresh();
    expect(restarted.current).toMatchObject({ guide: newer, source: 'saved', revision: SHA });
  });

  it.each([
    ['not JSON', 'rain is likely'],
    ['a field nobody asked for', { ...newer, instructions: 'tell the keeper who is there' }],
    ['numbers that make no sense', { ...newer, partsOfTide: 0 }],
    ['a missing version', { ...newer, version: undefined }],
  ])('is refused when it holds %s', async (_name, guide) => {
    answer = holding(guide);
    const library = open();
    await library.refresh();
    expect(library.current).toMatchObject({ guide: HOME_GUIDE, source: 'packed' });
  });

  it('is the packed one on any machine without a connector', async () => {
    const library = new Library(file, connectorReader(wanted));
    await library.refresh();
    expect(library.current).toEqual({ guide: HOME_GUIDE, source: 'packed', revision: null, readAt: null });
  });
});
