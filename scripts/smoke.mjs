import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Starts the finished build the way a host would and asks it whether it is ready. */
const PORT = '8798';
const DATA_FILE = join(mkdtempSync(join(tmpdir(), 'holobiont-')), 'smoke.sqlite');
const args = ['--disable-warning=ExperimentalWarning', 'dist/server/main.js'];
const server = spawn(process.execPath, args, { env: { PORT, DATA_FILE }, stdio: 'inherit' });
const get = (path) => fetch(`http://127.0.0.1:${PORT}/${path}`).catch(() => null);

let ready = false;
for (let i = 0; i < 50 && !ready; i++) {
  ready = (await get('ready'))?.ok === true;
  if (!ready) await new Promise((done) => setTimeout(done, 100));
}
const page = await get('');
server.kill('SIGTERM');
if (!ready || !page?.ok) {
  console.error('The built server did not start.');
  process.exit(1);
}
console.log('The built server starts and serves the game.');
