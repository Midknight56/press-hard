import { expect, test } from '@playwright/test';
import { expectScreen, watch } from './support.js';

// Written by Kiro, NOT run by Kiro. The operator runs it.
test('compare pickup and return: ready example in one press, then own files', async ({ page, context }) => {
  const watcher = watch(context);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/app/');
  await expectScreen(page, 'pick');
  await page.click('[data-control="compare-example"]');
  await expect(page.locator('[data-role="example-label"]')).toContainText('Example');
  await expect(page.locator('[data-role="pair-status"]')).toContainText('Matched pair');
  await expect(page.locator('[data-role="pickup-integrity"]')).toHaveText('Seal matches');
  await expect(page.locator('[data-role="return-integrity"]')).toHaveText('Seal matches');
  await expect(page.locator('[data-role="pickup-sealed"]')).not.toHaveText('');
  await expect(page.locator('[data-role="pair-photos"] img')).toHaveCount(4);
  await expect(page.locator('[data-role="pair-notes"]')).toContainText('New dent');

  await page.goto('/app/');
  await page.click('[data-control="compare-pair"]');
  await expect(page.locator('[data-screen="verify"]')).toBeVisible();
  await expect(page.locator('[data-role="example-label"]')).toHaveCount(0);
  await expect(page.locator('[data-control="verify-file"]')).toBeEnabled();
  watcher.assertClean();
});
