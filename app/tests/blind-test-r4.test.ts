// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStamp } from '../src/stamp.js';
import { createFillScreen, type FillScreen } from '../src/screens/fill.js';
import { createPickScreen } from '../src/screens/pick.js';
import { openStore } from '../src/store.js';
import { getTemplate, type Template } from '../src/templates/index.js';
import { sampleRecord } from '../src/templates/sample.js';

/** Round 4 of the first-time tester checks. Each case names the lead's number or the tester. */

let screen: FillScreen | null = null;

async function make(templateId: string, filled = false): Promise<FillScreen> {
  const store = await openStore({ idb: null, onNotice: () => undefined });
  screen = createFillScreen({
    template: getTemplate(templateId) as Template,
    store,
    draftId: 'r4',
    now: () => 1,
    ...(filled ? { initialRecord: structuredClone(sampleRecord) } : {}),
  });
  document.body.append(screen.element);
  return screen;
}
const instruction = (s: FillScreen) => s.element.querySelector('[data-role="instruction"]') as HTMLElement;
const pointer = (target: Element, type: 'pointerdown' | 'pointerup') => target.dispatchEvent(new Event(type, { bubbles: true }));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  screen?.destroy();
  screen?.element.remove();
  screen = null;
  vi.useRealTimers();
});

describe('lead 2: the stamp button shows its hold', () => {
  it('reads as steps of a quarter, not as a moving fill, with reduced motion', () => {
    const element = document.createElement('button');
    document.body.append(element);
    const stamp = createStamp(element, { holdMs: 1200, onSeal: () => undefined, reducedMotion: true });
    pointer(element, 'pointerdown');
    const seen = new Set<string>();
    for (let t = 0; t < 1100; t += 50) {
      vi.advanceTimersByTime(50);
      seen.add(element.getAttribute('data-progress') as string);
    }
    stamp.destroy();
    element.remove();
    expect([...seen].filter((v) => !['0', '0.25', '0.5', '0.75'].includes(v))).toEqual([]);
    expect(seen.size, 'the steps are all shown').toBeGreaterThanOrEqual(3);
  });

  it('marks the button as held while the press lasts, and not after the release', () => {
    const element = document.createElement('button');
    document.body.append(element);
    const stamp = createStamp(element, { holdMs: 1200, onSeal: () => undefined, reducedMotion: false });
    expect(element.getAttribute('data-holding')).toBe('false');
    pointer(element, 'pointerdown');
    expect(element.getAttribute('data-holding')).toBe('true');
    vi.advanceTimersByTime(300);
    pointer(element, 'pointerup');
    expect(element.getAttribute('data-holding')).toBe('false');
    stamp.destroy();
    element.remove();
  });

  it('says "Keep holding until the ring fills" next to the button after a short tap, even when the hint was used up', async () => {
    const fill = await make('rental-return', true);
    instruction(fill).hidden = true;
    pointer(fill.stampButton, 'pointerdown');
    pointer(fill.stampButton, 'pointerup');
    expect(instruction(fill).hidden).toBe(false);
    expect(instruction(fill).textContent).toBe('Keep holding until the ring fills');
    expect((instruction(fill).textContent ?? '').split(/\s+/).length).toBeLessThanOrEqual(6);
    expect(instruction(fill).parentElement?.contains(fill.stampButton)).toBe(true);
  });
});

describe('lead 3: a press on an incomplete form leads to the first missing line', () => {
  it('scrolls to the empty Giver name, focuses it and says what is missing, after a tap', async () => {
    const fill = await make('blank');
    const giver = fill.element.querySelector('[data-control="party-giver"]') as HTMLInputElement;
    const scroll = vi.fn();
    giver.scrollIntoView = scroll;
    expect(instruction(fill).textContent).toBe('Fill in Giver name');
    fill.stampButton.click();
    expect(scroll).toHaveBeenCalled();
    expect(document.activeElement).toBe(giver);
    expect(instruction(fill).textContent).toBe('Still missing: Giver name');
  });

  it('does the same when the press is held and no click follows', async () => {
    const fill = await make('blank');
    const giver = fill.element.querySelector('[data-control="party-giver"]') as HTMLInputElement;
    const scroll = vi.fn();
    giver.scrollIntoView = scroll;
    pointer(fill.stampButton, 'pointerdown');
    vi.advanceTimersByTime(700);
    expect(scroll).toHaveBeenCalled();
    expect(document.activeElement).toBe(giver);
    expect(instruction(fill).textContent).toBe('Still missing: Giver name');
    pointer(fill.stampButton, 'pointerup');
  });

  it('names a missing signature and moves the view to its box', async () => {
    const fill = await make('blank');
    for (const [control, text] of [['party-giver', 'Ana'], ['party-receiver', 'Ben']] as const) {
      const input = fill.element.querySelector(`[data-control="${control}"]`) as HTMLInputElement;
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const slot = fill.element.querySelector('[data-signature-slot="giver"]') as HTMLElement;
    const scroll = vi.fn();
    slot.scrollIntoView = scroll;
    fill.stampButton.click();
    expect(scroll).toHaveBeenCalled();
    expect(instruction(fill).textContent).toBe('Still missing: Giver signature');
  });

  it('goes back to the plain line when the person changes the form', async () => {
    const fill = await make('blank');
    fill.stampButton.click();
    const giver = fill.element.querySelector('[data-control="party-giver"]') as HTMLInputElement;
    giver.value = 'A';
    giver.dispatchEvent(new Event('input', { bubbles: true }));
    expect(instruction(fill).textContent).toBe('Fill in Receiver name');
  });
});

describe('tester 4a: a number line written as abc', () => {
  it('locks the stamp at once and the bar says to write a number', async () => {
    const fill = await make('rental-return', true);
    const mileage = fill.element.querySelector('[data-control="field-mileage"]') as HTMLInputElement;
    mileage.value = 'abc';
    mileage.dispatchEvent(new Event('input', { bubbles: true }));
    expect(fill.isLocked()).toBe(true);
    expect(instruction(fill).textContent).toBe('Write a number in Mileage');
  });
});
describe('lead 4: the landing page opens the prefilled rental return', () => {
  const html = readFileSync(resolve(import.meta.dirname, '..', '..', 'site', 'index.html'), 'utf8');
  const doc = new DOMParser().parseFromString(html, 'text/html');

  it('has a second link that goes to the app with the prefilled form, in the words of the app', () => {
    const link = doc.querySelector('a[data-control="open-prefilled"]');
    expect(link).not.toBeNull();
    expect(link?.getAttribute('href')).toBe('app/#prefilled');
    const appWords = createPickScreen({ onPick: () => undefined, onSample: () => undefined }).element.querySelector('[data-control="pick-prefilled"]')?.textContent;
    expect(link?.textContent?.trim()).toBe(appWords);
  });

  it('keeps the link to the app', () => {
    expect(doc.querySelector('a[data-control="start"]')?.textContent?.trim()).toBe('Start your own receipt');
  });
});
