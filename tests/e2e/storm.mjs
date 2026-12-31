/**
 * Shows the river bank through a storm, once with its willows and once without, for looking at.
 * Every step is the real rules. Only the lessons are skipped.
 * Needs the dev server: npm run dev -- --port 5188 --host 127.0.0.1
 * Usage: node tests/e2e/storm.mjs [folder] [width] [height]
 */
import { camera, DEV, finish, launch, openPage } from './browser.mjs';

const [folder = 'dist/play/storm', width = 390, height = 844] = process.argv.slice(2);
const browser = await launch();
const context = await browser.newContext({ viewport: { width: Number(width), height: Number(height) } });
const { page, problems } = await openPage(context, `${DEV}/?seed=storm`);
const shoot = camera(page, folder);
await page.waitForFunction('window.holobiont');
await page.locator('#title button', { hasText: 'Keep the lighthouse' }).click();

for (const felled of [0, 2]) {
  await page.evaluate((trees) => {
    const { world } = window.holobiont;
    world.solo.begin(false);
    for (let i = 0; i < trees; i++) world.session.queue({ kind: 'fell-willow' });
    window.document.getElementById('card').classList.remove('on');
    Object.assign(world.session, { paused: false, speed: 4 });
  }, felled);
  await page.waitForFunction('window.holobiont.world.session.state.bank.storming');
  await page.evaluate('window.holobiont.world.session.speed = 1');
  await page.waitForTimeout(4500);
  await shoot(`felled-${felled}`);
}
await page.evaluate("window.holobiont.world.session.queue({ kind: 'plant-reeds' })");
await page.waitForTimeout(6000);
await shoot('reeds');
await browser.close();
finish(problems);
