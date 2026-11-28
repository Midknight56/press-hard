import { expect, test } from '@playwright/test';
import { expectScreen, holdStamp, noShareSheet, tearOffTo, watch } from './support.js';

// Written by Kiro. Kiro ran only this file; the operator runs the full suite.
for (const size of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`return form edit mode, ${size.width}x${size.height}: pickup date label sits above its value, no "optional"`, async ({ page }, testInfo) => {
    await page.setViewportSize(size);
    await noShareSheet(page);
    await page.goto('/');
    await page.click('[data-control="open-rental"]');
    await expectScreen(page, 'fill');
    await holdStamp(page, 1300);
    await expectScreen(page, 'copy');
    await tearOffTo(page, testInfo, 'pickup.html');
    await page.click('[data-control="start-return"]');
    await expectScreen(page, 'fill');
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    for (const field of ['pickup-date', 'pickup-seal']) {
      const line = page.locator(`[data-field="${field}"]`);
      await line.scrollIntoViewIfNeeded();
      const label = (await line.locator('.label').boundingBox())!;
      const value = (await line.locator('.value').boundingBox())!;
      expect(label.y + label.height, `${field}: label bottom is above value top`).toBeLessThanOrEqual(value.y);
      expect(await line.locator('.label').evaluate((n) => n.textContent ?? '')).not.toContain('optional');
      const after = await line.locator('.label').evaluate((n) => getComputedStyle(n, '::after').content);
      expect(after === 'none' || after === 'normal' || after === '""', `${field}: no word after the label`).toBe(true);
    }
  });
}

for (const size of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`pair answer first, ${size.width}x${size.height}: first photo is in the first screen`, async ({ page, context }) => {
    const watcher = watch(context);
    await page.setViewportSize(size);
    await page.goto('/');
    await page.click('[data-control="open-compare-example"]');
    await expectScreen(page, 'verify');
    await expect(page.locator('[data-role="pair-status"]')).toContainText('Matched pair');
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const top = await page.locator('[data-role="pair-photos"] img').first().evaluate((n) => n.getBoundingClientRect().top + window.scrollY);
    expect(top, 'top of the first photo, px down the page').toBeLessThan(size.height);
    const chooser = await page.locator('.verify-chooser').boundingBox();
    const result = await page.locator('[data-role="rental-pair"]').boundingBox();
    expect(chooser!.y, 'the file chooser is below the result').toBeGreaterThan(result!.y + result!.height - 1);
    watcher.assertClean();
  });
}

test('pair page at 360 px wide has no horizontal scroll', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  await page.click('[data-control="open-compare-example"]');
  await expect(page.locator('[data-role="pair-status"]')).toContainText('Matched pair');
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(wide).toBe(false);
});
