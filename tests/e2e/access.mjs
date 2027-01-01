/**
 * Checks what can be checked by machine about who can use this: names for every control, text that stands out, targets
 * big enough to hit, nothing cut off on a small or zoomed screen, less motion when asked for, and a whole lesson played
 * with the keyboard alone.
 * Needs the dev server: npm run dev -- --port 5188 --host 127.0.0.1
 * Usage: node tests/e2e/access.mjs [folder]
 */
import { camera, DEV, finish, launch, openPage } from './browser.mjs';

const folder = process.argv[2] ?? 'dist/play/access';
const browser = await launch();
const problems = [];
const say = (what, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail && `: ${detail}`}`);
  if (!ok) problems.push(`${what} ${detail}`);
};

/** Everything on screen now that somebody could not read, reach or make sense of. */
const faults = (page) =>
  page.evaluate(() => {
    const { document, getComputedStyle, innerWidth } = window;
    const found = [];
    const shown = (node) => node.checkVisibility({ opacityProperty: true }) && !node.closest('[inert]');
    const parse = (colour) => (colour.match(/[\d.]+/g) ?? []).map(Number);
    const over = ([r, g, b, a = 1], under) => [r, g, b].map((one, i) => one * a + under[i] * (1 - a));
    const light = (colour) => {
      const [r, g, b] = colour.map((one) => {
        const part = one / 255;
        return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    /** The colour behind some words, taking the world itself to be as bright as its fog. */
    const behind = (node) => {
      const layers = [];
      for (let at = node; at; at = at.parentElement) layers.push(parse(getComputedStyle(at).backgroundColor));
      return layers.reverse().reduce((under, layer) => over(layer, under), [29, 50, 59]);
    };
    for (const node of document.querySelectorAll('button, select, input, [role=dialog], canvas')) {
      if (!shown(node)) continue;
      const name = node.getAttribute('aria-label') ?? node.labels?.[0]?.textContent ?? node.textContent;
      if (!name?.trim()) found.push(`no name: ${node.outerHTML.slice(0, 80)}`);
      const { width, height, left, right } = node.getBoundingClientRect();
      if (node.matches('button, select, input') && (width < 44 || height < 43.5))
        found.push(`small target: ${name.trim().slice(0, 30)} ${Math.round(width)}x${Math.round(height)}`);
      if (left < -1 || right > innerWidth + 1) found.push(`cut off: ${name.trim().slice(0, 30)}`);
    }
    for (const node of document.querySelectorAll('body *')) {
      const own = [...node.childNodes].some((one) => one.nodeType === 3 && one.textContent.trim());
      if (!own || !shown(node) || node.matches('script, style, option, :disabled')) continue;
      const style = getComputedStyle(node);
      const back = behind(node);
      const [a, b] = [light(over(parse(style.color), back)), light(back)].sort((x, y) => y - x);
      const size = parseFloat(style.fontSize);
      const needed = size >= 24 || (size >= 18.6 && Number(style.fontWeight) >= 600) ? 3 : 4.5;
      const ratio = (a + 0.05) / (b + 0.05);
      if (ratio < needed) found.push(`faint ${ratio.toFixed(1)}: ${node.textContent.trim().slice(0, 40)}`);
      if (node.scrollWidth > node.clientWidth + 2 && style.overflowX === 'hidden')
        found.push(`clipped: ${node.textContent.slice(0, 40)}`);
    }
    return [...new Set(found)];
  });

/** `node tests/e2e/access.mjs <folder> keyboard` runs only the last part. */
const ONLY_KEYS = process.argv[3] === 'keyboard';
const WORLDS = ['Keep the lighthouse', 'Keep the reef', 'Keep the sky', 'Keep a leaf'];
for (const [width, height, label] of ONLY_KEYS
  ? []
  : [
      [390, 844, 'a phone'],
      [320, 568, 'a very small phone'],
      [844, 390, 'a phone on its side'],
    ]) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const { page, problems: errors } = await openPage(context, `${DEV}/?seed=access`);
  const shoot = camera(page, `${folder}/${width}`);
  await page.waitForFunction('window.holobiont');
  const look = async (what) => {
    const found = await faults(page);
    say(`${what} on ${label}`, found.length === 0, found.slice(0, 4).join(' | '));
  };
  await look('title');
  const reach = await page.evaluate(() => {
    window.document.getElementById('title').scrollTop = 0;
    return window.document.querySelector('#title h1').getBoundingClientRect().top;
  });
  say(`the whole title can be reached on ${label}`, reach >= 0, `${Math.round(reach)}`);
  await shoot('title');
  await page.locator('#about').click();
  await look('about');
  await page.locator('#sheet .done').click();
  for (const world of WORLDS) {
    await page.locator('#title button', { hasText: world }).click();
    await look(`${world}, first card`);
    await page.evaluate(() => {
      window.holobiont.world.solo.begin(false);
      window.holobiont.coach.dismiss();
      window.holobiont.world.session.paused = false;
    });
    await page.waitForTimeout(900);
    await look(`${world}, playing`);
    await shoot(world);
    for (const sheet of ['The town', 'Notebook']) {
      const button = page.locator('#actions button', { hasText: sheet });
      if (!(await button.count())) continue;
      await button.click();
      await look(`${world}, ${sheet}`);
      await page.locator('#sheet .done').click();
    }
    await page.locator('#leave').click();
  }
  problems.push(...errors);
  await context.close();
}

// The first lesson on the coast with nothing but a keyboard.
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const { page, problems: errors } = await openPage(context, `${DEV}/?seed=evening`);
await page.waitForFunction('window.holobiont');
const focusOn = async (hasText) => {
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Tab');
    const on = await page.evaluate('document.activeElement.textContent || document.activeElement.id');
    if (on.includes(hasText)) return true;
  }
  return false;
};
say('Tab reaches the first world', await focusOn('Keep the lighthouse'));
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
say(
  'the world has the keyboard as soon as the card is put away',
  await page.evaluate("document.activeElement.id === 'sea'"),
);
await page.keyboard.press(' ');
const until = Date.now() + 200_000;
let won = false;
while (!won && Date.now() < until) {
  const { dx, dy, lesson, card } = await page.evaluate(() => {
    const { world, coach } = window.holobiont;
    const mark = window.document.getElementById('marker').getBoundingClientRect();
    const { guide } = coach;
    const { lesson } = world.session.state;
    const card = window.document.activeElement.tagName === 'BUTTON';
    if (!guide) return { dx: 0, dy: 0, lesson, card };
    const Vector = world.stage.camera.position.constructor;
    const at = world.stage.project(new Vector(guide.target.x / 20, 0, -guide.target.y / 20));
    return { dx: at.x - (mark.left + mark.width / 2), dy: at.y - (mark.top + mark.height / 2), lesson, card };
  });
  if (lesson > 0) {
    won = true;
    break;
  }
  if (card) {
    // Something new is being explained, and the world waits until it is read.
    await page.keyboard.up(' ');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    continue;
  }
  await page.keyboard.down(' ');
  // One axis at a time, for as long as the marker needs to cover the gap.
  for (const [gap, more, less] of [
    [dx, 'ArrowRight', 'ArrowLeft'],
    [dy, 'ArrowDown', 'ArrowUp'],
  ]) {
    if (Math.abs(gap) < 5) continue;
    await page.keyboard.down(gap > 0 ? more : less);
    await page.waitForTimeout(Math.min(300, Math.abs(gap) * 3));
    await page.keyboard.up(gap > 0 ? more : less);
  }
  await page.waitForTimeout(40);
}
await camera(page, folder)('keyboard');
say('the first lesson can be finished with the keyboard alone', won);
await browser.close();
finish([...problems, ...errors]);
