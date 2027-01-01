import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

/** Leaves a gzipped copy beside every text file in the built client, so the server never squeezes the same file twice. */
const ROOT = 'dist/client';
let [before, after] = [0, 0];
for (const name of readdirSync(ROOT, { recursive: true }).map(String)) {
  if (!/\.(html|js|css|json|svg)$/.test(name)) continue;
  const whole = readFileSync(join(ROOT, name));
  const small = gzipSync(whole, { level: 9 });
  before += whole.length;
  after += small.length;
  writeFileSync(join(ROOT, `${name}.gz`), small);
}
console.log(`Squeezed ${Math.round(before / 1024)} KB of client to ${Math.round(after / 1024)} KB.`);
