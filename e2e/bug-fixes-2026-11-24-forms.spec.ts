import { expect, test } from '@playwright/test';
import { expectScreen, noShareSheet, sign, watch } from './support.js';

/** Bugs 5, 7 and 12 of the 24 Nov bug report. */

test.use({ viewport: { width: 390, height: 844 } });

test('bug 5: two taps leave the stamp locked and name what is missing', async ({ page, context }) => {
  const watcher = watch(context);
  await noShareSheet(page);
  await page.goto('/app/');
  await page.click('[data-control="pick-blank"]');
  await page.fill('[data-control="party-giver"]', 'Tap One');
  await page.fill('[data-control="party-receiver"]', 'Tap Two');
  for (const party of ['giver', 'receiver']) {
    const slot = page.locator(`[data-control="signature-${party}"]`);
    await slot.scrollIntoViewIfNeeded();
    const box = await slot.boundingBox();
    if (box === null) throw new Error('no box');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
  const stamp = page.locator('[data-control="stamp"]');
  await expect(stamp).toHaveAttribute('data-locked', 'true');
  await expect(page.locator('[data-role="instruction"]').last()).toContainText('Giver signs');
  await stamp.click({ force: true });
  await expect(page.locator('[data-role="instruction"]').last()).toContainText('Giver signature');
  await expect(page.locator('[data-signature-slot="giver"]')).toHaveAttribute('data-signed', 'false');
  await sign(page, 'signature-giver');
  await expect(page.locator('[data-signature-slot="giver"]')).toHaveAttribute('data-signed', 'true');
  await expect(stamp).toHaveAttribute('data-locked', 'true');
  await sign(page, 'signature-receiver');
  await expect(stamp).toHaveAttribute('data-locked', 'false');
  watcher.assertClean();
});

test('bug 7: -1.5 keys keeps the stamp locked and says why next to the field', async ({ page, context }) => {
  const watcher = watch(context);
  await noShareSheet(page);
  await page.goto('/app/');
  await page.click('[data-control="pick-key-handover"]');
  await page.fill('[data-control="party-giver"]', 'Key One');
  await page.fill('[data-control="party-receiver"]', 'Key Two');
  await page.fill('[data-control="field-address"]', '1 Lane');
  await page.selectOption('[data-control="field-fob"]', 'no');
  await sign(page, 'signature-giver');
  await sign(page, 'signature-receiver');
  await page.fill('[data-control="field-keys"]', '-1.5');
  const stamp = page.locator('[data-control="stamp"]');
  await expect(stamp).toHaveAttribute('data-locked', 'true');
  const message = page.locator('[data-field="keys"] [data-role="field-error"]');
  await expect(message).toHaveText('Use a whole number from 0 to 99');
  await page.fill('[data-control="field-keys"]', '2');
  await expect(stamp).toHaveAttribute('data-locked', 'false');
  await expect(message).toHaveCount(0);
  watcher.assertClean();
});

test('bug 12: a refused edit shows no seal verdict', async ({ page, context }) => {
  const watcher = watch(context);
  await noShareSheet(page);
  await page.goto('/app/');
  await page.click('[data-control="pick-prefilled"]');
  await page.locator('[data-control="stamp"]').scrollIntoViewIfNeeded();
  const stamp = page.locator('[data-control="stamp"]');
  const b = await stamp.boundingBox();
  if (b === null) throw new Error('no stamp');
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1500);
  await page.mouse.up();
  await expectScreen(page, 'copy');
  await page.click('[data-control="tamper"]');
  await expectScreen(page, 'tamper');
  await page.fill('[data-control="field-mileage"]', '999');
  await expect(page.locator('[data-role="verdict"]')).toHaveAttribute('data-verdict', 'changed');
  await page.fill('[data-control="field-mileage"]', 'oops');
  await expect(page.locator('[data-control="field-mileage"]')).toHaveValue('oops');
  await expect(page.locator('[data-role="refused"]')).toContainText('mileage');
  await expect(page.locator('[data-role="verdict"]')).toHaveText('');
  await expect(page.getByText('Seal matches')).toHaveCount(0);
  await page.fill('[data-control="field-mileage"]', '312.5');
  await expect(page.locator('[data-role="verdict"]')).toHaveAttribute('data-verdict', 'matches');
  await expect(page.locator('[data-role="refused"]')).toHaveText('');
  watcher.assertClean();
});
