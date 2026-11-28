import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildCopyFile, parseCopyFile, pickupReference, sealRecord, sealWords, type HandoverRecord } from 'core';
import { describe, expect, it, vi } from 'vitest';
import { photoFromResult } from '../src/photo.js';
import { analysePair, copyKind, linkedReturnTemplate, startReturn } from '../src/rental.js';
import { createLibraryScreen } from '../src/screens/library.js';
import { createPickScreen } from '../src/screens/pick.js';
import { copyFileName } from '../src/share.js';
import { openStore } from '../src/store.js';
import { sampleReturn, samplePickup, type SamplePhotos } from '../src/templates/rental-sample.js';
import { sampleRecord } from '../src/templates/sample.js';
import { checkCopy } from '../src/verify/check.js';
import { createVerifyPage } from '../src/verify/page.js';
import { renderForm } from '../src/form/index.js';

const fakePhoto = (name: string) => photoFromResult({ dataBase64: btoa(name), width: 4, height: 3 });
const photos: SamplePhotos = {
  pickupFront: fakePhoto('pickup-front'),
  pickupBack: fakePhoto('pickup-back'),
  returnFront: fakePhoto('return-front'),
  returnBack: fakePhoto('return-back'),
};

const seal = (record: HandoverRecord, at: string): HandoverRecord => {
  const result = sealRecord(record, at);
  if (!result.ok) throw new Error(result.problems.join('; '));
  return result.record;
};
const html = (record: HandoverRecord): string => buildCopyFile(record, { title: 'Press', paper: 'carbon' });
const file = (record: HandoverRecord, name = copyFileName(record)): File => new File([html(record)], name, { type: 'text/html' });

const pickup = seal(samplePickup(photos), '2026-11-27T09:00:00Z');
const ret = seal(sampleReturn(pickup, photos), '2026-11-27T09:30:00Z');
const otherPickup = seal({ ...samplePickup(photos), fields: samplePickup(photos).fields.map((f) => (f.id === 'item' ? { ...f, value: 'Cargo trailer, 3 m' } : f)) }, '2026-11-27T08:00:00Z');

/** Changes one text of the record element only, as a person editing the file would. */
function editRecord(text: string, from: string, to: string): string {
  const open = '<script id="record" type="application/json">';
  const start = text.indexOf(open) + open.length;
  const end = text.indexOf('</script>', start);
  const json = text.slice(start, end);
  expect(json).toContain(from);
  return text.slice(0, start) + json.replace(from, to) + text.slice(end);
}

async function check(...files: File[]): Promise<HTMLElement> {
  const page = createVerifyPage();
  document.body.append(page.element);
  await page.loadFiles(files);
  return page.element;
}
const text = (root: HTMLElement, role: string) => root.querySelector(`[data-role="${role}"]`)?.textContent;

describe('the return of a pickup', () => {
  it('carries the item, the people and the pickup seal, and starts with no photo and no signature', () => {
    const start = startReturn(pickup);
    expect(start.form.templateId).toBe('rental-return');
    expect(start.parties).toEqual(pickup.parties);
    expect(start.fields.find((f) => f.id === 'item')?.value).toBe('Cargo trailer, 2 m');
    expect(pickupReference(start)).toBe(pickup.seal);
    expect(start.photos).toEqual([]);
    expect(start.signatures).toEqual([]);
    expect(start.sealedAt).toBeNull();
  });

  it('needs a sealed pickup', () => {
    expect(() => startReturn(samplePickup(photos))).toThrow(TypeError);
    expect(() => startReturn(seal(sampleRecord, '2026-11-16T09:30:00Z'))).toThrow(TypeError);
  });

  it('shows the pickup seal as text that cannot be edited', () => {
    const form = renderForm(startReturn(pickup), { mode: 'edit', template: linkedReturnTemplate, onChange: () => undefined });
    const line = form.querySelector('[data-field="pickup-seal"]');
    expect(line?.querySelector('input')).toBeNull();
    expect(line?.querySelector('.value')?.textContent).toBe(sealWords(pickup.seal as string));
    expect(form.querySelector('[data-field="item"] input')).not.toBeNull();
  });

  it('names the two copy files by their event, and an old copy as before', () => {
    expect(copyKind(pickup)).toBe('pickup');
    expect(copyKind(ret)).toBe('return');
    expect(copyFileName(pickup)).toMatch(/^pickup-[a-z]+-[a-z]+\.html$/);
    expect(copyFileName(ret)).toMatch(/^return-[a-z]+-[a-z]+\.html$/);
    expect(copyFileName(seal(sampleRecord, '2026-11-16T09:30:00Z'))).toMatch(/^copy-[a-z]+-[a-z]+\.html$/);
  });
});

