/**
 * Plays Paper Boat, a separate game on its own site, and links it to a lighthouse in Holobiont with the code the keeper
 * is given. Then stops Holobiont altogether and checks that Paper Boat does not mind.
 * Usage: npm run build && node tests/e2e/paper-boat.mjs [folder]
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { camera, finish, launch, openPage } from './browser.mjs';

const folder = process.argv[2] ?? 'dist/play/paper-boat';
const PORT = '8796';
const SITE = `http://127.0.0.1:${PORT}/`;
const DATA_FILE = join(mkdtempSync(join(tmpdir(), 'holobiont-')), 'pairs.sqlite');
const args = ['--disable-warning=ExperimentalWarning', 'dist/server/main.js'];
const server = spawn(process.execPath, args, { env: { PORT, DATA_FILE }, stdio: 'inherit' });
for (let i = 0; i < 50 && !(await fetch(`${SITE}ready`).catch(() => null)); i++)
  await new Promise((done) => setTimeout(done, 100));

const TYPES = { html: 'text/html', js: 'text/javascript' };
const other = createServer(async (req, res) => {
  const name = new URL(req.url, 'http://x').pathname.slice(1) || 'index.html';
  const file = await readFile(join('dist/examples/paper-boat', name)).catch(() => null);
  // A browser asks for an icon whether or not there is one.
  res.writeHead(file ? 200 : name === 'favicon.ico' ? 204 : 404, {
    'Content-Type': TYPES[name.split('.').at(-1)] ?? 'text/plain',
  });
  res.end(file ?? '');
});
await new Promise((done) => other.listen(8795, '127.0.0.1', done));

const browser = await launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
await context.addInitScript(() => localStorage.setItem('holobiont.graduated', 'yes'));
let code = null;
context.on('page', (page) =>
  page.on('websocket', (socket) =>
    socket.on('framereceived', ({ payload }) => {
      const message = JSON.parse(payload);
      if (message.type === 'feed') ({ code } = message);
    }),
  ),
);
const { page, problems } = await openPage(context, SITE);
const expect = (what, ok) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) problems.push(what);
};
const press = (hasText) => page.locator('#title button', { hasText }).first().click();
await press('Share your weather');
await press('Other kinds of neighbour');
await press('My lighthouse, its reef');
await page.locator('#tide-name', { hasText: 'beside a machine' }).waitFor();
await page.locator('#leave').click();
await press('Let another game feel your weather');
await page.locator('#title button', { hasText: 'Copy the code' }).waitFor();
await camera(page, folder)('code');
await press('Keep playing');

const boat = await openPage(context, `http://127.0.0.1:8795/?server=${SITE}`);
const shoot = camera(boat.page, folder);
await boat.page.waitForFunction('window.paperBoat');
const light = () => boat.page.evaluate('window.paperBoat.weather.light');
expect('it plays with nothing linked', (await light()) === 0);
await boat.page.locator('#code').fill(code);
await boat.page.locator('#link button').click();

// The western deep, held for as long as the lamp allows.
await page.bringToFront();
await page.mouse.move(16, 330);
let felt = 0;
for (let i = 0; i < 24 && felt === 0; i++) {
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  felt = await boat.page.evaluate('Math.max(...Object.values(window.paperBoat.weather))');
}
expect('the other game feels what the lighthouse does', felt > 0);
await boat.page.bringToFront();
await boat.page.waitForTimeout(400);
await shoot('felt');
server.kill('SIGTERM');
await boat.page.waitForTimeout(8000);
const far = () => boat.page.evaluate("parseInt(document.getElementById('far').textContent)");
const still = await boat.page.evaluate('Object.values(window.paperBoat.weather).every((one) => one === 0)');
expect('with Holobiont gone, its weather settles by itself', still);
const before = await far();
await boat.page.waitForTimeout(700);
expect('and the game carries on', (await far()) !== before);
await browser.close();
other.close();
// The browser itself logs a line for each refused connection once the server has gone, which is the point of the test.
finish(
  [...problems, ...boat.problems].filter((text) => !/ERR_CONNECTION_REFUSED|WebSocket connection/.test(text)),
);
