// A number line whose meaning cannot be negative refuses a value below 0.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFillScreen, fieldProblem, type FillScreen } from '../src/screens/fill.js';
import { openStore } from '../src/store.js';
import { getTemplate, type Template } from '../src/templates/index.js';
import type { TemplateField } from '../src/templates/types.js';

const mileage = (id: string): TemplateField => {
  const line = (getTemplate(id) as Template).fields.find((f) => f.id === 'mileage');
  return line as TemplateField;
};

describe('fieldProblem with a minimum', () => {
  it.each(['rental-pickup', 'rental-return'])('refuses a negative mileage in %s', (id) => {
    expect(fieldProblem(mileage(id), '-9999')).toBe('Mileage cannot be less than 0');
    expect(fieldProblem(mileage(id), '-0.5')).toBe('Mileage cannot be less than 0');
  });
  it.each(['0', '12040.5', '12040'])('allows %s', (value) => {
    expect(fieldProblem(mileage('rental-return'), value)).toBeNull();
  });
  it('leaves text that is not a number to the existing rule', () => {
    expect(fieldProblem(mileage('rental-return'), '-5 abc')).toBeNull();
  });
  it('marks the lines that cannot be negative', () => {
    const marked = (id: string) =>
      (getTemplate(id) as Template).fields.filter((f) => f.kind === 'number' && (f.min === 0 || f.whole?.min === 0)).length;
    const numbers = (id: string) => (getTemplate(id) as Template).fields.filter((f) => f.kind === 'number').length;
    for (const id of ['rental-pickup', 'rental-return', 'key-handover', 'sold-as-seen', 'tool-loan', 'blank']) {
      expect(marked(id)).toBe(numbers(id));
    }
  });
});

describe('the stamp bar', () => {
  let screen: FillScreen;
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    screen.destroy();
    screen.element.remove();
    vi.useRealTimers();
  });
  async function open(): Promise<void> {
    const store = await openStore({ idb: null, onNotice: () => undefined });
    screen = createFillScreen({ template: getTemplate('rental-return') as Template, store, draftId: 'm1', now: () => 1 });
    document.body.append(screen.element);
  }
  const type = (control: string, value: string) => {
    const input = screen.element.querySelector(`[data-control="${control}"]`) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const bar = () => (screen.element.querySelector('[data-role="instruction"]') as HTMLElement).textContent;

  it('says Mileage cannot be less than 0 and keeps the stamp locked', async () => {
    await open();
    type('party-giver', 'A');
    type('party-receiver', 'B');
    type('field-item', 'Bike');
    const condition = screen.element.querySelector('[data-control="field-condition"]') as HTMLSelectElement;
    condition.value = 'worn';
    condition.dispatchEvent(new Event('change', { bubbles: true }));
    type('field-mileage', '-9999');
    expect(bar()).toBe('Mileage cannot be less than 0');
    expect((screen.element.querySelector('[data-control="stamp"]') as HTMLElement).getAttribute('data-locked')).toBe('true');
    type('field-mileage', '0');
    expect(bar()).not.toBe('Mileage cannot be less than 0');
  });
});
