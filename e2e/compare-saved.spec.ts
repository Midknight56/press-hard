import { expect, test, type Page } from '@playwright/test';
import { editRecordValue, expectScreen, holdStamp, noShareSheet, tearOffTo, watch, writeText } from './support.js';

/** Seals the prefilled rental return and tears it off. The Library then holds the saved record. */
async function sealPrefilled(page: Page, testInfo: Parameters<typeof tearOffTo>[1]) {
  await noShareSheet(page);
  await page.goto('/app/');
  await page.click('[data-control="pick-prefilled"]');
  await expectScreen(page, 'fill');
  await holdStamp(page, 1300);
  await expectScreen(page, 'copy');
  const words = (await page.locator('.carbon-sheet .seal-words').textContent()) ?? '';
  const copy = await tearOffTo(page, testInfo, 'received.html');
  return { words, copy };
}

test.describe('compare a saved handover with a received copy', () => {
  test('one press loads the saved copy, then one file gives the line by line result', async ({ page, context }, testInfo) => {
    const watcher = watch(context);
    const { words, copy } = await sealPrefilled(page, testInfo);
    expect(words).toMatch(/^[a-z]+(-[a-z]+){3}$/);

    await page.click('[data-control="nav-library"]');
    await expectScreen(page, 'library');
    const compare = page.locator('[data-role="record"] [data-control^="compare-"]');
    await expect(compare).toHaveCount(1);
    await expect(compare).toHaveText('Compare with a copy');
    await expect(page.getByRole('button', { name: `Compare with a copy, ${words}` })).toBeVisible();

    // The button is reached with the keyboard.
    await compare.focus();
    await expect(compare).toBeFocused();
    await page.keyboard.press('Enter');
    await expectScreen(page, 'verify');

    // The saved record is the first copy, with its label and seal words. No result yet.
    await expect(page.locator('[data-role="saved-copy"]')).toContainText('Your saved copy');
    await expect(page.locator('[data-role="saved-copy"]')).toContainText(words);
    await expect(page.locator('[data-role="verdict"]')).toHaveCount(0);
    await expect(page.locator('[data-role="saved-missing"]')).toHaveCount(0);
    expect(page.url()).not.toContain('saved=');

    // A received copy whose mileage was changed: only Mileage is marked, saved copy first.
    const changed = writeText(testInfo.outputPath('received-changed.html'), editRecordValue(copy.text, '312.5', '999.5'));
    await page.setInputFiles('[data-control="verify-file"]', changed);
    await expect(page.locator('[data-role="verdict"]')).toHaveText('First copy: Seal matches');
    await expect(page.locator('[data-role="verdict-b"]')).toHaveText('Second copy: Changed after sealing');
    await expect(page.locator('.line.changed')).toHaveCount(1);
    await expect(page.locator('[data-field="mileage"]')).toHaveClass(/changed/);
    await expect(page.locator('[data-field="mileage"] [data-role="diff"]')).toHaveText('Value: first copy 312.5, second copy 999.5');
    await expect(page.locator('[data-role="saved-copy"]')).toContainText(words);

    // The same line by line result as the two file route.
    // The form draws a running number into the ids of its labels. The number is not part of the result.
    const resultHtml = async () => (await page.locator('.verify-result').innerHTML()).replace(/line-label-\d+/g, 'line-label-N');
    const viaSaved = await resultHtml();
    await page.goto('/verify/');
    await page.setInputFiles('[data-control="verify-file"]', [copy.path, changed]);
    await expect(page.locator('[data-role="verdict-b"]')).toHaveText('Second copy: Changed after sealing');
    expect(await resultHtml()).toBe(viaSaved);

    // An unchanged received copy: the seal matches and nothing is marked.
    await page.click('[data-control="nav-app"]');
    await page.click('[data-control="nav-library"]');
    await page.click('[data-role="record"] [data-control^="compare-"]');
    await expectScreen(page, 'verify');
    await page.setInputFiles('[data-control="verify-file"]', copy.path);
    await expect(page.locator('[data-role="verdict"]')).toHaveText('First copy: Seal matches');
    await expect(page.locator('[data-role="verdict-b"]')).toHaveText('Second copy: Seal matches');
    await expect(page.locator('[data-role="same"]')).toHaveText('These two copies are the same');
    await expect(page.locator('.line.changed')).toHaveCount(0);

    watcher.assertClean();
  });

  test('the saved record was deleted in another tab', async ({ page, context }, testInfo) => {
    const watcher = watch(context);
    const { copy } = await sealPrefilled(page, testInfo);
    await page.click('[data-control="nav-library"]');
    await expect(page.locator('[data-role="record"] [data-control^="compare-"]')).toHaveCount(1);

    // Another tab of the same device deletes the record. This tab still shows the old row.
    const other = await context.newPage();
    await other.goto('/app/');
    await other.click('[data-control="nav-library"]');
    await other.click('[data-control^="delete-"]');
    await other.click('[data-control="confirm-delete"]');
    await expect(other.locator('[data-role="empty"]')).toBeVisible();
    await other.close();

    await page.click('[data-role="record"] [data-control^="compare-"]');
    await expectScreen(page, 'verify');
    await expect(page.locator('[data-role="saved-missing"]')).toHaveText(
      'This saved copy is not on this device any more. Choose the copy files yourself.',
    );
    await expect(page.locator('[data-role="saved-copy"]')).toHaveCount(0);

    // The normal two file route still works.
    const changed = writeText(testInfo.outputPath('received-changed.html'), editRecordValue(copy.text, '312.5', '999.5'));
    await page.setInputFiles('[data-control="verify-file"]', [copy.path, changed]);
    await expect(page.locator('[data-role="verdict"]')).toHaveText('First copy: Seal matches');
    await expect(page.locator('[data-role="verdict-b"]')).toHaveText('Second copy: Changed after sealing');
    await expect(page.locator('.line.changed')).toHaveCount(1);
    watcher.assertClean();
  });
});
