/**
 * Learns the sky the way a new player does: reads each card, presses its button, and holds or lets go of a real pointer.
 * Needs the dev server: npm run dev -- --port 5188 --host 127.0.0.1
 * Usage: node tests/e2e/sky.mjs [seed] [folder] [width] [height]
 */
import { camera, DEV, finish, launch, openPage } from './browser.mjs';

const [seed = 'evening', folder = 'dist/play/sky', width = 390, height = 844] = process.argv.slice(2);
const browser = await launch();
const context = await browser.newContext({ viewport: { width: Number(width), height: Number(height) } });
const { page, problems } = await openPage(context, `${DEV}/?seed=${seed}`);
const shoot = camera(page, folder);
await page.waitForFunction('window.holobiont');
await page.locator('#title button', { hasText: 'Keep the sky' }).click();
await page.evaluate(async (pilot) => {
  const { decideSky } = await import(pilot);
  window.nextMove = () => {
    const { state } = window.holobiont.world.session;
    const wants = decideSky(state).map(({ kind }) => kind);
    return { lesson: state.lesson, nights: state.nights, wants };
  };
}, `/@fs${process.cwd()}/tests/support/sky-pilot.ts`);
await page.mouse.move(Number(width) / 2, Number(height) / 2);
let down = false;
let seen = null;
const until = Date.now() + 15 * 60_000;
while (Date.now() < until) {
  const card = page.locator('#card.on button');
  if (await card.count()) {
    if (down) await page.mouse.up();
    down = false;
    await shoot(await page.locator('#card h2').textContent());
    await card.click({ timeout: 3000 }).catch(() => {});
    await page.mouse.move(Number(width) / 2, Number(height) / 2);
    continue;
  }
  const { lesson, nights, wants } = await page.evaluate('window.nextMove()');
  if (nights > 0) break;
  if (lesson !== seen) {
    seen = lesson;
    console.log(`lesson ${lesson}`);
  }
  if (wants.includes('burn') !== down) {
    down = !down;
    await (down ? page.mouse.down() : page.mouse.up());
  }
  if (wants.includes('drop-water')) await page.locator('#actions button', { hasText: 'Drop water' }).click();
  await page.waitForTimeout(120);
}
if (Date.now() >= until) problems.push('ran out of time');
await shoot('end');
await browser.close();
finish(problems);
