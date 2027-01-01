/**
 * Runs a town for some nights from its page, the way a keeper would: changes everyone's work, takes a boat's offer,
 * then checks that the morning tells the story of it.
 * Needs the dev server: npm run dev -- --port 5188 --host 127.0.0.1
 * Usage: node tests/e2e/town.mjs <coast|reef> [folder] [width] [height]
 */
import { camera, DEV, finish, launch, openPage } from './browser.mjs';

const [side = 'coast', folder = `dist/play/town-${side}`, width = 390, height = 844] = process.argv.slice(2);
const TITLE = { coast: 'Keep the lighthouse', reef: 'Keep the reef' };
const browser = await launch();
const context = await browser.newContext({ viewport: { width: Number(width), height: Number(height) } });
const { page, problems } = await openPage(context, `${DEV}/?seed=town`);
const shoot = camera(page, folder);
const expect = (what, got, wanted) => {
  if (got !== wanted) problems.push(`${what}: got ${got}, wanted ${wanted}`);
};
const town = () => page.evaluate('window.holobiont.world.session.state.town');
/** Lets time pass until the morning card is up. */
const sleep = () =>
  page.evaluate(() => {
    const { world } = window.holobiont;
    const { nights } = world.session.state;
    while (world.session.state.nights === nights) {
      world.session.paused = false;
      world.solo.advance(500);
      window.document.querySelector('#card.on button')?.click();
      if (world.session.state.nights > nights) break;
    }
  });
const openTown = () => page.locator('#actions button', { hasText: 'The town' }).click();

await page.waitForFunction('window.holobiont');
await page.locator('#title button', { hasText: TITLE[side] }).click();
await page.evaluate(() => {
  window.holobiont.world.solo.begin(false);
  window.document.getElementById('card').classList.remove('on');
  window.holobiont.world.session.paused = false;
});
await page.waitForTimeout(700);
await openTown();
await shoot('first');
await page.locator('#sheet select').nth(3).selectOption('explore');
await page.locator('#sheet button', { hasText: 'Close' }).click();
await page.waitForTimeout(900);
expect('job after choosing it', (await town()).hands[3].job, 'explore');
await sleep();
await page.waitForTimeout(400);
await sleep();
await page.waitForTimeout(700);
await page.evaluate("document.querySelector('#card.on button')?.click()");
await openTown();
await shoot('market');
const deal = page.locator('#sheet .pair button:not(:disabled)').first();
if (await deal.count()) {
  await deal.click();
  await shoot('agreed');
  await page.locator('#sheet button', { hasText: 'Close' }).click();
  await page.waitForTimeout(900);
  expect('goods were promised', (await town()).agreed !== null, true);
} else problems.push('no boat made an offer the town could afford');
await page.evaluate(() => {
  const { world } = window.holobiont;
  while (world.session.state.tideBeat < 238) world.solo.advance(500);
});
await page.waitForTimeout(2500);
await shoot('morning');
await browser.close();
finish(problems);
