import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { GuideReply } from '@holobiont/protocol';
import { HOME_GUIDE, readGuide } from '@holobiont/scientist';

/** The raw text of a guide and git's fingerprint of it, or null when it could not be read this time. */
export type GuideReader = () => Promise<{ readonly text: string; readonly revision: string } | null>;

/**
 * Keeps the field guide every scientist works from. A new one is read through the connector and checked before use. If
 * that fails, the last good one stays, and it always says plainly which of the three it is using.
 */
export class Library {
  current: GuideReply = { guide: HOME_GUIDE, source: 'packed', revision: null, readAt: null };

  constructor(
    private readonly file: string,
    private readonly read: GuideReader,
  ) {}

  async refresh(): Promise<void> {
    if (this.current.source === 'packed') await this.restore();
    const found = await this.read().catch(() => null);
    if (!found) {
      // What was read earlier is still good, but it is no longer fresh.
      if (this.current.source === 'connector') this.current = { ...this.current, source: 'saved' };
      return;
    }
    const guide = readGuide(found.text);
    if (!guide) {
      console.error(
        `The field guide at ${found.revision.slice(0, 12)} was refused: it is not a valid guide.`,
      );
      return;
    }
    const changed = found.revision !== this.current.revision;
    const readAt = new Date().toISOString();
    this.current = { guide, source: 'connector', revision: found.revision, readAt };
    if (!changed) return;
    console.log(`Field guide ${guide.version} read through the connector (${found.revision.slice(0, 12)}).`);
    await this.keep().catch(() => console.error('The field guide could not be saved.'));
  }

  private async keep(): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true });
    await writeFile(`${this.file}.new`, JSON.stringify(this.current));
    await rename(`${this.file}.new`, this.file);
  }

  private async restore(): Promise<void> {
    try {
      const { guide, revision, readAt } = JSON.parse(await readFile(this.file, 'utf8')) as GuideReply;
      const checked = readGuide(JSON.stringify(guide));
      if (checked) this.current = { guide: checked, source: 'saved', revision, readAt };
    } catch {
      // Nothing has been saved yet.
    }
  }
}
