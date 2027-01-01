import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

export const DEV = 'http://127.0.0.1:5188';

/** Opens Chrome with software rendering, so these run on a machine with no graphics card. */
export const launch = () =>
  chromium.launch({
    executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });

/** A page that remembers everything that went wrong on it. */
export async function openPage(context, url) {
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    // The page asks its server about sharing and the field guide. The dev server has neither, and says so with a 404.
    const asked = /\/(ready|api\/guide)$/.test(message.location().url);
    if (message.type() === 'error' && !asked) problems.push(message.text());
  });
  await page.goto(url);
  return { page, problems };
}

/** Saves numbered screenshots into a folder. */
export function camera(page, folder) {
  mkdirSync(folder, { recursive: true });
  let shots = 0;
  return (name) => page.screenshot({ path: `${folder}/${String(shots++).padStart(2, '0')}-${name}.png` });
}

export function finish(problems) {
  console.log(problems.length === 0 ? 'no page errors' : `PAGE ERRORS: ${problems.join('; ')}`);
  process.exitCode = problems.length === 0 ? 0 : 1;
}
