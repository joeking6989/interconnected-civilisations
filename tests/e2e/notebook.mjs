/**
 * Lets the reef run untouched for most of a night, then uses every button in the notebook the way a keeper would.
 * Needs the dev server: npm run dev -- --port 5188 --host 127.0.0.1
 * Usage: node tests/e2e/notebook.mjs [folder] [width] [height]
 */
import { camera, DEV, finish, launch, openPage } from './browser.mjs';

const [folder = 'dist/play/notebook', width = 390, height = 844] = process.argv.slice(2);
const browser = await launch();
const context = await browser.newContext({ viewport: { width: Number(width), height: Number(height) } });
const { page, problems } = await openPage(context, `${DEV}/?seed=book`);
const shoot = camera(page, folder);
const press = (hasText) => page.locator('#notebook button', { hasText }).first().click();
const kept = () => page.evaluate("localStorage.getItem('holobiont.notebook.reef') !== null");
const expect = (what, got, wanted) => {
  if (got !== wanted) problems.push(`${what}: got ${got}, wanted ${wanted}`);
};

await page.waitForFunction('window.holobiont');
await page.locator('#title button', { hasText: 'Keep the reef' }).click();
await page.evaluate(() => {
  const { world } = window.holobiont;
  world.solo.begin(false);
  window.document.getElementById('card').classList.remove('on');
  for (let beat = 0; beat < 170; beat++) {
    world.session.paused = false;
    world.solo.advance(500);
  }
  window.document.getElementById('card').classList.remove('on');
});
await page.waitForTimeout(300);
await page.locator('#actions button', { hasText: 'Notebook' }).click();
await shoot('open');
expect('kept without being asked', await kept(), false);
await press("I'll try it");
await press("Don't count it");
await press('Keep it between visits');
expect('kept when asked', await kept(), true);
await shoot('trying');
await press('Forget everything');
expect('tests after forgetting', await page.locator('#notebook li').count(), 0);
await press('Stop keeping it');
expect('kept after stopping', await kept(), false);
await press('Turn it off');
await shoot('off');
await press('Close');
expect('open after closing', await page.locator('#notebook').isVisible(), false);
await page.waitForTimeout(700);
await shoot('closed');
await browser.close();
finish(problems);
