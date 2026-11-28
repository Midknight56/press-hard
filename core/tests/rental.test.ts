import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseCopyFile, buildCopyFile, sealRecord, validateRecord, verifyRecord } from '../src/index.js';
import type { HandoverRecord } from '../src/index.js';
import { pickupReference, PICKUP_SEAL_FIELD } from '../src/rental.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string): HandoverRecord =>
  JSON.parse(readFileSync(resolve(here, 'fixtures', name), 'utf8')) as HandoverRecord;

const seal = (record: HandoverRecord, at: string): HandoverRecord => {
  const result = sealRecord(record, at);
  if (!result.ok) throw new Error(result.problems.join('; '));
  return result.record;
};

const pickup = (): HandoverRecord => ({
  ...fixture('rental-return.json'),
  form: { templateId: 'rental-pickup', title: 'Rental pickup' },
});
const returnOf = (p: HandoverRecord, value: string = p.seal as string): HandoverRecord => ({
  ...fixture('rental-return.json'),
  fields: [
    ...fixture('rental-return.json').fields,
    { id: PICKUP_SEAL_FIELD, label: 'Pickup seal', kind: 'text', value },
  ],
});

describe('the pickup seal line of a rental return', () => {
  const sealedPickup = seal(pickup(), '2026-11-27T09:00:00Z');

  it('is covered by the seal of the return', () => {
    const ret = seal(returnOf(sealedPickup), '2026-11-27T09:05:00Z');
    expect(pickupReference(ret)).toBe(sealedPickup.seal);
    expect(verifyRecord(ret)).toBe('matches');
    const other = seal(returnOf(sealedPickup, 'a'.repeat(64)), '2026-11-27T09:05:00Z');
    expect(other.seal).not.toBe(ret.seal);
    const edited = { ...ret, fields: ret.fields.map((f) => (f.id === PICKUP_SEAL_FIELD ? { ...f, value: 'b'.repeat(64) } : f)) };
    expect(verifyRecord(edited)).toBe('changed');
  });

  it('survives a copy file round trip', () => {
    const ret = seal(returnOf(sealedPickup), '2026-11-27T09:05:00Z');
    const parsed = parseCopyFile(buildCopyFile(ret, { title: 'Copy', paper: 'carbon' }));
    expect(parsed.ok && pickupReference(parsed.record)).toBe(sealedPickup.seal);
  });

  it('refuses a value that is not a seal, a wrong kind and a wrong template', () => {
    expect(validateRecord(returnOf(sealedPickup, 'not a seal')).join('\n')).toContain('64 lower case hex');
    expect(validateRecord(returnOf(sealedPickup, 'A'.repeat(64))).length).toBeGreaterThan(0);
    const choice = returnOf(sealedPickup);
    choice.fields = choice.fields.map((f) => (f.id === PICKUP_SEAL_FIELD ? { ...f, kind: 'number' as const } : f));
    expect(validateRecord(choice).join('\n')).toContain('must be a text line');
    const wrongForm = { ...returnOf(sealedPickup), form: { templateId: 'key-handover', title: 'Key handover' } };
    expect(validateRecord(wrongForm).join('\n')).toContain('only a rental-return form');
    const onPickup = { ...pickup(), fields: [...pickup().fields, { id: PICKUP_SEAL_FIELD, label: 'x', kind: 'text' as const, value: 'a'.repeat(64) }] };
    expect(validateRecord(onPickup).length).toBeGreaterThan(0);
  });

  it('refuses a return that refers to its own seal', () => {
    const ret = seal(returnOf(sealedPickup), '2026-11-27T09:05:00Z');
    const self = { ...ret, fields: ret.fields.map((f) => (f.id === PICKUP_SEAL_FIELD ? { ...f, value: ret.seal as string } : f)) };
    expect(validateRecord(self).join('\n')).toContain('its own seal');
  });

  it('leaves an old standalone rental return valid, sealed and without a reference', () => {
    const old = seal(fixture('rental-return.json'), '2026-11-16T10:30:00Z');
    expect(validateRecord(old)).toEqual([]);
    expect(pickupReference(old)).toBeNull();
    expect(verifyRecord(old)).toBe('matches');
  });
});
