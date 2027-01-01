import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { z } from 'zod';
import type { ServerConfig } from './config';
import type { GuideReader } from './library';

const run = promisify(execFile);
const TIMEOUT_MS = 10_000;
/** A real guide is well under a kilobyte. */
const MOST_BYTES = 16 * 1024;

const FOUND = z.object({
  match: z.literal('connected'),
  connector: z.object({ gateway_base_url: z.url({ protocol: /^https?$/ }) }),
});
const FILE = z.object({
  type: z.literal('file'),
  encoding: z.literal('base64'),
  content: z.string().max(MOST_BYTES * 2),
  sha: z.string().regex(/^[0-9a-f]{40,64}$/),
});

/** Asks the Sprite for its GitHub connector. Anywhere else the command does not exist, and there is none. */
async function findGateway(): Promise<string | null> {
  const { stdout } = await run('sprite-env', ['connectors', 'find', 'github'], { timeout: TIMEOUT_MS });
  const found = FOUND.safeParse(JSON.parse(stdout));
  return found.success ? found.data.connector.gateway_base_url.replace(/\/+$/, '') : null;
}

/**
 * Reads one named file, at one named ref, through the Sprite's GitHub connector. The gateway adds the credential, so
 * this program never holds one. What comes back is text from outside, and the library checks it before using it.
 * https://docs.fly.io/sprites/sprites-2/connectors
 */
export function connectorReader(
  { repo, path, ref }: ServerConfig['guide'],
  gateway: () => Promise<string | null> = findGateway,
): GuideReader {
  return async () => {
    const base = await gateway();
    if (!base) return null;
    const reply = await fetch(`${base}/repos/${repo}/contents/${path}?ref=${encodeURIComponent(ref)}`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'holobiont' },
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!reply.ok) {
      console.error(`The GitHub connector answered ${reply.status}.`);
      return null;
    }
    const file = FILE.safeParse(await reply.json());
    if (!file.success) return null;
    return { text: Buffer.from(file.data.content, 'base64').toString('utf8'), revision: file.data.sha };
  };
}
