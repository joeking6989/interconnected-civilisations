import { build } from 'esbuild';
import { buildInfo } from './build-info.mjs';

await build({
  entryPoints: ['apps/server/src/main.ts'],
  outfile: 'dist/server/main.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  define: { __BUILD__: JSON.stringify(buildInfo()) },
});
