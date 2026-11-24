import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { expectScreen, watch } from './support.js';

/** Bugs 8 and 11 of the 24 Nov bug report: the Check page. */

test.use({ viewport: { width: 390, height: 844 } });

const demo = (name: string) => resolve(process.cwd(), 'mcp', 'demo', name);

test('bug 8: the changed demo copy, checked alone, marks the Mileage line', async ({ page, context }) => {
  const watcher = watch(context);
  await page.goto('/verify/');
  await expectScreen(page, 'verify');
  await page.setInputFiles('[data-control="verify-file"]', demo('rental-return-changed.html'));
  await expect(page.locator('[data-role="verdict"]')).toHaveAttribute('data-verdict', 'changed');
  const mileage = page.locator('[data-field="mileage"]');
  await expect(mileage).toHaveClass(/changed/);
  await expect(mileage.locator('[data-role="diff"]')).toHaveText('This line was changed after sealing');
  await expect(page.locator('[data-role="no-line"]')).toHaveCount(0);
  await expect(page.locator('.line.changed')).toHaveCount(1);
  watcher.assertClean();
});

test('bug 8: the demo files hold the values the write ups quote', () => {
  expect(readFileSync(demo('rental-return-good.html'), 'utf8')).toContain('<dd>48210.5 km</dd>');
  expect(readFileSync(demo('rental-return-changed.html'), 'utf8')).toContain('<dd>12.5 km</dd>');
});

test('bug 11: three files are not checked and the page says how many were chosen', async ({ page, context }, testInfo) => {
  const watcher = watch(context);
  await page.goto('/verify/');
  const good = readFileSync(demo('rental-return-good.html'), 'utf8');
  const changed = readFileSync(demo('rental-return-changed.html'), 'utf8');
  const files = [
    { name: 'one.html', mimeType: 'text/html', buffer: Buffer.from(good) },
    { name: 'two.html', mimeType: 'text/html', buffer: Buffer.from(good) },
    { name: 'three.html', mimeType: 'text/html', buffer: Buffer.from(changed) },
  ];
  void testInfo;
  await page.setInputFiles('[data-control="verify-file"]', files);
  await expect(page.locator('[data-role="too-many"]')).toHaveText('Choose one or two copy files. You chose 3.');
  await expect(page.locator('[data-role="verdict"]')).toHaveCount(0);
  await expect(page.locator('[data-role="verdict-b"]')).toHaveCount(0);
  await expect(page.locator('.line.changed')).toHaveCount(0);
  // Choosing two files again gives the answer again.
  await page.setInputFiles('[data-control="verify-file"]', files.slice(0, 2));
  await expect(page.locator('[data-role="too-many"]')).toHaveCount(0);
  await expect(page.locator('[data-role="verdict"]')).toBeVisible();
  watcher.assertClean();
});
