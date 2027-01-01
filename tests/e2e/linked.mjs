/**
 * Two separate browsers, one real server. One opens a pair from the menu, the other joins with the invite link, and
 * the lighthouse keeper taps out a rhythm that is made up fresh each run. Checks what the reef keeper receives, that
 * each only ever sees their own world, and that reloading, leaving and stopping do what they say.
 * Usage: npm run build && node tests/e2e/linked.mjs [folder]
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { camera, finish, launch, openPage } from './browser.mjs';

const rules = JSON.parse(readFileSync('rules/tide-family-v1.json', 'utf8'));
const folder = process.argv[2] ?? 'dist/play/linked';
const PORT = '8799';
const SITE = `http://127.0.0.1:${PORT}/`;
const DATA_FILE = join(mkdtempSync(join(tmpdir(), 'holobiont-')), 'pairs.sqlite');
const failures = [];
const check = (what, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail === '' ? '' : `: ${detail}`}`);
  if (!ok) failures.push(what);
};
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

let log = '';
function serve() {
  const args = ['--disable-warning=ExperimentalWarning', 'dist/server/main.js'];
  const server = spawn(process.execPath, args, { env: { PORT, DATA_FILE } });
  for (const stream of [server.stdout, server.stderr]) stream.on('data', (chunk) => (log += chunk));
  return server;
}
const up = async () => {
  for (let i = 0; i < 50; i++) {
    if (await fetch(`${SITE}ready`).catch(() => null)) return;
    await sleep(100);
  }
  throw new Error(`the server never came up: ${log}`);
};

let server = serve();
await up();
const browser = await launch();
async function keeper(url) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await context.addInitScript(() => {
    localStorage.setItem('holobiont.graduated', 'yes');
    localStorage.setItem('holobiont.graduated.reef', 'yes');
  });
  const beats = [];
  const heard = [];
  const addresses = [];
  context.on('request', (request) => addresses.push(request.url()));
  context.on('page', (page) =>
    page.on('websocket', (socket) => {
      addresses.push(socket.url());
      socket.on('framereceived', ({ payload }) => {
        heard.push(payload);
        const message = JSON.parse(payload);
        if (message.type === 'beat') beats.push({ at: performance.now(), ...message });
      });
    }),
  );
  const { page, problems } = await openPage(context, url);
  return {
    page,
    problems,
    beats,
    heard,
    addresses,
    shoot: camera(page, join(folder, url === SITE ? 'coast' : 'reef')),
  };
}
const press = (page, text) => page.locator('#title button', { hasText: text }).click();

const coast = await keeper(SITE);
await press(coast.page, 'Share your weather');
await coast.shoot('terms');
const reply = coast.page.waitForResponse('**/api/pairs');
await press(coast.page, 'Share my lighthouse');
const { invite, seat } = await (await reply).json();
await coast.shoot('invite');
await press(coast.page, 'Start playing');

const reef = await keeper(`${SITE}#join=${invite}`);
check(
  'the invite leaves the address bar at once',
  !(await reef.page.evaluate('location.href')).includes(invite),
);
await reef.shoot('invited');
await press(reef.page, 'Join');
const running = () => coast.beats.length > 2 && reef.beats.length > 2;
for (let i = 0; i < 40 && !running(); i++) await sleep(250);
check('both worlds are running', running());

const again = await fetch(`${SITE}api/join`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ invite, consent: true }),
});
check('the invite cannot be used twice', again.status === 410, again.status);

// Find where the western deep channel is on the coast keeper's screen, by touching and reading back the aim.
const { mouse } = coast.page;
const target = rules.coast.beds.west;
const { west } = (await import('../../rules/tide-family-v1.json', { with: { type: 'json' } })).default.coast
  .beds;
Object.assign(target, west);
let [x, y] = [120, 300];
await mouse.move(x, y);
await mouse.down();
for (let i = 0; i < 14; i++) {
  await sleep(700);
  const lens = coast.beats.at(-1).world.lens;
  if (!lens.lit) continue;
  const [dx, dy] = [target.x - lens.aim.x, target.y - lens.aim.y];
  if (Math.hypot(dx, dy) < 25) break;
  x += dx * 0.18;
  y -= dy * 0.16;
  await mouse.move(x, y);
}
await mouse.up();
await sleep(4500);

