/**
 * Learns the sky or the leaf the way a new player does: reads each card, presses its button, and uses a real pointer.
 * Needs the dev server: npm run dev -- --port 5188 --host 127.0.0.1
 * Usage: node tests/e2e/learn.mjs <sky|leaf> [seed] [folder] [width] [height]
 */
import { camera, DEV, finish, launch, openPage } from './browser.mjs';

const [side = 'sky', seed = 'evening', folder = `dist/play/${side}`, width = 390, height = 844] =
  process.argv.slice(2);
const TITLE = { sky: 'Keep the sky', leaf: 'Keep a leaf' };
const browser = await launch();
const context = await browser.newContext({ viewport: { width: Number(width), height: Number(height) } });
const { page, problems } = await openPage(context, `${DEV}/?seed=${seed}`);
const shoot = camera(page, folder);
await page.waitForFunction('window.holobiont');
await page.locator('#title button', { hasText: TITLE[side] }).click();
await page.evaluate(async (pilot) => {
  const { decideSky, decideLeaf } = await import(pilot);
  const decide = decideSky ?? decideLeaf;
  window.nextMove = () => {
    const { state } = window.holobiont.world.session;
    const actions = decide(state);
    const wants = actions.map(({ kind }) => kind);
    const lean = actions.find(({ x }) => x !== undefined);
    return { lesson: state.lesson, nights: state.nights, wants, lean };
  };
}, `/@fs${process.cwd()}/tests/support/${side}-pilot.ts`);
await page.mouse.move(Number(width) / 2, Number(height) / 2);
/** A card can come up between looking and pressing. Then the press is simply tried again next time round. */
const SOON = { timeout: 1500 };
const MISSED = () => {};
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
  const { lesson, nights, wants, lean } = await page.evaluate('window.nextMove()');
  if (nights > 0) break;
  if (lesson !== seen) {
    seen = lesson;
    console.log(`lesson ${lesson}`);
  }
  if (side === 'sky' && wants.includes('burn') !== down) {
    down = !down;
    await (down ? page.mouse.down() : page.mouse.up());
  }
  if (side === 'leaf') {
    // Dragging from the middle, as far as the lean it wants.
    if (!down) await page.mouse.down();
    down = true;
    const reach = 31;
    await page.mouse.move(
      Number(width) / 2 + (lean?.x ?? 0) * reach,
      Number(height) / 2 - (lean?.y ?? 0) * reach,
    );
    if (wants.includes('curl')) {
      await page.mouse.up();
      down = false;
      await page.locator('#actions button', { hasText: 'Curl' }).click(SOON).catch(MISSED);
      await page.mouse.move(Number(width) / 2, Number(height) / 2);
    }
  }
  if (wants.includes('drop-water'))
    await page.locator('#actions button', { hasText: 'Drop water' }).click(SOON).catch(MISSED);
  await page.waitForTimeout(side === 'sky' ? 120 : 60);
}
if (Date.now() >= until) problems.push('ran out of time');
await shoot('end');
await browser.close();
finish(problems);