describe('file parsing of the two copies', () => {
  it('each file alone is a valid copy with its own seal, and the return keeps the pickup seal inside its record', () => {
    for (const record of [pickup, ret]) {
      const parsed = parseCopyFile(html(record));
      expect(parsed.ok).toBe(true);
      const checked = checkCopy(html(record));
      expect(checked.ok && checked.verdict).toBe('matches');
    }
    const parsed = parseCopyFile(html(ret));
    expect(parsed.ok && pickupReference(parsed.record)).toBe(pickup.seal);
    expect(html(ret)).toContain(pickup.seal as string);
  });

  it('refuses a return whose reference is not a seal, in the file itself', () => {
    const broken = editRecord(html(ret), pickup.seal as string, 'not-a-seal');
    const parsed = parseCopyFile(broken);
    expect(parsed.ok).toBe(false);
    expect(!parsed.ok && parsed.error).toBe('bad_record');
  });
});

describe('the pair on the Check a copy page', () => {
  it('reports a clean linked pair, with dates, integrity, notes and photos for each', async () => {
    const root = await check(file(pickup), file(ret));
    expect(root.querySelector('[data-role="rental-pair"]')?.getAttribute('data-status')).toBe('matched');
    expect(text(root, 'pair-status')).toContain('Matched pair');
    expect(text(root, 'pickup-sealed')).toBe('27 November 2026, 09:00 UTC');
    expect(text(root, 'return-sealed')).toBe('27 November 2026, 09:30 UTC');
    expect(text(root, 'pickup-integrity')).toBe('Seal matches');
    expect(text(root, 'return-integrity')).toBe('Seal matches');
    expect(text(root, 'pair-same-day')).toContain('same day');
    const notes = root.querySelector('[data-role="pair-notes"]') as HTMLElement;
    expect(notes.querySelector('[data-line="damage"]')?.textContent).toContain('One scratch on the left panel');
    expect(notes.querySelector('[data-line="damage"]')?.textContent).toContain('New dent at the rear corner');
    expect(text(root, 'damage-answer')).toContain('Which damage was already there at pickup?');
    const alts = [...root.querySelectorAll('[data-role="pair-photos"] img')].map((i) => i.getAttribute('alt'));
    expect(alts).toHaveLength(4);
    expect(alts[0]).toBe('Pickup: Photo, front, sealed 2026-11-27T09:00:00Z');
    expect(alts[1]).toBe('Return: Photo, front, sealed 2026-11-27T09:30:00Z');
    root.remove();
  });

  it('gives the same answer when the files come in the other order', async () => {
    const root = await check(file(ret), file(pickup));
    expect(root.querySelector('[data-role="rental-pair"]')?.getAttribute('data-status')).toBe('matched');
    expect(text(root, 'pickup-sealed')).toBe('27 November 2026, 09:00 UTC');
    expect(text(root, 'return-sealed')).toBe('27 November 2026, 09:30 UTC');
    root.remove();
  });

  it('does not report a pair when one copy was changed after sealing', async () => {
    const edited = editRecord(html(pickup), 'One scratch on the left panel', 'No damage');
    const root = await check(new File([edited], 'pickup-edited.html'), file(ret));
    expect(root.querySelector('[data-role="rental-pair"]')?.getAttribute('data-status')).toBe('not-matched');
    expect(text(root, 'pickup-integrity')).toBe('Changed after sealing');
    expect(text(root, 'pair-reasons')).toContain('The pickup copy: Changed after sealing');
    expect(root.textContent).not.toContain('Matched pair');
    root.remove();
  });

  it('does not report a pair when the pickup seal inside the return was edited', async () => {
    const edited = editRecord(html(ret), pickup.seal as string, otherPickup.seal as string);
    const root = await check(file(pickup), new File([edited], 'return-edited.html'));
    expect(root.querySelector('[data-role="rental-pair"]')?.getAttribute('data-status')).toBe('not-matched');
    expect(text(root, 'return-integrity')).toBe('Changed after sealing');
    root.remove();
  });

  it('does not report a pair for a return of another pickup', async () => {
    const root = await check(file(otherPickup), file(ret));
    expect(root.querySelector('[data-role="rental-pair"]')?.getAttribute('data-status')).toBe('not-matched');
    expect(text(root, 'pair-reasons')).toContain('refers to another pickup');
    root.remove();
  });

  it('does not report a pair for the wrong kinds of copy', async () => {
    const root = await check(file(pickup), file(otherPickup));
    expect(root.querySelector('[data-role="rental-pair"]')?.getAttribute('data-status')).toBe('not-matched');
    expect(text(root, 'pair-reasons')).toContain('not one pickup and its return');
    root.remove();
  });

  it('names the pickup that a lone return refers to', async () => {
    const root = await check(file(ret));
    expect(text(root, 'pickup-link')).toContain('Choose that pickup copy too');
    expect(root.querySelector('[data-role="rental-pair"]')).toBeNull();
    root.remove();
  });

  it('leaves an old standalone receipt and an old pair of receipts as they were', async () => {
    const old = seal(sampleRecord, '2026-11-16T09:30:00Z');
    const demo = readFileSync(resolve(import.meta.dirname, '..', '..', 'mcp', 'demo', 'rental-return-good.html'), 'utf8');
    const lone = await check(file(old));
    expect(text(lone, 'verdict')).toBe('Seal matches');
    expect(lone.querySelector('[data-role="rental-pair"]')).toBeNull();
    lone.remove();
    const two = await check(file(old), new File([demo], 'demo.html'));
    expect(two.querySelector('[data-role="rental-pair"]')).toBeNull();
    expect(text(two, 'verdict')).toBe('First copy: Seal matches');
    two.remove();
  });
});

