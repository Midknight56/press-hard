import { parseCopyFile, pickupReference } from 'core';
import { describe, expect, it, vi } from 'vitest';
import { photoFromResult } from '../src/photo.js';
import { createLibraryScreen } from '../src/screens/library.js';
import { createPickScreen } from '../src/screens/pick.js';
import { openStore } from '../src/store.js';
import type { SamplePhotos } from '../src/templates/rental-sample.js';
import { buildRentalExample, RENTAL_EXAMPLE_HASH, RENTAL_EXAMPLE_LABEL } from '../src/verify/example.js';
import { createVerifyPage } from '../src/verify/page.js';

const fakePhoto = (name: string) => photoFromResult({ dataBase64: btoa(name), width: 4, height: 3 });
const photos: SamplePhotos = {
  pickupFront: fakePhoto('pickup-front'),
  pickupBack: fakePhoto('pickup-back'),
  returnFront: fakePhoto('return-front'),
  returnBack: fakePhoto('return-back'),
};
const role = (root: ParentNode, name: string) => root.querySelector(`[data-role="${name}"]`);
const control = (root: ParentNode, name: string) => root.querySelector<HTMLButtonElement>(`[data-control="${name}"]`);

describe('compare pickup and return: entries', () => {
  it('the form picker has a compare button and a ready example button, both plainly labeled', () => {
    const onCompare = vi.fn();
    const onCompareExample = vi.fn();
    const screen = createPickScreen({ onPick: vi.fn(), onSample: vi.fn(), onCompare, onCompareExample });
    document.body.append(screen.element);
    const compare = control(screen.element, 'compare-pair');
    const example = control(screen.element, 'compare-example');
    expect(compare?.textContent).toBe('Compare pickup and return');
    expect(example?.textContent).toBe('Show a ready example: pickup and return');
    compare?.click();
    example?.click();
    expect(onCompare).toHaveBeenCalledTimes(1);
    expect(onCompareExample).toHaveBeenCalledTimes(1);
    screen.element.remove();
  });

  it('the saved copies screen has the compare button', async () => {
    const onComparePair = vi.fn();
    const store = await openStore({ idb: null, onNotice: () => undefined });
    const screen = createLibraryScreen({ store, onOpen: vi.fn(), onTearOff: vi.fn(), onBack: vi.fn(), onComparePair });
    document.body.append(screen.element);
    await screen.ready;
    const button = control(screen.element, 'compare-pair');
    expect(button?.textContent).toBe('Compare pickup and return');
    button?.click();
    expect(onComparePair).toHaveBeenCalledTimes(1);
    screen.element.remove();
  });
});

describe('ready example', () => {
  it('makes two separately sealed fictional copies, linked by the pickup seal', async () => {
    const files = buildRentalExample(photos);
    expect(files).toHaveLength(2);
    const [pickup, ret] = await Promise.all(files.map(async (f) => parseCopyFile(await f.text())));
    if (!pickup?.ok || !ret?.ok) throw new Error('example copies do not parse');
    expect(pickup.record.seal).toBeDefined();
    expect(pickupReference(ret.record)).toBe(pickup.record.seal);
    expect(pickup.record.sealedAt).not.toBe(ret.record.sealedAt);
    expect(pickup.record.seal).not.toBe(ret.record.seal);
  });

  it('opens the real checked result: pair, dates, seals, notes, four photos, marked as example', async () => {
    const page = createVerifyPage();
    document.body.append(page.element);
    await page.loadExample(buildRentalExample(photos), RENTAL_EXAMPLE_LABEL);
    const el = page.element;
    expect(role(el, 'example-label')?.textContent).toBe(RENTAL_EXAMPLE_LABEL);
    expect(RENTAL_EXAMPLE_LABEL).toMatch(/^Example/);
    expect(role(el, 'pair-status')?.textContent).toContain('Matched pair');
    expect(role(el, 'pickup-integrity')?.textContent).toBe('Seal matches');
    expect(role(el, 'return-integrity')?.textContent).toBe('Seal matches');
    expect(role(el, 'pickup-sealed')?.textContent).toMatch(/^\d+ November 2026/);
    expect(role(el, 'return-sealed')?.textContent).toMatch(/^\d+ November 2026/);
    expect(role(el, 'pickup-sealed')?.textContent).not.toBe(role(el, 'return-sealed')?.textContent);
    expect(role(el, 'pickup-words')?.textContent).toMatch(/^\w+-\w+-\w+-\w+$/);
    expect(role(el, 'pair-notes')?.textContent).toContain('One scratch on the left panel');
    expect(role(el, 'pair-notes')?.textContent).toContain('New dent');
    expect(el.querySelectorAll('[data-role="pair-photos"] img')).toHaveLength(4);
    expect((el.querySelector('[data-control="verify-file"]') as HTMLInputElement).files).toHaveLength(0);
    page.element.remove();
  });

  it('does not touch the draft or the library of the visitor', async () => {
    const store = await openStore({ idb: null, onNotice: () => undefined });
    buildRentalExample(photos);
    expect(await store.listSealed()).toEqual([]);
    expect(await store.listDrafts()).toEqual([]);
  });

  it('keeps the own files route: either order, and a wrong pair is still refused', async () => {
    const [pickup, ret] = buildRentalExample(photos) as [File, File];
    for (const files of [[ret, pickup], [pickup, ret]]) {
      const page = createVerifyPage();
      document.body.append(page.element);
      await page.loadFiles(files);
      expect(role(page.element, 'pair-status')?.textContent).toContain('Matched pair');
      expect(role(page.element, 'example-label')).toBeNull();
      page.element.remove();
    }
    const page = createVerifyPage();
    document.body.append(page.element);
    await page.loadFiles([pickup, pickup]);
    expect(role(page.element, 'pair-status')?.textContent ?? '').not.toContain('Matched pair');
    page.element.remove();
  });

  it('has its own address hash', () => {
    expect(RENTAL_EXAMPLE_HASH).toBe('#rental-example');
  });
});

