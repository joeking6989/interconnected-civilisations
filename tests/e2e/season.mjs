/**
 * Writes in the journal, keeps the lighthouse for a season, and hands it on with one mark, the way a keeper would.
 * Needs the dev server: npm run dev -- --port 5188 --host 127.0.0.1
 * Usage: node tests/e2e/season.mjs [folder] [width] [height]
 */
import { camera, DEV, finish, launch, openPage } from './browser.mjs';

const [folder = 'dist/play/season', width = 390, height = 844] = process.argv.slice(2);
const browser = await launch();
const context = await browser.newContext({ viewport: { width: Number(width), height: Number(height) } });
const { page, problems } = await openPage(context, `${DEV}/?seed=season`);
const shoot = camera(page, folder);
const expect = (what, got, wanted) => {
  if (got !== wanted) problems.push(`${what}: got ${got}, wanted ${wanted}`);
};
const press = (hasText) => page.locator('#sheet button', { hasText }).first().click();
const open = (hasText) => page.locator('#actions button', { hasText }).click();
const pass = (nights) =>
  page.evaluate((count) => {
    const { world } = window.holobiont;
    while (world.session.state.nights < count) {
      world.session.paused = false;
      world.solo.advance(500);
    }
    window.document.querySelector('#card.on button')?.click();
    world.session.paused = false;
  }, nights);

await page.waitForFunction('window.holobiont');
await page.locator('#title button', { hasText: 'Keep the lighthouse' }).click();
await page.evaluate('window.holobiont.world.solo.begin(false)');
await pass(1);
await page.waitForTimeout(300);
await open('Notebook');
await press('Write down the last 16 seconds');
await press('Write down the last 16 seconds');
await page.locator('#sheet input').first().fill('Rain comes after I light the east');
await page.locator('#sheet input').nth(1).fill('Nothing');
await page.locator('#sheet input').nth(1).blur();
await press('I was wrong');
await page.locator('#sheet input').first().scrollIntoViewIfNeeded();
await shoot('journal');
await press('I believe it again');
await press('Close');
await pass(5);
await page.waitForTimeout(300);
await open('The town');
expect('offered too soon', await page.locator('#sheet button', { hasText: 'Choose what' }).count(), 0);
await press('Close');
await pass(6);
await page.waitForTimeout(300);
await open('The town');
await press('Choose what to leave them');
await page.waitForTimeout(200);
await shoot('choice');
await press('Your mark: Rain comes');
await page.waitForTimeout(600);
await shoot('welcome');
await page.locator('#card button').click();
await page.waitForTimeout(300);
const { season, nights } = await page.evaluate('window.holobiont.world.session.state');
expect('season', season, 2);
expect('nights', nights, 0);
await open('Notebook');
expect('marks handed on', await page.locator('#sheet input').count(), 1);
await browser.close();
finish(problems);
