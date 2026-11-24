// Builds two demo copy files in mcp/demo/ from the rental return fixture.
//   rental-return-good.html     sealed and untouched
//   rental-return-changed.html  the mileage text is changed after sealing, with no new seal and the marks of the good copy
// Run after `npm run build --workspace core`: node mcp/scripts/make-demo-copies.ts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCopyFile, sealRecord } from 'core';
import type { HandoverRecord } from 'core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const fixture = resolve(root, 'core', 'tests', 'fixtures', 'rental-return.json');
const outDir = resolve(root, 'mcp', 'demo');
const SEALED_AT = '2026-11-16T09:30:00Z';
const options = { title: 'Rental return', paper: 'top' } as const;

const record = JSON.parse(readFileSync(fixture, 'utf8')) as HandoverRecord;
const sealed = sealRecord(record, SEALED_AT);
if (!sealed.ok) throw new Error(`make-demo-copies: cannot seal the fixture: ${sealed.problems.join('; ')}`);

// The changed copy is the good copy file, edited as a person would edit it: the mileage text on the page and in
// the record element is changed, and nothing else. The line marks and the seal stay those of the good copy,
// so that Check shows the Mileage line on its own, as it does for a copy changed after it was made by the app.
const good = buildCopyFile(sealed.record, options);
const replaceOnce = (text: string, from: string, to: string): string => {
  const at = text.indexOf(from);
  if (at < 0 || text.indexOf(from, at + 1) >= 0) throw new Error(`make-demo-copies: expected exactly one ${from}`);
  return text.slice(0, at) + to + text.slice(at + from.length);
};
const changed = replaceOnce(replaceOnce(good, '<dd>48210.5 km</dd>', '<dd>12.5 km</dd>'), '"value":"48210.5"', '"value":"12.5"');
mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, 'rental-return-good.html'), good, 'utf8');
writeFileSync(resolve(outDir, 'rental-return-changed.html'), changed, 'utf8');
console.log(`wrote ${outDir}`);
