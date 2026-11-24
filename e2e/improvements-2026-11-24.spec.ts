import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { expectScreen, holdStamp, noShareSheet, watch, workerReady } from './support.js';

const demo = (name: string) => resolve(process.cwd(), 'mcp', 'demo', name);
const GOOD = demo('rental-return-good.html');
const CHANGED = demo('rental-return-changed.html');

const SIZES = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 1280, height: 720 },
];

async function expectInsideFirstView(page: Page, control: string, height: number, width: number): Promise<void> {
  const box = await page.locator(`[data-control="${control}"]`).boundingBox();
  expect(box, `${control} has a box`).not.toBeNull();
  if (box === null) return;
  expect(box.y, `${control} top`).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, `${control} bottom in ${height}`).toBeLessThanOrEqual(height);
  expect(box.x, `${control} left`).toBeGreaterThanOrEqual(16);
  expect(box.x + box.width, `${control} right`).toBeLessThanOrEqual(width - 16);
  expect(box.height, `${control} height`).toBeGreaterThanOrEqual(44);
}

test.describe('item 1: both ways to try, first screen', () => {
  for (const size of SIZES) {
    test(`${size.width}x${size.height}: both actions are inside the first view, above the loop`, async ({ page, context }) => {
      const watcher = watch(context);
      await page.setViewportSize(size);
      await page.goto('/');
      await expectScreen(page, 'landing');
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await expectInsideFirstView(page, 'open-prefilled', size.height, size.width);
      await expectInsideFirstView(page, 'open-compare', size.height, size.width);
      const a = (await page.locator('[data-control="open-prefilled"]').boundingBox())!;
      const b = (await page.locator('[data-control="open-compare"]').boundingBox())!;
      const loop = (await page.locator('#loop').boundingBox())!;
      expect(a.y + a.height).toBeLessThanOrEqual(loop.y);
      expect(b.y + b.height).toBeLessThanOrEqual(loop.y);
      const gapY = Math.max(a.y - (b.y + b.height), b.y - (a.y + a.height));
      const gapX = Math.max(a.x - (b.x + b.width), b.x - (a.x + a.width));
      expect(Math.max(gapX, gapY), 'space between the two actions').toBeGreaterThanOrEqual(12);
      await expect(page.locator('[data-control="open-prefilled"]')).toHaveText('Try it prefilled: rental return');
      await expect(page.locator('[data-control="open-compare"]')).toHaveText('Compare two copies');
      watcher.assertClean();
    });
  }

  test('Compare two copies opens the check page with the two examples, no file chosen', async ({ page, context }) => {
    const watcher = watch(context);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.click('[data-control="open-compare"]');
    await expectScreen(page, 'verify');
    await expect(page.locator('[data-role="example-label"]')).toHaveText('Example: two copies of one rental return');
    expect(await page.locator('[data-control="verify-file"]').evaluate((el) => (el as HTMLInputElement).files?.length)).toBe(0);
    await expect(page.locator('[data-role="verdict"]')).toHaveText('First copy: Seal matches');
    await expect(page.locator('[data-role="verdict-b"]')).toHaveText('Second copy: Changed after sealing');
    await expect(page.locator('.line.changed')).toHaveCount(1);
    const mileage = page.locator('[data-field="mileage"]');
    await expect(mileage).toHaveClass(/changed/);
    await expect(mileage.locator('[data-role="diff"]')).toContainText('48210.5');
    await expect(mileage.locator('[data-role="diff"]')).toContainText('12.5');
    // The picker still works: the visitor's own file takes the place of the example.
    await page.setInputFiles('[data-control="verify-file"]', GOOD);
    await expect(page.locator('[data-role="example-label"]')).toHaveCount(0);
    await expect(page.locator('[data-role="verdict"]')).toHaveText('Seal matches');
    watcher.assertClean();
  });

  test('the same two files chosen in the reverse order reverse the results', async ({ page, context }) => {
    const watcher = watch(context);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/verify/');
    await expectScreen(page, 'verify');
    await page.setInputFiles('[data-control="verify-file"]', [CHANGED, GOOD]);
    await expect(page.locator('[data-role="verdict"]')).toHaveText('First copy: Changed after sealing');
    await expect(page.locator('[data-role="verdict-b"]')).toHaveText('Second copy: Seal matches');
    await expect(page.locator('.line.changed')).toHaveCount(1);
    await expect(page.locator('[data-field="mileage"]')).toHaveClass(/changed/);
    watcher.assertClean();
  });

  test('the example files are served with the bytes of mcp/demo', async ({ page }) => {
    for (const name of ['rental-return-good.html', 'rental-return-changed.html']) {
      const response = await page.request.get(`/examples/${name}`);
      expect(response.status()).toBe(200);
      expect((await response.body()).equals(readFileSync(demo(name)))).toBe(true);
    }
  });

  test('offline after the first load: one tap opens the filled form, one tap shows the two results', async ({ page, context }) => {
    const watcher = watch(context);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expectScreen(page, 'landing');
    await workerReady(page);
    await context.setOffline(true);
    await page.reload();
    await expectScreen(page, 'landing');
    await page.click('[data-control="open-prefilled"]');
    await expectScreen(page, 'fill');
    await expect(page.locator('[data-role="prefilled-badge"]')).toBeVisible();
    await expect(page.locator('[data-control="party-giver"]')).toHaveValue('Mara Oduya');
    await expect(page.locator('[data-control="stamp"]')).toHaveAttribute('aria-disabled', 'false');
    await page.goto('/');
    await expectScreen(page, 'landing');
    await page.click('[data-control="open-compare"]');
    await expectScreen(page, 'verify');
    await expect(page.locator('[data-role="verdict"]')).toHaveText('First copy: Seal matches');
    await expect(page.locator('[data-role="verdict-b"]')).toHaveText('Second copy: Changed after sealing');
    await expect(page.locator('.line.changed')).toHaveCount(1);
    await context.setOffline(false);
    watcher.assertClean();
  });
});

