// @vitest-environment happy-dom
import { sealRecord } from 'core';
import { describe, expect, it } from 'vitest';
import { createPickScreen } from '../src/screens/pick.js';
import { createTamperScreen } from '../src/screens/tamper.js';
import { createFillScreen } from '../src/screens/fill.js';
import { createVerifyPage } from '../src/verify/page.js';
import { rentalReturn } from '../src/templates/rental-return.js';
import { sampleRecord } from '../src/templates/sample.js';
import { openStore } from '../src/store.js';

const sealed = (() => {
  const result = sealRecord(sampleRecord, '2026-11-20T10:30:00Z');
  if (!result.ok) throw new Error(result.problems.join('; '));
  return result.record;
})();

describe('round 2 blind test fixes', () => {
  it('tamper screen matches the original form required and optional marks', () => {
    // Tester D & Tester E: On the tamper screen, Item, Condition and Mileage had "optional" marks,
    // whereas on the original form only Fuel and Damage notes were optional.
    const screen = createTamperScreen({ record: sealed, onBack: () => undefined });
    const after = (id: string) => {
      const line = screen.element.querySelector(`[data-field="${id}"]`);
      return line?.getAttribute('data-optional');
    };

    // Fuel and Damage notes are optional in rentalReturn template
    expect(after('fuel')).toBe('true');
    expect(after('damage')).toBe('true');

    // Item, Condition, Mileage are required in rentalReturn template, so they must not be marked optional
    expect(after('item')).toBeNull();
    expect(after('condition')).toBeNull();
    expect(after('mileage')).toBeNull();
  });

  it('pick screen labels the prefilled sample form as a preview', () => {
    // Tester D & Tester E: The filled-in rental return form sitting under the form picker
    // looked like a form the user had already filled. It must have an explicit preview label.
    const screen = createPickScreen({ onPick: () => undefined, onSample: () => undefined });
    const preview = screen.element.querySelector('.pick-preview');
    expect(preview).not.toBeNull();
    const label = preview?.querySelector('[data-role="preview-label"]');
    expect(label).not.toBeNull();
    expect(label?.textContent?.toLowerCase()).toContain('preview');
  });

  it('stamp button gives feedback on a quick tap that does not complete the hold', async () => {
    // Tester D & Tester E: A quick tap on "Hold to seal" gave no feedback at all.
    // The user must be told to keep holding or hold down the stamp.
    const store = await openStore({ idb: null });
    const fill = createFillScreen({ template: rentalReturn, store, draftId: 'test', initialRecord: structuredClone(sampleRecord) });
    const instruction = fill.element.querySelector('[data-role="instruction"]');

    // Initially says "Press and hold the stamp"
    expect(instruction?.textContent).toBe('Press and hold the stamp');

    // Quick tap: pointerdown then pointerup after 50ms
    fill.stampButton.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    fill.stampButton.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));

    // Must give feedback explaining that the user needs to hold
    expect(instruction?.textContent).toMatch(/hold/i);
    expect(instruction?.textContent).not.toBe('');
    expect(fill.element.querySelector('[data-role="note"]')?.textContent || instruction?.textContent).toMatch(/hold down|keep holding|hold for|hold to seal/i);
  });

  it('verify page hint clarifies choosing one file to check or two to compare', () => {
    // Tester F & Tester E: "Choose two copy files to compare them line by line" right under one box
    // leaves users confused about where the second box is or whether one file is checked.
    const verify = createVerifyPage();
    const hint = verify.element.querySelector('#verify-file-hint');
    expect(hint?.textContent).toContain('Choose two copy files to compare them line by line');
    expect(hint?.textContent).toMatch(/one copy file/i);
  });
});
