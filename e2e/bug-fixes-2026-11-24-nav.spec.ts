import { expect, test, type Page } from '@playwright/test';
import { expectScreen, holdStamp, noShareSheet, watch } from './support.js';

/** Bugs 9, 16 and 17 of the 24 Nov bug report: browser Back, the delete box, and the Back button of the editor. */

test.use({ viewport: { width: 390, height: 844 } });

async function sealPrefilled(page: Page): Promise<void> {
  await page.click('[data-control="pick-prefilled"]');
  await expectScreen(page, 'fill');
  await holdStamp(page, 1500);
  await expectScreen(page, 'copy');
}

test('bug 9: browser Back and Forward move between app screens', async ({ page, context }) => {
  const watcher = watch(context);
  await page.goto('/verify/');
  await expectScreen(page, 'verify');
  await page.click('[data-control="nav-app"]');
  await expectScreen(page, 'pick');
  await page.click('[data-control="pick-blank"]');
  await expectScreen(page, 'fill');
  await page.click('[data-control="nav-help"]');
  await expectScreen(page, 'help');

  await page.goBack();
  await expectScreen(page, 'fill');
  await expect(page.locator('[data-control="add-line-text"]')).toBeVisible();
  await page.goBack();
  await expectScreen(page, 'pick');
  await page.goForward();
  await expectScreen(page, 'fill');
  await page.goForward();
  await expectScreen(page, 'help');
  await page.goBack();
  await page.goBack();
  await page.goBack();
  await expectScreen(page, 'verify');
  watcher.assertClean();
});

test('bug 9: Back from the copy screen and from Library', async ({ page }) => {
  await noShareSheet(page);
  await page.goto('/app/');
  await sealPrefilled(page);
  await page.click('[data-control="nav-library"]');
  await expectScreen(page, 'library');
  await page.goBack();
  await expectScreen(page, 'copy');
  await page.goForward();
  await expectScreen(page, 'library');
});

test.describe('bug 16, the delete box keeps focus inside', () => {
  async function openBox(page: Page): Promise<string> {
    await noShareSheet(page);
    await page.goto('/app/');
    await sealPrefilled(page);
    await page.click('[data-control="nav-library"]');
    const button = page.locator('[data-control^="delete-"]').first();
    const control = (await button.getAttribute('data-control')) as string;
    await button.click();
    await expect(page.locator('[role="dialog"]')).toBeVisible();
    await expect(page.locator('[data-control="cancel-delete"]')).toBeFocused();
    return control;
  }
  const focused = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('data-control') ?? '');

  test('bug 16: Tab and Shift+Tab wrap inside the box', async ({ page }) => {
    await openBox(page);
    await page.keyboard.press('Shift+Tab');
    expect(await focused(page)).toBe('confirm-delete');
    await page.keyboard.press('Tab');
    expect(await focused(page)).toBe('cancel-delete');
    await page.keyboard.press('Tab');
    expect(await focused(page)).toBe('confirm-delete');
    await expect(page.locator('[role="dialog"]')).toBeVisible();
  });

  test('bug 16: Escape closes the box and focus returns to the Delete button', async ({ page }) => {
    const control = await openBox(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);
    expect(await focused(page)).toBe(control);
  });

  test('bug 16: Escape closes the box even when focus is outside it', async ({ page }) => {
    const control = await openBox(page);
    await page.evaluate(() => (document.querySelector('[data-control="back"]') as HTMLElement).focus());
    await page.keyboard.press('Escape');
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);
    expect(await focused(page)).toBe(control);
  });

  test('bug 16: Keep it returns focus to the Delete button too', async ({ page }) => {
    const control = await openBox(page);
    await page.click('[data-control="cancel-delete"]');
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);
    expect(await focused(page)).toBe(control);
  });
});

test.describe('bug 17, Back from the editor returns to the screen that opened it', () => {
  test('bug 17: from the copy screen', async ({ page }) => {
    await noShareSheet(page);
    await page.goto('/app/');
    await sealPrefilled(page);
    await page.click('[data-control="tamper"]');
    await expectScreen(page, 'tamper');
    await page.click('[data-control="back"]');
    await expectScreen(page, 'copy');
  });

  test('bug 17: from a Library row', async ({ page }) => {
    await noShareSheet(page);
    await page.goto('/app/');
    await sealPrefilled(page);
    await page.click('[data-control="nav-library"]');
    await page.click('[data-control^="tamper-"]');
    await expectScreen(page, 'tamper');
    await page.click('[data-control="back"]');
    await expectScreen(page, 'library');
  });
});