const start = coast.beats.at(-1).beat;
const holds = Array.from({ length: 5 }, () => [300 + Math.random() * 900, 900 + Math.random() * 1700]);
for (const [on, off] of holds) {
  await mouse.down();
  await sleep(on);
  await mouse.up();
  await sleep(off);
}
await sleep(3500);
await reef.shoot('playing');
await coast.shoot('playing');

const db = new DatabaseSync(DATA_FILE, { readOnly: true });
const transfers = db.prepare('SELECT route, place, sent, due, ended FROM transfers').all();
const light = transfers.filter(({ route, sent }) => route === 'surface-light' && sent >= start);
const lit = coast.beats
  .filter(({ beat, world }) => beat > start && world.lens.lit)
  .map(({ beat }) => beat - 1);
console.log(`     the rhythm, in beats: ${lit.map((beat) => beat - start).join(' ')}`);
check(
  'every lit beat down the channel became one transfer',
  light.map(({ sent }) => sent).join() === lit.join(),
);
check(
  'each arrived exactly 4 beats later',
  light.every(({ sent, due, ended }) => due === sent + 4 && ended === 'arrived'),
);
const at = (list, beat) => list.find((one) => one.beat === beat + 1);
check(
  'the reef keeper saw light on that bed on every one of those beats',
  light.every(({ due }) => at(reef.beats, due)?.world.shining.west > 0),
);
const gaps = light.map(({ sent, due }) => at(reef.beats, due).at - at(coast.beats, sent).at - 2000);
const worst = Math.max(...gaps.map(Math.abs));
check('on screen within one beat of when it should be', worst <= 500, `worst ${Math.round(worst)} ms`);
check(
  'nothing came back by itself',
  transfers.every(({ route }) => route === 'surface-light'),
);

// Now the other way. Two presses are enough to work out where the eastern vent is on the reef keeper's screen.
const reefMouse = reef.page.mouse;
const pressed = async (px, py) => {
  const seen = reef.beats.length;
  await reefMouse.move(px, py);
  await reefMouse.down();
  await sleep(1300);
  await reefMouse.up();
  await sleep(1300);
  return reef.beats.slice(seen).find(({ world }) => world.current)?.world.current.from;
};
const [p, q] = [
  [120, 560],
  [270, 380],
];
const [from, to] = [await pressed(...p), await pressed(...q)];
const across = (rule) => p[0] + ((rule - from.x) / (to.x - from.x)) * (q[0] - p[0]);
const down = (rule) => p[1] + ((rule - from.y) / (to.y - from.y)) * (q[1] - p[1]);
const { east } = rules.reef.chimneys;
await sleep(3500);
const quiet = transfers.length;
const rained = coast.beats.length;
await reefMouse.move(across(east.x), down(east.y - 250));
await reefMouse.down();
await reefMouse.move(across(east.x), down(east.y), { steps: 3 });
await sleep(1200);
await reef.shoot('vent');
await reefMouse.up();
await sleep(4000);
const rain = db.prepare("SELECT place, sent, due, ended FROM transfers WHERE route = 'reef-rain'").all();
check(
  'warm water up the vent became rain, 6 beats later',
  rain.length > 0 && rain.every(({ sent, due, ended }) => due === sent + 6 && ended === 'arrived'),
  `${rain.length} grains`,
);
check(
  'the coast keeper saw it raining on every one of those beats',
  rain.every(({ due, place }) => at(coast.beats, due)?.world.raining[place] > 0),
);
check(
  'the coast sent nothing back by itself',
  db.prepare('SELECT count(*) AS n FROM transfers').get().n === quiet + rain.length,
  `${coast.beats.length - rained} beats watched`,
);

const notes = (one) => one.heard.map((text) => JSON.parse(text)).filter(({ type }) => type === 'notebook');
check(
  'each keeper has their own scientist on the server',
  [coast, reef].every((one) => notes(one).at(-1)?.report?.guide.version === '1.0.0'),
);
const served = await (await fetch(`${SITE}api/guide`)).json();
check(
  'with no connector here, the server says its guide is the packed one',
  served.source === 'packed',
  served.guide.version,
);

