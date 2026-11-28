import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildCopyFile, sealRecord, type HandoverRecord } from 'core';
import { fieldProblem, firstMissing } from '../src/screens/fill.js';
import { getTemplate } from '../src/templates/index.js';
import { createSignatureBox, inkLength, isSigned, MIN_INK, realStrokes } from '../src/signature.js';
import { IDBFactory } from 'fake-indexeddb';
import { openStore, type Draft } from '../src/store.js';
import { sampleRecord } from '../src/templates/sample.js';
import { renderForm } from '../src/form/index.js';
import { createVerifyPage } from '../src/verify/page.js';
import { createTamperScreen } from '../src/screens/tamper.js';
import { checkCopy } from '../src/verify/check.js';

function rect(width: number, height: number): DOMRect {
  return { width, height, left: 0, top: 0, right: width, bottom: height, x: 0, y: 0, toJSON: () => ({}) };
}

describe('bug 1: drawing a signature with the keyboard', () => {
  let box: HTMLElement;
  let api: ReturnType<typeof createSignatureBox>;
  let onChange: ReturnType<typeof vi.fn<() => void>>;

  const press = (key: string, shiftKey = false) =>
    box.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }));
  const status = () => (box.nextElementSibling?.nextElementSibling as HTMLElement | null)?.textContent;

  beforeEach(() => {
    box = document.createElement('div');
    document.body.append(box);
    box.getBoundingClientRect = () => rect(200, 100);
    onChange = vi.fn<() => void>();
    api = createSignatureBox(box, { onChange });
  });
  afterEach(() => {
    api.destroy();
    box.remove();
  });

  it('Space puts the pen down at the middle and adds a point', () => {
    press(' ');
    expect(api.strokes()).toEqual([[500, 500]]);
    expect(status()).toBe('Pen down');
  });

  it('arrow keys with the pen down add points to the current stroke, a small step each', () => {
    press(' ');
    press('ArrowRight');
    press('ArrowDown');
    press('ArrowLeft');
    press('ArrowUp');
    const [stroke] = api.strokes();
    expect(api.strokes()).toHaveLength(1);
    expect((stroke as number[]).length).toBe(10);
    const dx = (stroke as number[])[2]! - (stroke as number[])[0]!;
    expect(dx).toBeGreaterThan(0);
    expect(dx).toBeLessThanOrEqual(40);
    expect((stroke as number[]).slice(-2)).toEqual([500, 500]);
  });

  it('Shift with an arrow moves a bigger step', () => {
    press(' ');
    press('ArrowRight');
    press('ArrowRight', true);
    const s = api.strokes()[0] as number[];
    expect(s[4]! - s[2]!).toBeGreaterThan(s[2]! - s[0]!);
  });

  it('Enter lifts the pen, the stroke ends and onChange is called once', () => {
    press('Enter');
    press('ArrowRight');
    expect(onChange).not.toHaveBeenCalled();
    press('Enter');
    expect(status()).toBe('Pen up');
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('with the pen up an arrow moves the pen and draws nothing, and the next stroke starts there', () => {
    press('ArrowRight', true);
    expect(api.strokes()).toEqual([]);
    press(' ');
    const s = api.strokes()[0] as number[];
    expect(s[0]).toBeGreaterThan(500);
    expect(s[1]).toBe(500);
  });

  it('keeps the pen inside the box', () => {
    press(' ');
    for (let i = 0; i < 30; i++) press('ArrowRight', true);
    const s = api.strokes()[0] as number[];
    expect(Math.max(...s.filter((_, i) => i % 2 === 0))).toBe(1000);
  });

  it('shows a pen dot that tells the pen state, and draws the stroke as a polyline', () => {
    const dot = box.querySelector('[data-role="pen-dot"]');
    expect(dot).not.toBeNull();
    expect(dot?.getAttribute('data-pen')).toBe('up');
    press(' ');
    press('ArrowRight');
    expect(dot?.getAttribute('data-pen')).toBe('down');
    expect(box.querySelectorAll('svg polyline')).toHaveLength(1);
  });

  it('has a visible hint and a description that names the keys', () => {
    expect(box.getAttribute('data-hint')).toBe('Space and arrows draw');
    expect(box.textContent).toBe('');
    const id = box.getAttribute('aria-describedby');
    expect(id).toBeTruthy();
    const text = document.getElementById(id as string)?.textContent ?? '';
    expect(text).toContain('Space');
    expect(text).toContain('Enter');
    expect(text).toContain('arrow');
    expect(text).toContain('Shift');
    const live = box.nextElementSibling?.nextElementSibling;
    expect(live?.getAttribute('role')).toBe('status');
    expect(live?.getAttribute('aria-live')).toBe('polite');
  });

  it('leaves other keys alone', () => {
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    box.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(api.strokes()).toEqual([]);
  });
});

