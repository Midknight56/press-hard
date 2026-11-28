import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildCopyFile, findChangedLines, parseCopyFile, sealRecord, sealWords } from '../src/index.js';
import type { HandoverRecord } from '../src/index.js';
import { PICKUP_DATE_FIELD, PICKUP_SEAL_FIELD } from '../src/rental.js';

const here = dirname(fileURLToPath(import.meta.url));
const base = JSON.parse(readFileSync(resolve(here, 'fixtures', 'rental-return.json'), 'utf8')) as HandoverRecord;
const HASH = 'ab'.repeat(32);

const sealed = (withDate: boolean): HandoverRecord => {
  const fields = [...base.fields, { id: PICKUP_SEAL_FIELD, label: 'Pickup seal', kind: 'text' as const, value: HASH }];
  if (withDate) fields.push({ id: PICKUP_DATE_FIELD, label: 'Pickup date', kind: 'text' as const, value: '2026-11-27T09:00:00Z' });
  const result = sealRecord({ ...base, fields }, '2026-11-27T09:05:00Z');
  if (!result.ok) throw new Error(result.problems.join('; '));
  return result.record;
};

const modernLine = `<span class="ref-words">${sealWords(HASH)}</span> <span class="ref-hash">${HASH}</span>`;
const legacyLine = (hash: string): string => `<dt>Pickup seal</dt><dd>${hash}</dd>`;
const modernDd = `<dt>Pickup seal</dt><dd>${modernLine}</dd>`;

const changed = (record: HandoverRecord, edit: (html: string) => string): string[] | null => {
  const html = edit(buildCopyFile(record, { title: 'Copy', paper: 'carbon' }));
  const parsed = parseCopyFile(html);
  if (!parsed.ok) throw new Error('copy does not parse');
  return findChangedLines(html, parsed.record);
};
const toLegacy = (hash: string) => (html: string): string => {
  expect(html).toContain(modernDd);
  return html.replace(modernDd, legacyLine(hash));
};

describe('a return made before the pickup words existed', () => {
  it('passes with the old plain full hash and no pickup date', () => {
    expect(changed(sealed(false), toLegacy(HASH))).toEqual([]);
  });

  it('fails when the old visible hash differs from the signed one', () => {
    expect(changed(sealed(false), toLegacy('cd'.repeat(32)))).toEqual([`fields.${PICKUP_SEAL_FIELD}`]);
    expect(changed(sealed(false), toLegacy(HASH.slice(0, 63)))).toEqual([`fields.${PICKUP_SEAL_FIELD}`]);
  });
});

describe('a modern return with the signed pickup date', () => {
  it('passes with the modern words and hash', () => {
    expect(changed(sealed(true), (h) => h)).toEqual([]);
  });

  it('fails when the visible words are changed', () => {
    const words = sealWords(HASH);
    const other = sealWords('cd'.repeat(32));
    expect(other).not.toBe(words);
    expect(changed(sealed(true), (h) => h.replace(`<span class="ref-words">${words}`, `<span class="ref-words">${other}`))).toEqual([`fields.${PICKUP_SEAL_FIELD}`]);
    expect(changed(sealed(false), (h) => h.replace(`<span class="ref-words">${words}`, `<span class="ref-words">${other}`))).toEqual([`fields.${PICKUP_SEAL_FIELD}`]);
  });

  it('does not accept the old plain shape', () => {
    expect(changed(sealed(true), toLegacy(HASH))).toEqual([`fields.${PICKUP_SEAL_FIELD}`]);
  });
});