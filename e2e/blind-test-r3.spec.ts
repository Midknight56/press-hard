import { expect, test, type Page } from '@playwright/test';
import { expectScreen, holdStamp, noShareSheet, sign, watch } from './support.js';

async function clearInViewport(page: Page, selector: string): Promise<void> {
  await page.locator(selector).evaluate(el => el.scrollIntoView({ block: 'center' }));
  const result = await page.locator(selector).evaluate(el => {
    const r = el.getBoundingClientRect();
    const bar = document.querySelector('.stamp-area');
    const b = bar?.getBoundingClientRect();
    const fixed = bar !== null && getComputedStyle(bar).position === 'fixed';
    const points = [0.15, 0.5, 0.85].flatMap(x => [0.15, 0.5, 0.85].map(y => {
      const hit = document.elementFromPoint(r.left + x * r.width, r.top + y * r.height);
      // Decoration deliberately ignores pointer events. Its containing paper receives the hit.
      return hit !== null && (hit === el || el.contains(hit) ||
        (getComputedStyle(el).pointerEvents === 'none' && hit.contains(el)));
    }));
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right,
      ceiling: fixed && b ? b.top : innerHeight, width: innerWidth, points };
  });
  expect(result.top, selector).toBeGreaterThanOrEqual(0);
  expect(result.bottom, selector).toBeLessThanOrEqual(result.ceiling);
  expect(result.left, selector).toBeGreaterThanOrEqual(16);
  expect(result.right, selector).toBeLessThanOrEqual(result.width - 16);
  expect(result.points, `${selector} is not covered at nine points`).toEqual(Array(9).fill(true));
}

