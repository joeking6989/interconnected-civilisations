export interface ServerConfig {
  readonly mode: 'development' | 'production';
  readonly host: string;
  readonly port: number;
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
  return { mode, host, port };
}
