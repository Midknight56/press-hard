import { expect, test } from '@playwright/test';
import { editRecordValue, expectScreen, holdStamp, noShareSheet, tearOffTo, watch, writeText } from './support.js';

// The rental sample from the landing page to the check of both copies, on a 360 px phone.
test('rental sample: pickup, return, both copies, checked in both orders', async ({ page, context }, testInfo) => {
  const watcher = watch(context);
  await noShareSheet(page);
  await page.setViewportSize({ width: 360, height: 640 });

  await page.goto('/');
  await page.click('[data-control="open-rental"]');
  await expectScreen(page, 'fill');
  await expect(page.locator('[data-role="prefilled-badge"]')).toContainText('Sample signatures');
  await holdStamp(page, 1300);
  await expectScreen(page, 'copy');
  const pickup = await tearOffTo(page, testInfo, 'pickup.html');
  expect(pickup.fileName).toMatch(/^pickup-/);

  await page.click('[data-control="start-return"]');
  await expectScreen(page, 'fill');
  await expect(page.locator('[data-field="pickup-seal"] input')).toHaveCount(0);
  await holdStamp(page, 1300);
  await expectScreen(page, 'copy');
  const ret = await tearOffTo(page, testInfo, 'return.html');
  expect(ret.fileName).toMatch(/^return-/);

  const names: string[] = [];
  page.on('download', (d) => names.push(d.suggestedFilename()));
  await page.click('[data-control="tear-off-pair"]');
  await expect.poll(() => names.length).toBe(2);

  const edited = writeText(testInfo.outputPath('pickup-edited.html'), editRecordValue(pickup.text, 'One scratch on the left panel', 'No damage'));

  for (const files of [[pickup.path, ret.path], [ret.path, pickup.path]]) {
    await page.goto('/verify/');
    await page.setInputFiles('[data-control="verify-file"]', files);
    await expect(page.locator('[data-role="pair-status"]')).toContainText('Matched pair');
    await expect(page.locator('[data-role="pickup-integrity"]')).toHaveText('Seal matches');
    await expect(page.locator('[data-role="return-integrity"]')).toHaveText('Seal matches');
    await expect(page.locator('[data-role="pair-photos"] img')).toHaveCount(4);
    await expect(page.locator('[data-role="pair-notes"] [data-line="damage"]')).toContainText('New dent');
  }

  await page.goto('/verify/');
  await page.setInputFiles('[data-control="verify-file"]', [edited, ret.path]);
  await expect(page.locator('[data-role="rental-pair"]')).toHaveAttribute('data-status', 'not-matched');
  await expect(page.locator('[data-role="pair-status"]')).toHaveText('Not a matched pair');

  watcher.assertClean();
});

test('rental pickup from the landing page opens an empty form', async ({ page }) => {
  await page.goto('/');
  await page.click('[data-control="open-pickup"]');
  await expectScreen(page, 'fill');
  await expect(page.locator('[data-control="field-item"]')).toHaveValue('');
  await expect(page.locator('[data-field="photo-front"]')).toBeVisible();
});
