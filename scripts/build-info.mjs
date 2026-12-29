import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/** The commit this build came from. Marked "-dirty" when the tree has uncommitted changes. */
export function buildInfo() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  try {
    const dirty = git('status', '--porcelain') === '' ? '' : '-dirty';
    return { version, sha: git('rev-parse', 'HEAD') + dirty };
  } catch {
    return { version, sha: 'unknown' };
  }
}
