import { sealRecord } from 'core';
import { describe, expect, it } from 'vitest';
import { renderForm } from '../src/form/index.js';
import { photoFromResult } from '../src/photo.js';
import { linkedReturnTemplate } from '../src/rental.js';
import { samplePickup, sampleReturn } from '../src/templates/rental-sample.js';

const fake = (name: string) => photoFromResult({ dataBase64: btoa(name), width: 4, height: 3 });

describe('return form, edit mode: locked reference lines', () => {
  it('the pickup seal and the pickup date never carry the optional mark', () => {
    const photos = { pickupFront: fake('a'), pickupBack: fake('b'), returnFront: fake('c'), returnBack: fake('d') };
    const sealed = sealRecord(samplePickup(photos), '2026-11-27T09:00:00Z');
    if (!sealed.ok) throw new Error('not sealed');
    const form = renderForm(sampleReturn(sealed.record, photos), { mode: 'edit', template: linkedReturnTemplate });
    for (const id of ['pickup-seal', 'pickup-date']) {
      const line = form.querySelector(`[data-field="${id}"]`);
      expect(line, id).not.toBeNull();
      expect(line?.hasAttribute('data-optional'), id).toBe(false);
    }
  });
});