import { cpSync } from 'node:fs';
import { build } from 'esbuild';
import { buildInfo } from './build-info.mjs';

/** A plain module that any game can import, with nothing else of Holobiont in it. */
await build({
  entryPoints: ['packages/sdk/src/index.ts'],
  outfile: 'dist/sdk/holobiont-sdk.js',
  bundle: true,
  platform: 'neutral',
  format: 'esm',
  target: 'es2022',
});

// The example game gets its own copy, the way somebody else's would.
cpSync('examples/paper-boat', 'dist/examples/paper-boat', { recursive: true });
cpSync('dist/sdk/holobiont-sdk.js', 'dist/examples/paper-boat/holobiont-sdk.js');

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
