export interface ServerConfig {
  readonly mode: 'development' | 'production';
  readonly host: string;
  readonly port: number;
  /** Where shared worlds are kept. */
  readonly dataFile: string;
  /** The one file the agent may read through the GitHub connector. */
  readonly guide: { readonly repo: string; readonly path: string; readonly ref: string };
}

/** Reads settings from the environment. Throws on anything malformed, so a bad deploy never starts. */
export function readConfig(env: Record<string, string | undefined>): ServerConfig {
  const mode = env.APP_MODE ?? 'development';
  if (mode !== 'development' && mode !== 'production') {
    throw new Error(`APP_MODE must be "development" or "production", got "${mode}"`);
  }
  // Loopback unless a host is set, so running locally never exposes the game by accident.
  const host = env.HOST ?? '127.0.0.1';
  if (!/^[A-Za-z0-9.:-]+$/.test(host)) throw new Error(`HOST is not a valid address: "${host}"`);

  const rawPort = env.PORT ?? '8787';
  const port = Number(rawPort);
  if (!/^\d+$/.test(rawPort) || port < 1 || port > 65535) {
    throw new Error(`PORT must be a whole number from 1 to 65535, got "${rawPort}"`);
  }
  const dataFile = env.DATA_FILE ?? 'data/holobiont.sqlite';
  if (dataFile.trim() === '') throw new Error('DATA_FILE must name a file');
  const guide = {
    repo: env.GUIDE_REPO ?? 'joeking6989/interconnected-civilisations',
    path: env.GUIDE_PATH ?? 'packages/scientist/guide/local-ecology.json',
    ref: env.GUIDE_REF ?? 'main',
  };
  if (!/^[\w.-]+\/[\w.-]+$/.test(guide.repo)) throw new Error('GUIDE_REPO must look like owner/name');
  for (const name of ['path', 'ref'] as const) {
    if (!/^[\w./-]+$/.test(guide[name]) || guide[name].includes('..')) {
      throw new Error(`GUIDE_${name.toUpperCase()} is not valid`);
    }
  }
  return { mode, host, port, dataFile, guide };
}
