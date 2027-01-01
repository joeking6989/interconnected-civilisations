/**
 * Copies the shared worlds to another file while the server keeps running, then proves the copy opens and is whole.
 * To restore: stop the server, put the copy where DATA_FILE points, delete any -wal and -shm files beside it, start.
 * Usage: node scripts/backup.mjs <live file> <new file>
 */
import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const [from, to] = process.argv.slice(2);
if (!from || !to) throw new Error('Usage: node scripts/backup.mjs <live file> <new file>');
if (!existsSync(from)) throw new Error(`There is nothing at ${from}`);
if (existsSync(to)) throw new Error(`${to} already exists, and a backup never overwrites anything`);

const live = new DatabaseSync(from);
live.prepare('VACUUM INTO ?').run(to);
live.close();
const copy = new DatabaseSync(to, { readOnly: true });
const { integrity_check: health } = copy.prepare('PRAGMA integrity_check').get();
const { n } = copy.prepare('SELECT count(*) AS n FROM pairs').get();
copy.close();
if (health !== 'ok') throw new Error(`The copy is damaged: ${health}`);
console.log(`Backed up ${n} shared ${n === 1 ? 'world' : 'worlds'} to ${to}`);
