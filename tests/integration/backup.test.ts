import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { canonical, stepLink } from '@holobiont/simulation';
import { Store } from '../../apps/server/src/store';

let folder: string;
beforeEach(() => (folder = mkdtempSync(join(tmpdir(), 'backup-'))));
afterEach(() => rmSync(folder, { recursive: true, force: true }));
const backup = (...files: string[]) =>
  execFileSync('node', ['--disable-warning=ExperimentalWarning', 'scripts/backup.mjs', ...files], {
    encoding: 'utf8',
    stdio: 'pipe',
  });

it('copies worlds while they are being played, and the copy opens to the same seat and the same beat', () => {
  const [live, copy] = [join(folder, 'live.sqlite'), join(folder, 'copy.sqlite')];
  const store = new Store(live);
  const { seat } = store.open('coast');
  const { pair } = store.claim(seat) ?? { pair: '' };
  const state = store.load(pair);
  const taken = { coast: [], reef: [], sky: [], leaf: [] };
  const step = stepLink(state, taken);
  const outcomes = { coast: [], reef: [], sky: [], leaf: [] };
  store.saveBeat(pair, { beat: 0, state: step.state, intents: taken, outcomes, sent: [], settled: [] });
  expect(backup(live, copy)).toContain('1 shared world');

  // The live world moves on. The copy does not.
  const later = stepLink(step.state, taken).state;
  store.saveBeat(pair, { beat: 1, state: later, intents: taken, outcomes, sent: [], settled: [] });
  store.close();
  const restored = new Store(copy);
  expect(restored.claim(seat)?.pair).toBe(pair);
  expect(canonical(restored.load(pair))).toBe(canonical(step.state));
  restored.close();
  expect(() => backup(live, copy)).toThrow(/never overwrites/);
});