/** Replaces the share menu: the first call is cancelled when `cancelFirst` is set. Every shared file is kept as text. */
async function fakeShare(page: Page, cancelFirst: boolean): Promise<void> {
  await page.addInitScript((cancel) => {
    const w = window as unknown as { __shared: string[]; __names: string[] };
    w.__shared = [];
    w.__names = [];
    Object.defineProperty(Navigator.prototype, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(Navigator.prototype, 'share', {
      configurable: true,
      value: async (data: ShareData) => {
        const file = data.files?.[0] as File;
        w.__shared.push(await file.text());
        w.__names.push(file.name);
        if (cancel && w.__shared.length === 1) throw new DOMException('cancelled', 'AbortError');
      },
    });
  }, cancelFirst);
}

async function toCopyScreen(page: Page): Promise<void> {
  await page.goto('/app/');
  await expectScreen(page, 'pick');
  await page.click('[data-control="pick-prefilled"]');
  await expectScreen(page, 'fill');
  await holdStamp(page, 1300);
  await expectScreen(page, 'copy');
}

/** The status must be in view when the button is, and be the polite live region beside it. */
async function expectBesideTearOff(page: Page): Promise<void> {
  const status = page.locator('[data-role="tear-status"]');
  await expect(status).toBeVisible();
  await expect(status).toHaveAttribute('aria-live', 'polite');
  const button = (await page.locator('[data-control="tear-off"]').boundingBox())!;
  const note = (await status.boundingBox())!;
  const view = page.viewportSize()!;
  expect(button.y + button.height, 'Tear off in view').toBeLessThanOrEqual(view.height);
  expect(button.y).toBeGreaterThanOrEqual(0);
  expect(note.y, 'status top in view').toBeGreaterThanOrEqual(0);
  expect(note.y + note.height, 'status bottom in view').toBeLessThanOrEqual(view.height);
  const distance = Math.min(Math.abs(note.y - (button.y + button.height)), Math.abs(button.y - (note.y + note.height)));
  expect(distance, 'the status sits next to the button').toBeLessThanOrEqual(24);
}

test.describe('item 2: the result after Tear off, at 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('download: names the file and says to give it to the other person', async ({ page, context }) => {
    const watcher = watch(context);
    await noShareSheet(page);
    await toCopyScreen(page);
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-control="tear-off"]')]);
    const name = download.suggestedFilename();
    await expect(page.locator('[data-role="tear-status"]')).toHaveText(`Saved as ${name}. Give this file to the other person.`);
    await expectBesideTearOff(page);
    watcher.assertClean();
  });

  test('share: says it went through the share menu', async ({ page, context }) => {
    const watcher = watch(context);
    await fakeShare(page, false);
    await toCopyScreen(page);
    await page.click('[data-control="tear-off"]');
    await expect(page.locator('[data-role="tear-status"]')).toHaveText('Shared through the share menu.');
    await expectBesideTearOff(page);
    watcher.assertClean();
  });

  test('cancel then Try again: same bytes, one Library entry', async ({ page, context }) => {
    const watcher = watch(context);
    await fakeShare(page, true);
    await toCopyScreen(page);
    await page.click('[data-control="tear-off"]');
    await expect(page.locator('[data-role="tear-status"]')).toContainText('Share cancelled.');
    await expectBesideTearOff(page);
    const retry = page.locator('[data-role="tear-status"] [data-control="tear-off-retry"]');
    await expect(retry).toHaveText('Try again');
    const box = (await retry.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(16);
    expect(box.x + box.width).toBeLessThanOrEqual(390 - 16);
    expect(box.y + box.height).toBeLessThanOrEqual(844);
    await retry.click();
    await expect(page.locator('[data-role="tear-status"]')).toHaveText('Shared through the share menu.');
    await expectBesideTearOff(page);
    const shared = await page.evaluate(() => (window as unknown as { __shared: string[] }).__shared);
    expect(shared).toHaveLength(2);
    expect(shared[0]).toBe(shared[1]);
    await page.click('[data-control="library"]');
    await expect(page.locator('[data-role="record"]')).toHaveCount(1);
    watcher.assertClean();
  });

  test('storage blocked: tells the person to keep the file', async ({ page, context }) => {
    const watcher = watch(context);
    await context.addInitScript(() => {
      const blocked = () => {
        throw new DOMException('The operation is insecure.', 'SecurityError');
      };
      Object.defineProperty(window, 'indexedDB', { configurable: true, get: blocked });
      Object.defineProperty(window, 'localStorage', { configurable: true, get: blocked });
    });
    await noShareSheet(page);
    await toCopyScreen(page);
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-control="tear-off"]')]);
    await expect(page.locator('[data-role="tear-status"]')).toHaveText(
      `Saved as ${download.suggestedFilename()}. Give this file to the other person. Keep this file. It is not kept on this phone.`,
    );
    await expectBesideTearOff(page);
    watcher.assertClean();
  });
});