describe('bug 2: the Check page on a copy with spaces in names', () => {
  it('says Seal matches for a name and a text value with spaces at the ends', () => {
    const record = JSON.parse(
      readFileSync(resolve(process.cwd(), '../core/tests/fixtures/names-with-spaces.json'), 'utf8'),
    ) as HandoverRecord;
    const sealed = sealRecord(record, '2026-11-24T10:00:00Z');
    if (!sealed.ok) throw new Error(sealed.problems.join('; '));
    const html = buildCopyFile(sealed.record, { title: 'Tool loan', paper: 'top' });
    const checked = checkCopy(html);
    expect(checked.ok && checked.verdict).toBe('matches');
  });
});

/** Every object of every object store of the database, as one text. */
async function dumpDatabase(idb: IDBFactory): Promise<string> {
  const db = await new Promise<IDBDatabase>((ok, fail) => {
    const request = idb.open('counter');
    request.onsuccess = () => ok(request.result);
    request.onerror = () => fail(new Error('open failed'));
  });
  const names = [...db.objectStoreNames];
  const parts: string[] = [];
  for (const name of names) {
    const all = await new Promise<unknown[]>((ok, fail) => {
      const request = db.transaction(name).objectStore(name).getAll();
      request.onsuccess = () => ok(request.result);
      request.onerror = () => fail(new Error('read failed'));
    });
    parts.push(JSON.stringify(all));
  }
  db.close();
  return parts.join('\n');
}

describe('bug 3: no personal detail stays after sealing or deleting', () => {
  const record = (): HandoverRecord => ({
    ...structuredClone(sampleRecord),
    parties: { giver: 'Zelda Quill', receiver: 'Orson Pike' },
  });
  const draftOf = (id: string): Draft => ({ id, templateId: 'rental-return', record: record(), updatedAt: 1 });
  const seal = (): HandoverRecord => {
    const result = sealRecord(record(), '2026-11-24T10:00:00Z');
    if (!result.ok) throw new Error(result.problems.join('; '));
    return result.record;
  };

  it('saveSealed with a draft id removes that draft', async () => {
    const idb = new IDBFactory();
    const store = await openStore({ idb });
    await store.saveDraft(draftOf('d1'));
    await store.saveDraft({ ...draftOf('d2'), record: { ...record(), parties: { giver: 'Other One', receiver: 'Other Two' } } });
    await store.saveSealed(seal(), 'd1');
    expect((await store.listDrafts()).map((d) => d.id)).toEqual(['d2']);
  });

  it('deleteDraft removes one draft', async () => {
    const store = await openStore({ idb: new IDBFactory() });
    await store.saveDraft(draftOf('d1'));
    await store.deleteDraft('d1');
    expect(await store.listDrafts()).toEqual([]);
  });

  it('deleteSealed also removes any draft that holds the same record', async () => {
    const idb = new IDBFactory();
    const store = await openStore({ idb });
    const sealedRecord = seal();
    await store.saveSealed(sealedRecord);
    await store.saveDraft(draftOf('left-over'));
    await store.saveDraft({ ...draftOf('other'), record: { ...record(), parties: { giver: 'Other One', receiver: 'Other Two' } } });
    await store.deleteSealed(sealedRecord.seal as string);
    expect((await store.listDrafts()).map((d) => d.id)).toEqual(['other']);
    const everything = await dumpDatabase(idb);
    expect(everything).not.toContain('Zelda Quill');
    expect(everything).not.toContain('Orson Pike');
  });

  it('the memory store does the same', async () => {
    const store = await openStore({ idb: null });
    const sealedRecord = seal();
    await store.saveDraft(draftOf('d1'));
    await store.saveSealed(sealedRecord, 'd1');
    expect(await store.listDrafts()).toEqual([]);
    await store.saveDraft(draftOf('left-over'));
    await store.deleteSealed(sealedRecord.seal as string);
    expect(await store.listDrafts()).toEqual([]);
  });
});