describe('analysePair', () => {
  const side = (record: HandoverRecord) => ({ record, verdict: 'matches' as const });

  it('accepts either order and names the roles', () => {
    for (const [a, b] of [[pickup, ret], [ret, pickup]] as const) {
      const view = analysePair(side(a), side(b));
      expect(view?.verified).toBe(true);
      expect(view?.pickup?.record.seal).toBe(pickup.seal);
      expect(view?.ret?.record.seal).toBe(ret.seal);
    }
  });

  it('refuses a return sealed before its pickup', () => {
    const early = seal(sampleReturn(pickup, photos), '2026-11-26T09:30:00Z');
    const view = analysePair(side(pickup), side(early));
    expect(view?.verified).toBe(false);
    expect(view?.reasons).toContain('The return was sealed before the pickup.');
  });

  it('refuses a different item', () => {
    const changed = seal(
      { ...sampleReturn(pickup, photos), fields: sampleReturn(pickup, photos).fields.map((f) => (f.id === 'item' ? { ...f, value: 'Bicycle' } : f)) },
      '2026-11-27T09:30:00Z',
    );
    expect(analysePair(side(pickup), side(changed))?.reasons.join(' ')).toContain('Different item');
  });

  it('is null for copies that are not part of a rental pair', () => {
    const old = seal(sampleRecord, '2026-11-16T09:30:00Z');
    expect(analysePair(side(old), side(old))).toBeNull();
  });
});

describe('the buttons of the rental', () => {
  it('the first screen has the pickup start and the sample, apart from the five forms', () => {
    const onPick = vi.fn();
    const onRentalSample = vi.fn();
    const screen = createPickScreen({ onPick, onSample: () => undefined, onRentalSample });
    document.body.append(screen.element);
    (screen.element.querySelector('[data-control="rental-start"]') as HTMLButtonElement).click();
    (screen.element.querySelector('[data-control="rental-sample"]') as HTMLButtonElement).click();
    expect(onPick).toHaveBeenCalledWith('rental-pickup');
    expect(onRentalSample).toHaveBeenCalledTimes(1);
    screen.element.remove();
  });

  it('the Library offers Start return on a saved pickup only', async () => {
    const store = await openStore({ idb: null });
    await store.saveSealed(pickup);
    await store.saveSealed(seal(sampleRecord, '2026-11-16T09:30:00Z'));
    const onStartReturn = vi.fn();
    const screen = createLibraryScreen({ store, onOpen: () => undefined, onTearOff: () => undefined, onBack: () => undefined, onStartReturn });
    await screen.ready;
    document.body.append(screen.element);
    const buttons = screen.element.querySelectorAll<HTMLButtonElement>('[data-control^="start-return-"]');
    expect(buttons).toHaveLength(1);
    buttons[0]?.click();
    expect(onStartReturn).toHaveBeenCalledWith(pickup.seal);
    screen.element.remove();
  });
});
