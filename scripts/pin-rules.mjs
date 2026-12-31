import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

/** Records the rule file's hash next to the code that reads it. Run after any deliberate change to the rules. */
const rules = readFileSync(new URL('../rules/tide-family-v1.json', import.meta.url));
const index = new URL('../packages/rules/src/index.ts', import.meta.url);
const hash = createHash('sha256').update(rules).digest('hex');
writeFileSync(index, readFileSync(index, 'utf8').replace(/HASH = '[0-9a-f]+'/, `HASH = '${hash}'`));
console.log(hash);