describe('bug 5: a box is signed only by a real mark', () => {
  const tap = [[500, 500]];
  const tinyMove = [[500, 500, 520, 500]];
  const line = [[100, 500, 900, 500]];

  it('measures ink length in box units and drops strokes of zero length', () => {
    expect(inkLength(tap)).toBe(0);
    expect(inkLength([[5, 5, 5, 5]])).toBe(0);
    expect(inkLength(tinyMove)).toBe(20);
    expect(inkLength([[0, 0, 300, 400]])).toBe(500);
    expect(realStrokes([[5, 5, 5, 5], [0, 0, 30, 40], [7, 7]])).toEqual([[0, 0, 30, 40]]);
  });

  it('needs at least 8 percent of the box width of ink', () => {
    expect(MIN_INK).toBe(80);
    expect(isSigned(tap)).toBe(false);
    expect(isSigned([tap[0] as number[], tap[0] as number[]])).toBe(false);
    expect(isSigned(tinyMove)).toBe(false);
    expect(isSigned([[0, 0, 79, 0]])).toBe(false);
    expect(isSigned([[0, 0, 80, 0]])).toBe(true);
    expect(isSigned([[0, 0, 40, 0], [0, 100, 40, 100]])).toBe(true);
    expect(isSigned(line)).toBe(true);
    expect(isSigned(undefined)).toBe(false);
  });

  it('firstMissing names the signature when the strokes are a tap or a tiny move', () => {
    const template = getTemplate('blank');
    if (template === undefined) throw new Error('no blank template');
    const base = { ...structuredClone(sampleRecord), signatures: [] };
    base.parties = { giver: 'A', receiver: 'B' };
    const sign = (party: 'giver' | 'receiver', strokes: number[][]) => ({ party, strokes });
    const tapped = { ...base, signatures: [sign('giver', tap), sign('receiver', tap)] };
    expect(firstMissing(tapped, { ...template, fields: [] })).toBe('signature-giver');
    const half = { ...base, signatures: [sign('giver', line), sign('receiver', tinyMove)] };
    expect(firstMissing(half, { ...template, fields: [] })).toBe('signature-receiver');
    const both = { ...base, signatures: [sign('giver', line), sign('receiver', line)] };
    expect(firstMissing(both, { ...template, fields: [] })).toBeNull();
  });

  it('the box shows that it counts as signed', () => {
    const box = document.createElement('div');
    document.body.append(box);
    box.getBoundingClientRect = () => rect(200, 100);
    const api = createSignatureBox(box);
    const at = (type: string, x: number) => box.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: 50, bubbles: true }));
    at('pointerdown', 100);
    at('pointerup', 100);
    expect(box.getAttribute('data-signed')).toBe('false');
    at('pointerdown', 20);
    at('pointermove', 180);
    at('pointerup', 180);
    expect(box.getAttribute('data-signed')).toBe('true');
    api.destroy();
    box.remove();
  });
});

describe('bug 6: the app keeps the shape of a signature', () => {
  it('the box tells the aspect of its shape when a stroke ends', () => {
    const box = document.createElement('div');
    document.body.append(box);
    box.getBoundingClientRect = () => rect(354, 100);
    const api = createSignatureBox(box);
    expect(api.aspect()).toBeUndefined();
    const at = (type: string, x: number) => box.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: 50, bubbles: true }));
    at('pointerdown', 10);
    at('pointermove', 300);
    at('pointerup', 300);
    expect(api.aspect()).toBe(3540);
    api.destroy();
    box.remove();
  });

  it('a form draws a signature with an aspect in a view box of the same shape, and one without in a square', () => {
    const record = structuredClone(sampleRecord);
    (record.signatures[0] as { aspect?: number }).aspect = 3540;
    const form = renderForm(record, { mode: 'top' });
    const [wide, square] = [...form.querySelectorAll('svg.signature')];
    expect(wide?.getAttribute('viewBox')).toBe('0 0 1000 282');
    expect(square?.getAttribute('viewBox')).toBe('0 0 1000 1000');
  });
});

