import { fileURLToPath } from 'node:url';
import { tideFamily } from '@holobiont/rules';
import { createApp, type BuildInfo } from './app';
import { readConfig } from './config';
import { Store } from './store';

declare const __BUILD__: BuildInfo;

try {
  const config = readConfig(process.env);
  const store = new Store(config.dataFile);
  store.sweep();
  setInterval(() => store.sweep(), 60 * 60 * 1000).unref();
  const app = createApp({
    clientDir: fileURLToPath(new URL('../client', import.meta.url)),
    build: __BUILD__,
    store,
    beatMs: tideFamily.beatMs,
  });
  app.server.on('error', (error) => {
    console.error(`Could not start: ${error.message}`);
    process.exit(1);
  });
  app.server.listen(config.port, config.host, () => {
    console.log(`Holobiont ${__BUILD__.sha.slice(0, 7)} on http://${config.host}:${config.port}`);
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      app.server.once('close', () => store.close());
      app.close();
    });
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