describe('pair page order: answer first', () => {
  const order = (root: HTMLElement, selectors: string[]) => {
    const nodes = selectors.map((s) => root.querySelector(s));
    nodes.forEach((n, i) => expect(n, selectors[i]).not.toBeNull());
    for (let i = 1; i < nodes.length; i++) {
      const before = (nodes[i - 1] as Element).compareDocumentPosition(nodes[i] as Element) & Node.DOCUMENT_POSITION_FOLLOWING;
      expect(before, `${selectors[i - 1]} comes before ${selectors[i]}`).toBeTruthy();
    }
  };
  const sequence = ['h1', '[data-role="pair-status"]', '[data-role="pair-photos"]', '[data-role="damage-answer"]', '[data-role="pair-notes"]', '[data-role="pair-seals"]', '.verify-chooser'];

  it('the example shows title, result, photos, damage and table, seals, then the file chooser, with one tag by the result', async () => {
    const page = createVerifyPage();
    document.body.append(page.element);
    await page.loadExample(buildRentalExample(photos), RENTAL_EXAMPLE_LABEL);
    order(page.element, sequence);
    expect(role(page.element, 'example-label')?.previousElementSibling).toBe(role(page.element, 'pair-status'));
    expect(page.element.querySelector('.verify-chooser-title')?.hasAttribute('hidden')).toBe(false);
    page.element.remove();
  });

  it('two own files, either order: same order, both seal lines in one style, focus on the result heading', async () => {
    const [pickup, ret] = buildRentalExample(photos) as [File, File];
    for (const files of [[pickup, ret], [ret, pickup]]) {
      const page = createVerifyPage();
      document.body.append(page.element);
      await page.loadFiles(files);
      order(page.element, sequence);
      expect(role(page.element, 'verdict')?.className).toBe(role(page.element, 'verdict-b')?.className);
      expect(document.activeElement?.tagName).toBe('H2');
      expect(document.activeElement?.textContent).toBe('Rental pickup and return');
      page.element.remove();
    }
  });

  it('a wrong pair keeps its message and the chooser stays last', async () => {
    const [pickup] = buildRentalExample(photos) as [File, File];
    const page = createVerifyPage();
    document.body.append(page.element);
    await page.loadFiles([pickup, pickup]);
    order(page.element, ['h1', '[data-role="pair-status"]', '[data-role="pair-seals"]', '.verify-chooser']);
    expect(role(page.element, 'pair-status')?.textContent).toBe('Not a matched pair');
    page.element.remove();
  });

  it('one file keeps the chooser first and its heading hidden', async () => {
    const [pickup] = buildRentalExample(photos) as [File, File];
    const page = createVerifyPage();
    document.body.append(page.element);
    await page.loadFiles([pickup]);
    order(page.element, ['h1', '.verify-chooser', '[data-role="verdict"]']);
    expect(page.element.querySelector('.verify-chooser-title')?.hasAttribute('hidden')).toBe(true);
    page.element.remove();
  });
});