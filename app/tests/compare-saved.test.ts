import { buildCopyFile, sealRecord, sealWords, type HandoverRecord } from 'core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLibraryScreen } from '../src/screens/library.js';
import { openStore, type Store } from '../src/store.js';
import { sampleRecord } from '../src/templates/sample.js';
import { createVerifyPage } from '../src/verify/page.js';
import { loadSaved, savedSealFromHash } from '../src/verify/saved.js';

function sealed(time: string, giver: string): HandoverRecord {
  const r = sealRecord({ ...sampleRecord, parties: { ...sampleRecord.parties, giver } }, time);
  if (!r.ok) throw new Error('did not seal');
  return r.record;
}

const saved = sealed('2026-11-16T09:30:00Z', 'Mara Oduya');
const savedSeal = saved.seal as string;
const savedWords = sealWords(savedSeal);
const copyText = (record: HandoverRecord) => buildCopyFile(record, { title: 'Press Hard', paper: 'carbon' });
const file = (text: string, name: string) => new File([text], name, { type: 'text/html' });

/** The same edit the browser tests make: one value inside the record element, so the seal no longer matches. */
function changeMileage(text: string, to: string): string {
  const start = text.indexOf('<script id="record"');
  const end = text.indexOf('</script>', start);
  const record = text.slice(start, end);
  const edited = record.replace(/("id":"mileage"[^}]*?"value":")[^"]*(")/, `$1${to}$2`);
  expect(edited).not.toBe(record);
  return text.slice(0, start) + edited + text.slice(end);
}

const savedFile = () => file(copyText(saved), 'saved.html');
const sameCopy = () => file(copyText(saved), 'received.html');
const changedCopy = () => file(changeMileage(copyText(saved), '999.5'), 'received-changed.html');

let page: ReturnType<typeof createVerifyPage>;
const q = (sel: string) => page.element.querySelector(sel) as HTMLElement | null;
const text = (sel: string) => q(sel)?.textContent ?? null;

beforeEach(() => {
  document.body.replaceChildren();
  page = createVerifyPage();
  document.body.append(page.element);
});

describe('verify page takes a saved record as the first copy', () => {
  it('labels it Your saved copy with its seal words and asks for the received copy only', () => {
    page.useSaved(saved);
    expect(text('[data-role="saved-copy"]')).toContain('Your saved copy');
    expect(text('[data-role="saved-copy"]')).toContain(savedWords);
    expect(q('[data-role="saved-missing"]')).toBeNull();
    expect(text('.file-button')).toBe('Choose the received copy');
    expect((q('[data-control="verify-file"]') as HTMLInputElement).multiple).toBe(false);
  });

  it('shows no verdict until the received copy is chosen', () => {
    page.useSaved(saved);
    expect(q('[data-role="verdict"]')).toBeNull();
    expect(q('[data-role="error"]')).toBeNull();
  });

  it('marks only Mileage when the received copy has a changed mileage, saved copy first', async () => {
    page.useSaved(saved);
    await page.loadFiles([changedCopy()]);
    expect(text('[data-role="verdict"]')).toBe('First copy: Seal matches');
    expect(text('[data-role="verdict-b"]')).toBe('Second copy: Changed after sealing');
    expect(page.element.querySelectorAll('.line.changed')).toHaveLength(1);
    expect(q('[data-field="mileage"]')?.classList.contains('changed')).toBe(true);
    expect(text('[data-field="mileage"] [data-role="diff"]')).toBe('Value: first copy 312.5, second copy 999.5');
    expect(text('[data-role="file-names"]')).toBe('received-changed.html');
  });

  it('says the seal matches and the copies are the same for an unchanged received copy', async () => {
    page.useSaved(saved);
    await page.loadFiles([sameCopy()]);
    expect(text('[data-role="verdict"]')).toBe('First copy: Seal matches');
    expect(text('[data-role="verdict-b"]')).toBe('Second copy: Seal matches');
    expect(text('[data-role="same"]')).toBe('These two copies are the same');
    expect(page.element.querySelectorAll('.line.changed')).toHaveLength(0);
  });

  it('gives the same result as choosing the saved copy file and the received file', async () => {
    for (const received of [changedCopy, sameCopy]) {
      const viaSaved = createVerifyPage();
      viaSaved.useSaved(saved);
      await viaSaved.loadFiles([received()]);
      const viaFiles = createVerifyPage();
      await viaFiles.loadFiles([savedFile(), received()]);
      // The form draws a running number into the ids of its labels. The number is not part of the result.
      const result = (p: typeof viaSaved) => p.element.querySelector('.verify-result')?.innerHTML.replace(/line-label-\d+/g, 'line-label-N');
      expect(result(viaSaved)).toBeTruthy();
      expect(result(viaSaved)).toBe(result(viaFiles));
    }
  });

  it('refuses more than one received file and keeps the saved copy', async () => {
    page.useSaved(saved);
    await page.loadFiles([sameCopy(), changedCopy()]);
    expect(text('[data-role="too-many"]')).toBe('Choose one copy file. Your saved copy is the first.');
    expect(q('[data-role="verdict"]')).toBeNull();
    expect(q('[data-role="saved-copy"]')).not.toBeNull();
  });

  it('keeps the error line of a received file that is not a copy', async () => {
    page.useSaved(saved);
    await page.loadFiles([file('hello', 'notes.html')]);
    expect(text('[data-role="error"]')).toBe('This file is not a copy file');
  });
});

describe('verify page, saved record is gone', () => {
  it('says so in plain words and keeps the two file route', async () => {
    page.showSavedMissing();
    expect(text('[data-role="saved-missing"]')).toBe(
      'This saved copy is not on this device any more. Choose the copy files yourself.',
    );
    expect(q('[data-role="saved-copy"]')).toBeNull();
    expect((q('[data-control="verify-file"]') as HTMLInputElement).multiple).toBe(true);
    expect(text('.file-button')).toBe('Choose a copy file');
    await page.loadFiles([savedFile(), changedCopy()]);
    expect(text('[data-role="verdict"]')).toBe('First copy: Seal matches');
    expect(text('[data-role="verdict-b"]')).toBe('Second copy: Changed after sealing');
    expect(page.element.querySelectorAll('.line.changed')).toHaveLength(1);
  });
});

describe('the address and the store', () => {
  it('reads a saved seal from the hash and nothing else', () => {
    expect(savedSealFromHash(`#saved=${savedSeal}`)).toBe(savedSeal);
    expect(savedSealFromHash('#saved=abc')).toBeNull();
    expect(savedSealFromHash(`#saved=${savedSeal.toUpperCase()}`)).toBeNull();
    expect(savedSealFromHash('#compare')).toBeNull();
    expect(savedSealFromHash('')).toBeNull();
  });

  it('loads a stored record into the page', async () => {
    const store = await openStore({ idb: null, onNotice: () => undefined });
    await store.saveSealed(saved);
    await loadSaved(page, store, savedSeal);
    expect(text('[data-role="saved-copy"]')).toContain(savedWords);
  });

  it('says the record is gone when the store has no record of that seal', async () => {
    const store = await openStore({ idb: null, onNotice: () => undefined });
    await loadSaved(page, store, savedSeal);
    expect(q('[data-role="saved-missing"]')).not.toBeNull();
    expect(q('[data-role="saved-copy"]')).toBeNull();
  });

  it('says the record is gone when the store fails', async () => {
    const store = await openStore({ idb: null, onNotice: () => undefined });
    store.getSealed = () => Promise.reject(new Error('broken'));
    await loadSaved(page, store, savedSeal);
    expect(q('[data-role="saved-missing"]')).not.toBeNull();
  });
});

describe('Library button Compare with a copy', () => {
  let store: Store;
  let library: ReturnType<typeof createLibraryScreen>;
  const onCompare = vi.fn<(seal: string) => void>();

  beforeEach(async () => {
    onCompare.mockReset();
    store = await openStore({ idb: null, onNotice: () => undefined });
    await store.saveSealed(saved);
    library = createLibraryScreen({ store, onOpen: () => undefined, onTearOff: () => undefined, onBack: () => undefined, onCompare });
    document.body.append(library.element);
    await library.ready;
  });
  afterEach(() => library.element.remove());

  const button = () => library.element.querySelector(`[data-control="compare-${savedSeal.slice(0, 8)}"]`) as HTMLButtonElement;

  it('is a button with the visible text and an accessible name that holds the seal words', () => {
    expect(button().tagName).toBe('BUTTON');
    expect(button().type).toBe('button');
    expect(button().textContent).toBe('Compare with a copy');
    expect(button().getAttribute('aria-label')).toBe(`Compare with a copy, ${savedWords}`);
    expect(button().tabIndex).toBeGreaterThanOrEqual(0);
    expect(button().closest('[data-role="record"]')).not.toBeNull();
  });

  it('sits after Tear off in the row', () => {
    const row = button().closest('[data-role="record"]') as HTMLElement;
    const controls = [...row.querySelectorAll('button')].map((b) => b.textContent);
    expect(controls.indexOf('Compare with a copy')).toBeGreaterThan(controls.indexOf('Tear off'));
  });

  it('calls onCompare with the seal of its row', () => {
    button().click();
    expect(onCompare).toHaveBeenCalledWith(savedSeal);
  });
});
