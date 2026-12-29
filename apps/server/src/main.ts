import { fileURLToPath } from 'node:url';
import { createApp, type BuildInfo } from './app';
import { readConfig } from './config';

declare const __BUILD__: BuildInfo;

try {
  const config = readConfig(process.env);
  const app = createApp(fileURLToPath(new URL('../client', import.meta.url)), __BUILD__);
  app.on('error', (error) => {
    console.error(`Could not start: ${error.message}`);
    process.exit(1);
  });
  app.listen(config.port, config.host, () => {
    console.log(`Holobiont ${__BUILD__.sha.slice(0, 7)} on http://${config.host}:${config.port}`);
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => app.close());
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
