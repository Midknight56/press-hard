import { expect, test, type Page } from '@playwright/test';
import { expectScreen, noShareSheet, watch } from './support.js';

/** Tests for the 24 Nov bug report. Each test name starts with the bug number. */

async function keyboardSign(page: Page, control: string): Promise<void> {
  await page.locator(`[data-control="${control}"]`).focus();
  await page.keyboard.press('Space');
  for (const key of ['Shift+ArrowRight', 'ArrowDown', 'ArrowDown', 'Shift+ArrowLeft', 'ArrowUp', 'Shift+ArrowRight']) {
    await page.keyboard.press(key);
  }
  await page.keyboard.press('Enter');
}

test.describe('bug 1, keyboard signature, 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('bug 1: both boxes signed with the keyboard only, the stamp held with the keyboard, a sealed copy', async ({ page, context }) => {
    const watcher = watch(context);
    await noShareSheet(page);
    await page.goto('/app/');
    await page.click('[data-control="pick-blank"]');
    await expectScreen(page, 'fill');
    await page.locator('[data-control="party-giver"]').focus();
    await page.keyboard.type('Key Giver');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Key Receiver');

    const giver = page.locator('[data-control="signature-giver"]');
    await giver.focus();
    const hint = await giver.evaluate((el) => getComputedStyle(el, '::after').content);
    expect(hint).toBe('"Space and arrows draw"');
    const status = giver.locator('xpath=following-sibling::*[@role="status"][1]');
    await expect(giver.locator('[data-role="pen-dot"]')).toBeVisible();
    const described = await giver.getAttribute('aria-describedby');
    expect(await page.locator(`#${described}`).textContent()).toContain('arrow');
    await page.keyboard.press('Space');
    await expect(status).toHaveText('Pen down');
    await page.keyboard.press('Space');
    await expect(status).toHaveText('Pen up');

    await keyboardSign(page, 'signature-giver');
    await expect(page.locator('[data-control="stamp"]')).toHaveAttribute('data-locked', 'true');
    await keyboardSign(page, 'signature-receiver');
    await expect(page.locator('[data-control="stamp"]')).toHaveAttribute('data-locked', 'false');

    await page.locator('[data-control="stamp"]').focus();
    await page.keyboard.down('Space');
    await page.waitForTimeout(1500);
    await page.keyboard.up('Space');
    await expectScreen(page, 'copy');
    await expect(page.locator('[data-role="stored-verdict"]')).toHaveAttribute('data-verdict', 'matches');
    watcher.assertClean();
  });
});
