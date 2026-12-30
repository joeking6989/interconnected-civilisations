/**
 * Learns the game the way a new player does: reads each card, presses its button, and does what it says with real
 * pointer events. In the first lesson it follows the ring on the water and nothing else.
 * Needs the dev server: npm run dev -- --port 5188 --host 127.0.0.1
 * Usage: node tests/e2e/play-coast.mjs [seed] [full nights after the lessons] [output folder] [width] [height]
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [seed = 'evening', nights = '0', out = 'dist/play', width = '390', height = '844'] =
  process.argv.slice(2);
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: Number(width), height: Number(height) } });
const problems = [];
page.on('pageerror', (error) => problems.push(error.message));

await page.goto(`http://127.0.0.1:5188/?seed=${seed}`);
await page.waitForFunction('window.holobiont');
await page.evaluate(async (path) => {
  const { decide } = await import(path);
  const { session, stage, coach } = window.holobiont;
  const log = [];
  const tell = session.onBeat;
  session.onBeat = (events, refused) => {
    log.push(...events.map((event) => ({ beat: session.state.beat, ...event })));
    log.push(...refused.map(({ beat, reason }) => ({ beat, kind: 'refused', reason })));
    tell(events, refused);
  };
  const onScreen = ({ x, y }) => stage.project(stage.boatPlace(0).set(x / 20, 0, -y / 20));
  window.nextMove = () => {
    const { state, mode } = session;
    const actions = decide(state, { scout: true });
    const beam = actions.find(({ kind }) => kind === 'beam');
    const aim = coach.guide ? coach.guide.target : beam?.aim;
    return {
      lesson: state.lesson,
      nights: state.nights,
      wants: actions.map(({ kind }) => kind),
      at: aim && onScreen(aim),
      mode: coach.guide ? mode : beam?.mode,
      now: mode,
    };
  };
  window.playLog = log;
}, `/@fs${process.cwd()}/tests/support/coast-pilot.ts`);

const buttons = {
  'water-terraces': 'Water the farm',
  'wash-lens': 'Wash the lens',
  'send-scout': 'Send the scout',
  repair: 'Repair the',
};
const press = async (name) => {
  const button = page.locator('#actions button:visible', { hasText: name });
  // The night can end between deciding and pressing, which takes the button away.
  await button.click({ timeout: 1000 }).catch(() => {});
};
let held = false;
let shots = 0;
const shoot = (name) => page.screenshot({ path: `${out}/${String(shots++).padStart(2, '0')}-${name}.png` });
const release = async () => {
  if (held) await page.mouse.up();
  held = false;
};

await shoot('title');
await page.click('#start');
let sinceCard = 0;
for (;;) {
  const move = await page.evaluate('window.nextMove()');
  const card = page.locator('#card.on');
  if (await card.count()) {
    await release();
    await page.waitForTimeout(400);
    const title = await card.locator('h2').textContent();
    console.log(`CARD ${await card.innerText()}`.replaceAll('\n', ' | '));
    await shoot(title.replaceAll(/\W+/g, '-'));
    if (move.lesson === null && move.nights >= Number(nights)) break;
    await card.locator('button').click();
    sinceCard = 0;
    await page.waitForTimeout(500);
    continue;
  }
  if (++sinceCard === 1 || sinceCard === 25) await shoot(`play-${move.lesson ?? 'full'}`);
  const wanted = move.wants.find((kind) => buttons[kind]);
  const change = move.at && move.mode !== move.now;
  if (wanted || change || !move.at) {
    await release();
    if (change) await press(move.now === 'narrow' ? 'Far beam' : 'Wide beam');
    if (wanted) await press(buttons[wanted]);
  }
  if (move.at) {
    await page.mouse.move(move.at.x, move.at.y);
    if (!held) await page.mouse.down();
    held = true;
  }
  await page.waitForTimeout(120);
}
for (const line of await page.evaluate('window.playLog')) console.log(JSON.stringify(line));
console.log(problems.length === 0 ? 'no page errors' : `PAGE ERRORS: ${problems.join('; ')}`);
await browser.close();
process.exitCode = problems.length === 0 ? 0 : 1;
