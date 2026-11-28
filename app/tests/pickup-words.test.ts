import { sealRecord, type HandoverRecord } from 'core';
import { describe, expect, it } from 'vitest';
import { renderForm } from '../src/form/index.js';
import { analysePair, linkedReturnTemplate, startReturn } from '../src/rental.js';
import { samplePickup } from '../src/templates/rental-sample.js';
import { photoFromResult } from '../src/photo.js';

const photo = (n: string) => photoFromResult({ dataBase64: btoa(n), width: 4, height: 3 });
const sealed = (r: HandoverRecord, at: string): HandoverRecord => {
  const x = sealRecord(r, at);
  if (!x.ok) throw new Error(x.problems.join('; '));
  return x.record;
};
const pickup = sealed(
  samplePickup({ pickupFront: photo('a'), pickupBack: photo('b'), returnFront: photo('c'), returnBack: photo('d') }),
  '2026-11-27T23:30:00Z',
);
const edit = (record: HandoverRecord) =>
  renderForm(record, { mode: 'edit', template: linkedReturnTemplate, onChange: () => undefined });

describe('pickup words and date on the return', () => {
  it('shows four seal words and the date while filling, with the full seal kept in the record', () => {
    const start = startReturn(pickup);
    const form = edit(start);
    expect(form.querySelector('[data-field="pickup-seal"] .value')?.textContent).toMatch(/^[a-z]+-[a-z]+-[a-z]+-[a-z]+$/);
    expect(form.querySelector('[data-field="pickup-date"] .value')?.textContent).toBe('27 November 2026, 23:30 UTC');
    expect(start.fields.find((f) => f.id === 'pickup-seal')?.value).toBe(pickup.seal);
    expect(start.fields.find((f) => f.id === 'pickup-date')?.value).toBe('2026-11-27T23:30:00Z');
    expect(form.textContent).not.toContain(pickup.seal as string);
  });

  it('leaves out the date line for an older return that has none, and makes up no date', () => {
    const old = startReturn(pickup);
    old.fields = old.fields.filter((f) => f.id !== 'pickup-date');
    const form = edit(old);
    expect(form.querySelector('[data-field="pickup-date"]')).toBeNull();
    expect(form.querySelector('[data-field="pickup-seal"] .value')?.textContent).not.toBe('');
  });

  it('a pair check names a return whose stated pickup date is not this pickup', () => {
    const ret = sealed(startReturn(pickup), '2026-11-28T08:00:00Z');
    const wrong = { ...ret, fields: ret.fields.map((f) => (f.id === 'pickup-date' ? { ...f, value: '2026-11-20T09:00:00Z' } : f)) };
    const view = analysePair({ record: pickup, verdict: 'matches' }, { record: wrong, verdict: 'matches' });
    expect(view?.reasons.join(' ')).toContain('20 November 2026');
    const ok = analysePair({ record: pickup, verdict: 'matches' }, { record: ret, verdict: 'matches' });
    expect(ok?.verified).toBe(true);
  });
});

describe('the note box', () => {
  const heightOf = (area: HTMLTextAreaElement) => area.style.height;
  it('is a text area that sets its height from its content on typing and on a prefilled value', () => {
    const record = startReturn(pickup);
    record.fields.push({ id: 'damage', label: 'Damage notes', kind: 'text', value: 'Old scratch ' + 'x'.repeat(300) });
    const form = edit(record);
    document.body.append(form);
    const area = form.querySelector('textarea[data-control="field-damage"]') as HTMLTextAreaElement;
    expect(area).not.toBeNull();
    expect(area.value).toContain('Old scratch');
    expect(heightOf(area)).toMatch(/px$/);
    Object.defineProperty(area, 'scrollHeight', { configurable: true, get: () => 180 });
    area.value = 'a\nb\nc\nd\ne\nf';
    area.dispatchEvent(new Event('input'));
    expect(heightOf(area)).toBe('180px');
    form.remove();
  });
});