const words = (one) => one.heard.join('');
check(
  'the coast keeper is sent nothing of the reef',
  !/kelp|nursery|spring|"seed"|transfer/.test(words(coast)),
);
check(
  'the reef keeper is sent nothing of the coast',
  !/skiff|cistern|lens|"seed"|transfer/.test(words(reef)),
);
const secrets = [seat, invite];
const places = [...coast.addresses, ...reef.addresses.map((url) => url.split('#')[0]), log];
check(
  'no seat or invite in any address or in the log',
  !places.some((text) => secrets.some((s) => text.includes(s))),
);

// The server stops and starts again in the middle of play.
const before = coast.beats.at(-1).beat;
server.kill('SIGTERM');
await new Promise((done) => server.once('exit', done));
await sleep(1200);
const mark = coast.beats.length;
server = serve();
await up();
await sleep(5000);
const resumed = coast.beats[mark]?.beat;
check(
  'a restarted server carries on from the next beat',
  resumed >= before && resumed <= before + 3,
  `${before} then ${resumed}`,
);

const marked = reef.beats.length;
await reef.page.reload();
await reef.page.locator('#title button', { hasText: 'Back to your shared reef' }).click();
await sleep(1500);
check('a reloaded page finds its seat again', reef.beats.length > marked);

await reef.page.locator('#leave').click();
await press(reef.page, 'Stop sharing for good');
await sleep(800);
const cut = db.prepare('SELECT count(*) AS n FROM transfers').get().n;
await mouse.down();
await sleep(1500);
await mouse.up();
await sleep(600);
check(
  'nothing passes after sharing stops',
  db.prepare('SELECT count(*) AS n FROM transfers').get().n === cut,
);
check('the other keeper is not told', !/"left"|sharing":false/.test(words(coast)));

// Both keepers ask to be shown what passed. The first to ask gets nothing until the second does.
const askFor = async ({ page }) => {
  await page.locator('#leave').click();
  await press(page, 'Ask for the reveal');
  await sleep(700);
};
await askFor(coast);
check('one keeper asking shows neither anything', !/"revealed"/.test(words(coast) + words(reef)));
check('the other keeper is not told they asked', !/"asked"/.test(words(reef)));
await askFor(reef);
const revealed = [coast, reef].map(({ heard }) =>
  heard.map((text) => JSON.parse(text)).find(({ type }) => type === 'revealed'),
);
check(
  'both are shown the same thing once both ask',
  revealed[0] && JSON.stringify(revealed[0]) === JSON.stringify(revealed[1]),
);
check(
  'it replays to exactly the saved worlds',
  revealed[0]?.reveal.exact === true,
  `${revealed[0]?.reveal.beats} beats`,
);
const passed = revealed[0]?.reveal.passages.reduce((sum, { beats }) => sum + beats, 0);
const crossed = db.prepare('SELECT count(*) AS n FROM transfers').get().n;
check('and lists what the database says crossed', passed === crossed, `${passed} beats, ${crossed} grains`);
await coast.shoot('reveal');
await reef.shoot('reveal');

// Another season, which again needs both.
const nothing = 'Nothing. Let them find out for themselves';
const pick = ({ page }) => page.locator('#sheet button', { hasText: nothing }).click();
const seasons = (one) => one.beats.map(({ world }) => world.season);
await pick(coast);
await sleep(900);
check('one keeper asking for another season changes nothing', !seasons(coast).includes(2));
check('and the other is not told', !/"waiting"|"renewed"/.test(words(reef)));
await pick(reef);
await sleep(4000);
check(
  'both asking starts a new season for both',
  [coast, reef].every((one) => seasons(one).at(-1) === 2),
);
check('and the old pair is gone', db.prepare('SELECT count(*) AS n FROM pairs').get().n === 1);
await coast.shoot('season-2');

await browser.close();
server.kill('SIGTERM');
// A dropped connection is expected here: the server was restarted on purpose.
finish(
  [...failures, ...coast.problems, ...reef.problems].filter((text) => !/WebSocket connection/.test(text)),
);
