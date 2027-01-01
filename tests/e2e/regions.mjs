/**
 * Opens a lighthouse beside a machine's reef from the menu, checks that the screen says so, and looks in on the worlds
 * that only machines keep.
 * Usage: npm run build && node tests/e2e/regions.mjs [folder]
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { camera, finish, launch, openPage } from './browser.mjs';

const folder = process.argv[2] ?? 'dist/play/regions';
const PORT = '8797';
const SITE = `http://127.0.0.1:${PORT}/`;
const DATA_FILE = join(mkdtempSync(join(tmpdir(), 'holobiont-')), 'pairs.sqlite');
const args = ['--disable-warning=ExperimentalWarning', 'dist/server/main.js'];
const server = spawn(process.execPath, args, { env: { PORT, DATA_FILE }, stdio: 'inherit' });
for (let i = 0; i < 50 && !(await fetch(`${SITE}ready`).catch(() => null)); i++)
  await new Promise((done) => setTimeout(done, 100));

const browser = await launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
await context.addInitScript(() => localStorage.setItem('holobiont.graduated', 'yes'));
const { page, problems } = await openPage(context, SITE);
const shoot = camera(page, folder);
const press = (hasText) => page.locator('#title button', { hasText }).first().click();

await press('Share your weather');
await press('Other kinds of neighbour');
await shoot('kinds');
await press('Look in on the machines');
await page.locator('#sheet h2', { hasText: 'Only machines' }).waitFor();
await page.waitForTimeout(3000);
await shoot('only-machines');
await page.locator('#sheet button', { hasText: 'Close' }).click();
const { machinesOnly } = await (await fetch(`${SITE}api/regions`)).json();
if (machinesOnly.worlds.length !== 4) problems.push('the colony is missing a world');

await press('My lighthouse, its reef');
await page.locator('#tide-name', { hasText: 'beside a machine' }).waitFor();
await page.waitForTimeout(4000);
await shoot('beside');
await page.locator('#leave').click();
await press('Ask for the reveal');
await page.locator('#sheet h2', { hasText: 'What passed between' }).waitFor();
await shoot('reveal');
await browser.close();
server.kill('SIGTERM');
finish(problems);
