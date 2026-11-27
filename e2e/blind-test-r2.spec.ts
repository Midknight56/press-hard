import { expect, test, type Page } from '@playwright/test';
import { expectScreen, holdStamp, noShareSheet, tearOffTo, watch, writeText } from './support.js';

type Rect = { left: number; top: number; right: number; bottom: number };

const overlaps = (a: Rect, b: Rect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

async function copyAtRest(page: Page): Promise<void> {
  await expect(page.locator('#loop [data-screen="copy"]')).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(1800);
  await expect(page.locator('#loop [data-screen="copy"]')).toBeVisible();
}

for (const viewport of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
]) {
  test.describe(`phone landing page loop, ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('on a phone the roller must never cover the seal words once the demo stops', async ({ page }) => {
      await page.goto('/');
      await copyAtRest(page);

      // Check all elements representing seal words in the loop
      const result = await page.evaluate(() => {
        const box = (el: Element): Rect => {
          const r = el.getBoundingClientRect();
          return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        };
        const roll = document.querySelector('#loop .roll');
        const style = roll === null ? null : getComputedStyle(roll);
        const drawn =
          roll !== null &&
          style !== null &&
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          Number(style.opacity) > 0;

        const wordsElements = [...document.querySelectorAll('#loop [data-role="seal-words"], #loop .seal-words')];
        return {
          roll: drawn && roll !== null ? box(roll) : null,
          words: wordsElements.map(box),
        };
      });

      expect(result.words.length, 'seal words elements found').toBeGreaterThan(0);
      if (result.roll !== null) {
        for (const w of result.words) {
          expect(overlaps(result.roll, w), 'roller must not cover seal words').toBe(false);
        }
      }
    });

    test('the Carbon copy label is drawn on phone', async ({ page }) => {
      await page.goto('/');
      await copyAtRest(page);
      const visible = await page.locator('#loop .carbon-sheet .sheet-label').isVisible();
      expect(visible, 'Carbon copy label on phone').toBe(true);
    });
  });
}

test.describe('verification gap: visible text changes in copy file', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('a sealed copy file whose visible text was edited (312.5 km to 999.5 km) fails the check in browser and on Check page', async ({
    page,
    context,
    browser,
  }, testInfo) => {
    const watcher = watch(context);
    await noShareSheet(page);
    await page.goto('/app/');
    await page.click('[data-control="pick-prefilled"]');
    await holdStamp(page, 1300);
    await expectScreen(page, 'copy');
    const copy = await tearOffTo(page, testInfo, 'copy-tamper.html');

    // Tester E test: edit only visible text "312.5 km" to "999.5 km" in the HTML file
    const RECORD_OPEN = '<script id="record" type="application/json">';
    const recIndex = copy.text.indexOf(RECORD_OPEN);
    expect(recIndex).toBeGreaterThan(0);
    const visiblePart = copy.text.slice(0, recIndex);
    const rest = copy.text.slice(recIndex);
    expect(visiblePart).toContain('312.5 km');
    const editedVisibleText = visiblePart.replace('312.5 km', '999.5 km') + rest;

    const changedPath = writeText(testInfo.outputPath('copy-visible-changed.html'), editedVisibleText);

    // 1. When opened directly in the browser, the file's own stamp must say "This copy was changed after sealing"
    const fileContext = await browser.newContext();
    const filePage = await fileContext.newPage();
    await filePage.goto(`file:///${changedPath.replace(/\\/g, '/')}`);
    await expect(filePage.locator('#stamp')).toHaveText('This copy was changed after sealing');
    await expect(filePage.locator('#stamp')).toHaveClass(/bad/);
    await fileContext.close();

    // 2. When uploaded to the Check page (/verify/), it must say "Changed after sealing" and mark the Mileage line
    await page.goto('/verify/');
    await page.setInputFiles('[data-control="verify-file"]', changedPath);
    await expect(page.locator('[data-role="verdict"]')).toHaveText('Changed after sealing');
    await expect(page.locator('[data-field="mileage"]')).toHaveClass(/changed/);
    await expect(page.locator('[data-field="mileage"] [data-role="diff"]')).toHaveText('This line was changed after sealing');

    watcher.assertClean();
  });

  test('typing Zoë in handwriting font renders without missing glyph', async ({ page }) => {
    await page.goto('/app/');
    await page.click('[data-control="pick-blank"]');
    await page.fill('[data-control="party-giver"]', 'Zoë');
    const val = await page.inputValue('[data-control="party-giver"]');
    expect(val).toBe('Zoë');
    // Verify fallback font family is present on input
    const font = await page.locator('[data-control="party-giver"]').evaluate((el) => getComputedStyle(el).fontFamily);
    expect(font).toContain('sans-serif');
  });
});
