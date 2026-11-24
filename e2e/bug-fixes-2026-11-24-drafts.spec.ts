import { expect, test, type Page } from '@playwright/test';
import { dumpDatabase } from './db-dump.js';
import { expectScreen, holdStamp, noShareSheet, sign, watch } from './support.js';

/** Bugs 3 and 4 of the 24 Nov bug report: drafts. */

test.use({ viewport: { width: 390, height: 844 } });

test('bug 3: seal, delete, reload, no store holds the names', async ({ page, context }) => {
  const watcher = watch(context);
  await noShareSheet(page);
  await page.goto('/app/');
  await page.click('[data-control="pick-key-handover"]');
  await page.fill('[data-control="party-giver"]', 'Zelda Quill');
  await page.fill('[data-control="party-receiver"]', 'Orson Pike');
  await page.fill('[data-control="field-address"]', '9 Quill Lane');
  await page.fill('[data-control="field-keys"]', '3');
  await page.selectOption('[data-control="field-fob"]', 'yes');
  await sign(page, 'signature-giver');
  await sign(page, 'signature-receiver');
  // Let the draft be saved, as a person who fills for a while would.
  await page.waitForTimeout(800);
  await holdStamp(page, 1500);
  await expectScreen(page, 'copy');
  await page.waitForTimeout(800);
  expect(await dumpDatabase(page, 'drafts'), 'the draft is still stored after sealing').toBe('[]');
  await page.click('[data-control="nav-library"]');
  await page.click('[data-control^="delete-"]');
  await page.click('[data-control="confirm-delete"]');
  await expect(page.locator('[data-role="empty"]')).toBeVisible();
  await page.reload();
  await expectScreen(page, 'pick');
  const everything = await dumpDatabase(page);
  for (const text of ['Zelda Quill', 'Orson Pike', '9 Quill Lane']) {
    expect(everything, `the database still holds ${text}`).not.toContain(text);
  }
  expect(everything, 'a signature is still stored').not.toContain('strokes');
  watcher.assertClean();
});

async function startDraft(page: Page): Promise<void> {
  await page.goto('/app/');
  await page.click('[data-control="pick-blank"]');
  await page.fill('[data-control="party-giver"]', 'Unfinished Sam');
  await page.click('[data-control="add-line-text"]');
  await page.fill('[data-control="field-line-1"]', 'spare parts');
  await page.waitForTimeout(1000);
  await page.reload();
  await expectScreen(page, 'pick');
}

test('bug 4: reopening Blank form brings the draft back', async ({ page, context }) => {
  const watcher = watch(context);
  await startDraft(page);
  await page.click('[data-control="pick-blank"]');
  await expect(page.locator('[data-control="party-giver"]')).toHaveValue('Unfinished Sam');
  await expect(page.locator('[data-control="field-line-1"]')).toHaveValue('spare parts');
  watcher.assertClean();
});

test('bug 4: Library lists the draft with Continue and Delete', async ({ page, context }) => {
  const watcher = watch(context);
  await startDraft(page);
  await page.click('[data-control="nav-library"]');
  const row = page.locator('[data-role="draft"]');
  await expect(row).toHaveCount(1);
  await expect(row.getByRole('button', { name: 'Delete' })).toBeVisible();
  await row.getByRole('button', { name: 'Continue' }).click();
  await expectScreen(page, 'fill');
  await expect(page.locator('[data-control="party-giver"]')).toHaveValue('Unfinished Sam');
  await expect(page.locator('[data-control="field-line-1"]')).toHaveValue('spare parts');
  watcher.assertClean();
});

test('bug 4: Delete on a draft removes it from the database', async ({ page }) => {
  await startDraft(page);
  await page.click('[data-control="nav-library"]');
  await page.locator('[data-role="draft"]').getByRole('button', { name: 'Delete' }).click();
  await page.click('[data-control="confirm-delete"]');
  await expect(page.locator('[data-role="draft"]')).toHaveCount(0);
  expect(await dumpDatabase(page)).not.toContain('Unfinished Sam');
});
