import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tideFamily } from '@holobiont/rules';
import { createApp, type BuildInfo } from './app';
import { readConfig } from './config';
import { connectorReader } from './connector';
import { Library } from './library';
import { Store } from './store';

declare const __BUILD__: BuildInfo;

try {
  const config = readConfig(process.env);
  const store = new Store(config.dataFile);
  store.sweep();
  setInterval(() => store.sweep(), 60 * 60 * 1000).unref();
  const library = new Library(
    join(dirname(config.dataFile), 'field-guide.json'),
    connectorReader(config.guide),
  );
  void library.refresh();
  setInterval(() => void library.refresh(), 5 * 60 * 1000).unref();
  const app = createApp({
    clientDir: fileURLToPath(new URL('../client', import.meta.url)),
    build: __BUILD__,
    store,
    beatMs: tideFamily.beatMs,
    library,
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
