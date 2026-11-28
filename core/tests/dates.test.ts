import { describe, expect, it } from 'vitest';
import { buildCopyFile, parseCopyFile, readableDate, sealRecord, sealWords, verifyRecord, type HandoverRecord } from '../src/index.js';

const seal = (record: HandoverRecord, at: string): HandoverRecord => {
  const r = sealRecord(record, at);
  if (!r.ok) throw new Error(r.problems.join('; '));
  return r.record;
};
const base = (id: string, templateId: string, extra: HandoverRecord['fields']): HandoverRecord => ({
  format: 1,
  form: { templateId, title: id },
  sealedAt: null,
  parties: { giver: 'Ann', receiver: 'Bo' },
  fields: [{ id: 'item', label: 'Item', kind: 'text', value: 'Trailer' }, ...extra],
  photos: [],
  signatures: [],
});

describe('readableDate', () => {
  it('writes the signed day and clock, with no shift across a day edge', () => {
    expect(readableDate('2026-11-27T23:59:00Z')).toBe('27 November 2026, 23:59 UTC');
    expect(readableDate('2026-01-01T00:00:00Z')).toBe('1 January 2026, 00:00 UTC');
    expect(readableDate('2026-03-05T10:15:30+02:00')).toBe('5 March 2026, 10:15 +02:00');
    expect(readableDate('2026-03-05')).toBe('5 March 2026');
  });
  it('returns an empty text for anything else, and invents nothing', () => {
    for (const bad of ['', 'yesterday', '2026-13-01T00:00:00Z', '2026-11-00', null, undefined]) expect(readableDate(bad)).toBe('');
  });
});

describe('a return copy file with a pickup reference', () => {
  const pickup = seal(base('Rental pickup', 'rental-pickup', []), '2026-11-27T23:30:00Z');
  const ref = pickup.seal as string;
  const ret = seal(
    base('Rental return', 'rental-return', [
      { id: 'pickup-seal', label: 'Pickup seal', kind: 'text', value: ref },
      { id: 'pickup-date', label: 'Pickup date', kind: 'text', value: '2026-11-27T23:30:00Z' },
    ]),
    '2026-11-28T08:00:00Z',
  );
  const html = buildCopyFile(ret, { title: 'x', paper: 'top' });

  it('leads with the four seal words and the readable date, and keeps the full seal in the record', () => {
    expect(html).toContain(`<span class="ref-words">${sealWords(ref)}</span>`);
    expect(html).toContain('<time datetime="2026-11-27T23:30:00Z">27 November 2026, 23:30 UTC</time>');
    const parsed = parseCopyFile(html);
    expect(parsed.ok && parsed.record.fields.find((f) => f.id === 'pickup-seal')?.value).toBe(ref);
    expect(verifyRecord(ret)).toBe('matches');
  });

  it('the check script in the file holds the date formatter built from dates.ts', () => {
    expect(html).toContain('function readableDate');
  });

  it('an old return without the date line still builds and verifies', () => {
    const old = seal(base('Rental return', 'rental-return', [{ id: 'pickup-seal', label: 'Pickup seal', kind: 'text', value: ref }]), '2026-11-28T08:00:00Z');
    const text = buildCopyFile(old, { title: 'x', paper: 'top' });
    expect(text).not.toContain('<time');
    expect(verifyRecord(old)).toBe('matches');
  });
});