describe('bug 7: the number of keys is a whole number from 0 to 99', () => {
  const template = getTemplate('key-handover');
  const done = (keys: string) => {
    const record = structuredClone(sampleRecord);
    record.form = { templateId: 'key-handover', title: 'Key handover' };
    record.parties = { giver: 'A', receiver: 'B' };
    record.fields = [
      { id: 'address', label: 'Address', kind: 'text', value: '1 Lane' },
      { id: 'keys', label: 'Number of keys', kind: 'number', value: keys, unit: 'keys' },
      { id: 'fob', label: 'Door fob', kind: 'choice', value: 'yes', options: ['yes', 'no'] },
    ];
    record.photos = [];
    record.signatures = [
      { party: 'giver', strokes: [[100, 500, 900, 500]] },
      { party: 'receiver', strokes: [[100, 500, 900, 500]] },
    ];
    return record;
  };
  const line = template?.fields.find((f) => f.id === 'keys');

  it.each(['-1.5', '-1', '1.5', '100', 'abc', '1e1', '01', ' 2'])('refuses %s', (value) => {
    expect(line).toBeDefined();
    expect(fieldProblem(line as NonNullable<typeof line>, value)).toBe('Use a whole number from 0 to 99');
    expect(firstMissing(done(value), template as NonNullable<typeof template>)).toBe('keys');
  });

  it.each(['0', '1', '99', '42'])('accepts %s', (value) => {
    expect(fieldProblem(line as NonNullable<typeof line>, value)).toBeNull();
    expect(firstMissing(done(value), template as NonNullable<typeof template>)).toBeNull();
  });

  it('leaves other number lines alone', () => {
    const mileage = getTemplate('rental-return')?.fields.find((f) => f.id === 'mileage');
    expect(fieldProblem(mileage as NonNullable<typeof mileage>, '1.5')).toBeNull();
    // A negative mileage was allowed here before 2026-11-28. It is now refused (tests/min-number.test.ts).
    expect(fieldProblem(mileage as NonNullable<typeof mileage>, '-1.5')).toBe('Mileage cannot be less than 0');
  });
});
describe('bug 8: the changed demo copy shows its changed line on its own', () => {
  const demo = (name: string) => readFileSync(resolve(process.cwd(), '../mcp/demo', name), 'utf8');
  const holders = ['../docs/acceptance/copy-checker-session/inputs', '../docs/acceptance/power-session/inputs'];

  it('Check marks the Mileage line of the changed demo by itself', async () => {
    const text = demo('rental-return-changed.html');
    const checked = checkCopy(text);
    expect(checked.ok && checked.verdict).toBe('changed');
    const page = createVerifyPage();
    document.body.append(page.element);
    await page.loadFiles([new File([text], 'rental-return-changed.html', { type: 'text/html' })]);
    const line = page.element.querySelector('[data-field="mileage"]');
    expect(line?.classList.contains('changed')).toBe(true);
    expect(page.element.querySelector('[data-role="no-line"]')).toBeNull();
    expect(page.element.querySelectorAll('.line.changed')).toHaveLength(1);
    page.element.remove();
  });

  it('keeps the demo values: 48210.5 in the good copy and 12.5 in the changed copy', () => {
    expect(demo('rental-return-good.html')).toContain('<dd>48210.5 km</dd>');
    expect(demo('rental-return-changed.html')).toContain('<dd>12.5 km</dd>');
    expect(demo('rental-return-changed.html')).not.toContain('48210.5');
  });

  it('every copy of the demo files in the repository is the same as the generated one', () => {
    for (const name of ['rental-return-good.html', 'rental-return-changed.html']) {
      for (const dir of holders) {
        expect(readFileSync(resolve(process.cwd(), dir, name), 'utf8'), `${dir}/${name}`).toBe(demo(name));
      }
    }
  });
});
describe('bug 12: a refused edit shows no seal verdict', () => {
  function open() {
    const result = sealRecord(sampleRecord, '2026-11-24T10:00:00Z');
    if (!result.ok) throw new Error(result.problems.join('; '));
    const screen = createTamperScreen({ record: result.record, onBack: () => undefined });
    document.body.append(screen.element);
    const type = (value: string) => {
      const input = screen.element.querySelector('[data-control="field-mileage"]') as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    return { screen, type };
  }
  const verdict = (el: HTMLElement) => el.querySelector('[data-role="verdict"]') as HTMLElement;

  it('shows the refusal next to the field and no verdict for the refused text', () => {
    const { screen, type } = open();
    type('999');
    expect(verdict(screen.element).getAttribute('data-verdict')).toBe('changed');
    type('oops');
    const input = screen.element.querySelector('[data-control="field-mileage"]') as HTMLInputElement;
    expect(input.value).toBe('oops');
    const refused = screen.element.querySelector('[data-role="refused"]') as HTMLElement;
    expect(refused.textContent).toContain('mileage');
    expect(screen.element.querySelector('[data-field="mileage"]')?.contains(refused)).toBe(true);
    expect(verdict(screen.element).textContent).toBe('');
    expect(verdict(screen.element).hasAttribute('data-verdict')).toBe(false);
    expect(screen.element.textContent).not.toContain('Seal matches');
    expect(screen.element.querySelectorAll('.line.changed')).toHaveLength(0);
    screen.element.remove();
  });

  it('shows the verdict again when the field holds an allowed value', () => {
    const { screen, type } = open();
    type('oops');
    type('312.5');
    expect(verdict(screen.element).getAttribute('data-verdict')).toBe('matches');
    expect((screen.element.querySelector('[data-role="refused"]') as HTMLElement).textContent).toBe('');
    screen.element.remove();
  });
});