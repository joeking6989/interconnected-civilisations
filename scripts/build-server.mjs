import { build } from 'esbuild';
import { buildInfo } from './build-info.mjs';

await build({
  entryPoints: ['apps/server/src/main.ts'],
  outfile: 'dist/server/main.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // The WebSocket library is CommonJS and asks for Node's own modules with require.
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  define: { __BUILD__: JSON.stringify(buildInfo()) },
});
