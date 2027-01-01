/**
 * Learns one world the way a new player does: reads each card, presses its button, and does what it says with real
 * pointer events. In the first lesson it follows the guide on screen and nothing else.
 * Needs the dev server: npm run dev -- --port 5188 --host 127.0.0.1
 * Usage: node tests/e2e/play.mjs <coast|reef> [seed] [full nights after the lessons] [folder] [width] [height]
 */
import { camera, DEV, finish, launch, openPage } from './browser.mjs';

const [
  side = 'coast',
  seed = 'evening',
  nights = '0',
  folder = `dist/play/${side}`,
  width = 390,
  height = 844,
] = process.argv.slice(2);
const TITLE = { coast: 'Keep the lighthouse', reef: 'Keep the reef' };
const BUTTONS = {
  'water-terraces': 'Water the farm',
  'wash-lens': 'Wash the lens',
  'send-scout': 'Send the scout',
  repair: 'Repair the',
  'open-reserve': 'Open the reserve',
  'send-diver': 'Send the diver',
  'fell-willow': 'Fell a willow',
  'salvage-pier': 'Break up the pier',
  'mend-ferry': 'Mend the ferry',
  'plant-reeds': 'Plant reeds',
  'set-trap': 'Hang the silt trap',
  'empty-trap': 'Empty the trap',
};

const browser = await launch();
const context = await browser.newContext({ viewport: { width: Number(width), height: Number(height) } });
const { page, problems } = await openPage(context, `${DEV}/?seed=${seed}`);
const shoot = camera(page, folder);
await page.waitForFunction('window.holobiont');
await shoot('title');
await page.locator('#title button', { hasText: TITLE[side] }).click();
await page.evaluate(
  async ([coastPilot, reefPilot]) => {
    const { decide } = await import(coastPilot);
    const { decideReef } = await import(reefPilot);
    const game = window.holobiont;
    const { session, stage } = game.world;
    const log = [];
    const { land } = session;
    session.land = function (state, events, refused) {
      log.push(...events.map((event) => ({ beat: state.beat, ...event })));
      log.push(...refused.map((reason) => ({ beat: state.beat, kind: 'refused', reason })));
      land.call(this, state, events, refused);
    };
    const Vector = stage.camera.position.constructor;
    const flat = game.world.side === 'coast';
    const onScreen = ({ x, y }) =>
      stage.project(flat ? new Vector(x / 20, 0, -y / 20) : new Vector(x / 20, y / 20, 0));
    window.nextMove = () => {
      const { state } = session;
      const { guide } = game.coach;
      const actions = flat ? decide(state, { scout: true }) : decideReef(state, { dive: true });
      const hand = actions.find(({ kind }) => kind === 'beam' || kind === 'current');
      // The lamp follows the finger. The reef needs a fresh press behind whatever is being pushed.
      const from = flat ? null : (guide?.route[0] ?? hand?.from);
      const to = guide?.target ?? hand?.aim ?? hand?.to;
      return {
        lesson: state.lesson,
        nights: state.nights,
        beat: state.beat,
        wants: actions.map(({ kind }) => kind),
        from: from && onScreen(from),
        to: to && onScreen(to),
        mode: guide ? session.mode : hand?.mode,
        now: session.mode,
      };
    };
    window.playLog = log;
  },
  ['coast', 'reef'].map((name) => `/@fs${process.cwd()}/tests/support/${name}-pilot.ts`),
);

const press = async (name) => {
  const button = page.locator('#actions button:visible', { hasText: name });
  // The night can end between deciding and pressing, which takes the button away.
  await button.click({ timeout: 1000 }).catch(() => {});
};
let held = false;
const release = async () => {
  if (held) await page.mouse.up();
  held = false;
};

let sinceCard = 0;
let lastBeat = -1;
for (;;) {
  const move = await page.evaluate('window.nextMove()');
  const card = page.locator('#card.on');
  if (await card.count()) {
    await release();
    await page.waitForTimeout(400);
    console.log(`CARD ${await card.innerText()}`.replaceAll('\n', ' | '));
    await shoot((await card.locator('h2').textContent()).replaceAll(/\W+/g, '-'));
    if (move.lesson === null && move.nights >= Number(nights)) break;
    await card.locator('button').click();
    sinceCard = 0;
    await page.waitForTimeout(300);
    continue;
  }
  if ([4, 25, 60].includes(++sinceCard)) await shoot(`play-${move.lesson ?? 'full'}`);
  const wanted = move.wants.find((kind) => BUTTONS[kind]);
  const change = move.to && move.mode !== move.now;
  if (wanted || change || !move.to) {
    await release();
    if (change) await press(move.now === 'narrow' ? 'Far beam' : 'Wide beam');
    if (wanted) await press(BUTTONS[wanted]);
  }
  if (move.to && move.from && move.beat !== lastBeat) {
    await release();
    await page.mouse.move(move.from.x, move.from.y);
    await page.mouse.down();
    held = true;
  }
  if (move.to) {
    await page.mouse.move(move.to.x, move.to.y);
    if (!held) await page.mouse.down();
    held = true;
  }
  lastBeat = move.beat;
  await page.waitForTimeout(120);
}
for (const line of await page.evaluate('window.playLog')) {
  if (line.kind !== 'air-delivered') console.log(JSON.stringify(line));
}
await browser.close();
finish(problems);