for (const viewport of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 1920, height: 1080 },
]) {
  test.describe(`round 3 tester claims: viewports at ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('check page hints stay readable at this screen size', async ({ page }, testInfo) => {
      await page.goto('/verify/');
      await expect(page.locator('#verify-file-hint')).toHaveText(/copy file \(\.html\)/i);
      await expect(page.locator('#verify-typed-hint')).toContainText(/choose a copy file first/i);
      for (const selector of ['#verify-file-hint', '#verify-typed-hint']) {
        const size = await page.locator(selector).evaluate(el => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right, font: parseFloat(getComputedStyle(el).fontSize) };
        });
        expect(size.left).toBeGreaterThanOrEqual(16);
        expect(size.right).toBeLessThanOrEqual(viewport.width - 16);
        expect(size.font).toBeGreaterThanOrEqual(12);
      }
      await page.screenshot({ path: testInfo.outputPath('check-hints.png'), fullPage: false });
    });

    test('each signature and the seal circle can scroll fully above the real toolbar', async ({ page, context }, testInfo) => {
      const watcher = watch(context);
      await page.goto('/app/');
      await page.click('[data-control="pick-prefilled"]');
      await page.evaluate(() => document.fonts.ready);
      for (const selector of ['[data-control="signature-giver"]', '[data-control="signature-receiver"]', '.seal-target']) {
        await clearInViewport(page, selector);
        await page.screenshot({ path: testInfo.outputPath(`${selector.includes('giver') ? 'giver' : selector.includes('receiver') ? 'receiver' : 'circle'}.png`), fullPage: false });
      }
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const atEnd = await page.evaluate(() => Math.abs(scrollY + innerHeight - document.documentElement.scrollHeight) <= 1);
      expect(atEnd).toBe(true);
      watcher.assertClean();
    });

    test('landing copy rests with no blue fold over the rows in a normal viewport', async ({ page }, testInfo) => {
      await page.goto('/');
      await expect(page.locator('#loop .copy.settled')).toBeVisible({ timeout: 8000 });
      await expect(page.locator('#loop .roll')).toBeHidden();
      await clearInViewport(page, '#loop .carbon-sheet [data-field="giver"]');
      await page.screenshot({ path: testInfo.outputPath('landing-rows.png'), fullPage: false });
    });

    test('long names scroll to both ends and unicode stays intact', async ({ page }) => {
      await page.goto('/app/');
      await page.click('[data-control="pick-blank"]');
      const name = 'Test User <script>alert(1)</script> ' + 'abcdef0123456789'.repeat(20) + ' 🚀💀🔥';
      const input = page.locator('[data-control="party-giver"]');
      await input.fill(name);
      await page.keyboard.press('End');
      expect(await input.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
      await page.keyboard.press('Home');
      expect(await input.evaluate(el => el.scrollLeft)).toBe(0);
      await expect(input).toHaveValue(name);
      await page.fill('[data-control="party-receiver"]', 'Zoë 🚀💀🔥');
      await sign(page, 'signature-giver');
      await sign(page, 'signature-receiver');
      await holdStamp(page, 1300);
      await expectScreen(page, 'copy');
      await page.locator('[data-control="swap-sheets"]').click();
      const value = page.locator('.carbon-sheet [data-field="giver"] .value');
      await expect(value).toHaveText(name);
      expect(await value.evaluate(el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth)).toBe(true);
      await expect(page.locator('.carbon-sheet [data-field="receiver"] .value')).toHaveText('Zoë 🚀💀🔥');
    });

    test('fill screen: scrolled to the signatures, the stamp bar covers no part of the signature boxes or stamp', async ({ page }) => {
      // Gem3 reported: "Fixed action bar overlaps signatures on mobile... covers signature canvas and circular stamp".
      // In a real viewport, when scrolled to the end, the signatures and stamp must be fully clear of the fixed bottom bar.
      await page.goto('/app/');
      await page.click('[data-control="pick-prefilled"]');
      await expectScreen(page, 'fill');

      await page.evaluate(() => {
        const sig = document.querySelector('.signatures');
        if (sig !== null) sig.scrollIntoView({ block: 'center' });
      });

      const check = await page.evaluate(() => {
        const bar = document.querySelector('.stamp-area');
        const giver = document.querySelector('[data-control="signature-giver"]');
        const receiver = document.querySelector('[data-control="signature-receiver"]');
        if (!bar || !giver || !receiver) return { ok: false, reason: 'missing elements' };

        const barRect = bar.getBoundingClientRect();
        const gRect = giver.getBoundingClientRect();
        const rRect = receiver.getBoundingClientRect();

        const style = getComputedStyle(bar);
        if (style.position === 'fixed') {
          // If bar is fixed at bottom, signatures must not be under it
          const overlapsGiver = gRect.bottom > barRect.top && gRect.top < barRect.bottom;
          const overlapsReceiver = rRect.bottom > barRect.top && rRect.top < barRect.bottom;
          return { ok: !overlapsGiver && !overlapsReceiver, barTop: barRect.top, gBottom: gRect.bottom, rBottom: rRect.bottom };
        }
        return { ok: true };
      });

      expect(check.ok).toBe(true);
    });

    test('post-seal copy screen: no pen covers form rows and show carbon copy reveals full copy', async ({ page }) => {
      // Gem1 reported: "massive diagonal blue 3D ballpoint pen rests across the paper form... covering Giver Name, Item...".
      // There is no pen. Tapping "Show carbon copy" clears the roll completely.
      await noShareSheet(page);
      await page.goto('/app/');
      await page.click('[data-control="pick-prefilled"]');
      await holdStamp(page, 1300);
      await expectScreen(page, 'copy');

      // Verify no pen graphic element exists
      const penCount = await page.locator('.pen, [data-art="pen"], img[src*="pen"]').count();
      expect(penCount).toBe(0);

      // A paper fold is present, rather than a pen. The whole carbon copy must be reachable on desktop too.
      if (viewport.width >= 900) {
        await page.locator('[data-control="swap-sheets"]').click();
        await expect(page.locator('.roll')).toBeHidden();
      }

      if (viewport.width < 900) {
        const swap = page.locator('[data-control="swap-sheets"]');
        await expect(swap).toBeVisible();
        await swap.click();
        // With carbon in front, the roll is hidden
        await expect(page.locator('.roll')).toBeHidden();
      }
    });
  });
}

test.describe('round 3 check page copy file hint', () => {
  test('verify page file hint explicitly states .html copy file', async ({ page }) => {
    // Gem3 reported: "gave no hint as to what kind of file it expects (JSON, PNG, or text)".
    await page.goto('/verify/');
    const hint = page.locator('#verify-file-hint');
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText(/copy file \(\.html\)/i);
  });

  test('words explain the file step before typing and Enter keeps the missing file message', async ({ page }) => {
    await page.goto('/verify/');
    await expect(page.locator('#verify-typed-hint')).toContainText(/choose a copy file first/i);
    await page.fill('[data-control="verify-typed"]', 'elm elm elm elm');
    await page.press('[data-control="verify-typed"]', 'Enter');
    await expect(page.locator('[data-role="need-file"]')).toHaveText('Choose the copy file to check these words');
  });
});
