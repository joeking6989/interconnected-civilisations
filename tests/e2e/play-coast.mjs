/**
 * Plays the real client in a real browser with real pointer and button events.
 * Needs the dev server: npm run dev -- --port 5188
 * Usage: node tests/e2e/play-coast.mjs [seed] [tides] [output folder]
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [seed = 'evening', tides = '1', out = 'dist/play'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const problems = [];
page.on('pageerror', (error) => problems.push(error.message));

await page.goto(`http://127.0.0.1:5188/?seed=${seed}`);
await page.waitForFunction('window.holobiont');
await page.evaluate(async (path) => {
  const { decide } = await import(path);
  const { session, stage } = window.holobiont;
  const log = [];
  const step = session.onBeat;
  session.onBeat = (events, refused) => {
    log.push(...events.map((event) => ({ beat: session.state.beat, ...event })));
    log.push(...refused.map(({ beat, reason }) => ({ beat, kind: 'refused', reason })));
    step(events, refused);
  };
  // Turns the pilot's decision into the screen position or button a person would use.
  window.nextMove = () => {
    const { x, y } = stage.boatPlace(0);
    const place = (aim) => stage.project(stage.boatPlace(0).set(aim.x / 20, 0, -aim.y / 20));
    const beam = decide(session.state, { scout: true }).find(({ kind }) => kind === 'beam');
    const wants = decide(session.state, { scout: true }).map(({ kind }) => kind);
    return {
      x,
      y,
      wants,
      at: beam && place(beam.aim),
      mode: beam?.mode,
      now: session.mode,
      beat: session.state.beat,
    };
  };
  window.playLog = log;
}, `/@fs${process.cwd()}/tests/support/coast-pilot.ts`);

await page.click('#start');
const press = (name) => page.locator('#actions button', { hasText: name }).click();
let held = false;
let shots = 0;
for (;;) {
  const move = await page.evaluate('window.nextMove()');
  if (move.beat >= Number(tides) * 240 + 6) break;
  const button = { 'water-terraces': 'Water terraces', 'send-scout': 'Send the scout', repair: 'Repair' };
  const wanted = move.wants.find((kind) => button[kind]);
  const change = move.at && move.mode !== move.now;
  if (wanted || change || !move.at) {
    if (held) await page.mouse.up();
    held = false;
    if (change) await press(move.now === 'narrow' ? 'Narrow beam' : 'Broad beam');
    if (wanted) await press(button[wanted]);
  }
  if (move.at) {
    await page.mouse.move(move.at.x, move.at.y);
    if (!held) await page.mouse.down();
    held = true;
  }
  if (move.beat >= shots * 40)
    await page.screenshot({ path: `${out}/${String(shots++ * 40).padStart(4, '0')}.png` });
  await page.waitForTimeout(120);
}
await page.screenshot({ path: `${out}/end.png` });
const log = await page.evaluate('window.playLog');
for (const line of log) console.log(JSON.stringify(line));
console.log(problems.length === 0 ? 'no page errors' : `PAGE ERRORS: ${problems.join('; ')}`);
await browser.close();
process.exitCode = problems.length === 0 ? 0 : 1;
