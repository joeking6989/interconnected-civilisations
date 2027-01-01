/**
 * Measures what each scene costs during its busiest moment. Drawing here is done by the processor, so frame rate means
 * nothing about a phone. Draw calls, triangles and script time are the same everywhere, and those have limits.
 * Needs the dev server: npm run dev -- --port 5188 --host 127.0.0.1
 * Usage: node tests/e2e/performance.mjs [seconds]
 */
import { DEV, finish, launch, openPage } from './browser.mjs';

const SECONDS = Number(process.argv[2] ?? 60);
/** A modest phone draws a few hundred calls and a few hundred thousand triangles comfortably. */
const LIMIT = { calls: 200, triangles: 250_000, scriptMs: 8 };
const browser = await launch();
const problems = [];
for (const title of ['Keep the lighthouse', 'Keep the reef', 'Keep the sky', 'Keep a leaf']) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const opened = await openPage(context, `${DEV}/?seed=storm`);
  const { page } = opened;
  await page.waitForFunction('window.holobiont');
  await page.locator('#title button', { hasText: title }).click();
  const result = await page.evaluate(async (seconds) => {
    const game = window.holobiont;
    const { world } = game;
    world.solo.begin(false);
    window.document.getElementById('card').classList.remove('on');
    world.session.paused = false;
    const draw = game.screen.render.bind(game.screen);
    let drawing = 0;
    game.screen.render = (ms) => {
      const start = performance.now();
      draw(ms);
      drawing = performance.now() - start;
    };
    const update = game.update.bind(game);
    const script = [];
    const peak = { calls: 0, triangles: 0 };
    game.update = (ms) => {
      const start = performance.now();
      update(ms);
      script.push(performance.now() - start - drawing);
      const { calls, triangles } = game.cost;
      peak.calls = Math.max(peak.calls, calls);
      peak.triangles = Math.max(peak.triangles, triangles);
      if (world.session.paused) world.session.paused = false;
    };
    const heap = () => performance.memory?.usedJSHeapSize ?? 0;
    const before = heap();
    await new Promise((done) => setTimeout(done, seconds * 1000));
    script.sort((a, b) => a - b);
    const at = (share) => Number(script[Math.floor((script.length - 1) * share)].toFixed(2));
    const grownMB = Number(((heap() - before) / 1e6).toFixed(1));
    return { ...peak, frames: script.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), grownMB };
  }, SECONDS);
  console.log(title, JSON.stringify(result));
  if (result.calls > LIMIT.calls) problems.push(`${title}: ${result.calls} draw calls`);
  if (result.triangles > LIMIT.triangles) problems.push(`${title}: ${result.triangles} triangles`);
  if (result.p95 > LIMIT.scriptMs) problems.push(`${title}: ${result.p95} ms of script`);
  problems.push(...opened.problems);
  await context.close();
}
await browser.close();
finish(problems);
