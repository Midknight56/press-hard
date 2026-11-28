import { expect, test } from '@playwright/test';
import { expectScreen, watch } from './support.js';

for (const size of [
  { width: 360, height: 640 },
  { width: 1280, height: 720 },
]) {
  test(`first screen of /app/#rental, ${size.width}x${size.height}: one press to the answer, sample still works`, async ({ page, context }) => {
    const watcher = watch(context);
    await page.setViewportSize(size);
    await page.goto('/app/#rental');
    await expectScreen(page, 'fill');
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const panel = page.locator('[data-role="first-screen"]');
    await expect(panel).toContainText('Was that scratch there at pickup?');
    const button = page.locator('[data-role="first-screen"] [data-control="open-compare-example"]');
    await expect(button).toHaveText('Compare pickup and return');
    const box = (await button.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    await expect(page.locator('[data-control="party-giver"]')).toHaveValue('Mara Oduya');
    await expect(page.locator('[data-control="stamp"]')).toHaveAttribute('aria-disabled', 'false');
    await button.click();
    await expectScreen(page, 'verify');
    await expect(page.locator('[data-role="pair-status"]')).toContainText('Matched pair');
    watcher.assertClean();
  });
}

test('/app/#pickup and the blank picker have no first screen panel', async ({ page }) => {
  await page.goto('/app/#pickup');
  await expectScreen(page, 'fill');
  await expect(page.locator('[data-role="first-screen"]')).toHaveCount(0);
  await page.goto('/app/');
  await expect(page.locator('[data-role="first-screen"]')).toHaveCount(0);
});

test('first screen text is dark ink on its paper, 4.5:1 or better', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/app/#rental');
  await expectScreen(page, 'fill');
  const items = await page.evaluate(() => {
    const luminance = (color: string) => {
      const values = color.match(/[\d.]+/g);
      if (!values || values.length < 3) throw new Error("Expected an RGB color from the browser");
      const linear = (index: number) => {
        const channel = Number(values[index]) / 255;
        return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * linear(0) + 0.7152 * linear(1) + 0.0722 * linear(2);
    };
    const panel = document.querySelector('[data-role="first-screen"]')!;
    const bg = luminance(getComputedStyle(panel).backgroundColor);
    return ['.first-problem', '.first-context'].map((sel) => {
      const fg = luminance(getComputedStyle(panel.querySelector(sel)!).color);
      return { sel, ratio: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) };
    });
  });
  for (const item of items) expect(item.ratio, item.sel).toBeGreaterThanOrEqual(4.5);
});