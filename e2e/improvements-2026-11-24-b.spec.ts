import { expect, test, type Page } from '@playwright/test';
import { expectScreen, holdStamp, noShareSheet, watch } from './support.js';

test.use({ viewport: { width: 390, height: 844 } });

async function sealPrefilled(page: Page, edit?: { item: string; giver: string; receiver: string }): Promise<void> {
  await page.goto('/app/');
  await expectScreen(page, 'pick');
  await page.click('[data-control="pick-prefilled"]');
  await expectScreen(page, 'fill');
  if (edit !== undefined) {
    await page.fill('[data-control="field-item"]', edit.item);
    await page.fill('[data-control="party-giver"]', edit.giver);
    await page.fill('[data-control="party-receiver"]', edit.receiver);
  }
  await holdStamp(page, 1500);
  await expectScreen(page, 'copy');
}

test('improvement 4: the prefilled record shows two real size photos on the fill screen and on the copy', async ({ page, context }, testInfo) => {
  const watcher = watch(context);
  await noShareSheet(page);
  await page.goto('/app/');
  await page.click('[data-control="pick-prefilled"]');
  await expectScreen(page, 'fill');
  const onFill = page.locator('[data-screen="fill"] img.photo');
  await expect(onFill).toHaveCount(2);
  await onFill.first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('fill-photos.png'), fullPage: true });
  await holdStamp(page, 1500);
  await expectScreen(page, 'copy');
  const photos = page.locator('[data-screen="copy"] img.photo');
  await expect(photos.first()).toBeAttached();
  const count = await photos.count();
  let seen = 0;
  for (let i = 0; i < count; i++) {
    const photo = photos.nth(i);
    if (!(await photo.isVisible())) continue;
    await photo.scrollIntoViewIfNeeded();
    const box = await photo.boundingBox();
    expect(box, `photo ${i} has a box`).not.toBeNull();
    expect(box?.width ?? 0, `photo ${i} visible width`).toBeGreaterThanOrEqual(120);
    expect(await photo.evaluate((img) => (img as HTMLImageElement).naturalWidth), `photo ${i} natural width`).toBeGreaterThanOrEqual(320);
    seen += 1;
  }
  expect(seen, 'visible photos on the copy').toBeGreaterThanOrEqual(2);
  watcher.assertClean();
});

test('improvement 6: Library rows show item and names, and the search box filters them', async ({ page, context }) => {
  const watcher = watch(context);
  await noShareSheet(page);
  await sealPrefilled(page, { item: 'Cargo trailer, 2 m', giver: 'Mara Oduya', receiver: 'Tobin Larch' });
  await sealPrefilled(page, { item: 'Roof ladder, 6 m', giver: 'Ines Ferro', receiver: 'Quill Baxter' });
  await page.click('[data-control="nav-library"]');
  await expectScreen(page, 'library');
  const rows = page.locator('[data-role="record"]');
  await expect(rows).toHaveCount(2);
  const ladder = rows.filter({ hasText: 'Roof ladder, 6 m' });
  await expect(ladder).toContainText('Ines Ferro');
  await expect(ladder).toContainText('Quill Baxter');
  const trailer = rows.filter({ hasText: 'Cargo trailer, 2 m' });
  await expect(trailer).toContainText('Mara Oduya');
  await expect(trailer).toContainText('Tobin Larch');

  const search = page.getByLabel('Find by item or name');
  const box = await search.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(box?.x ?? 0).toBeGreaterThanOrEqual(16);
  await search.fill('tobin');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Cargo trailer, 2 m');
  await search.fill('QUILL');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Roof ladder, 6 m');
  await search.fill('zzz nothing');
  await expect(rows).toHaveCount(0);
  await expect(page.locator('[data-role="no-match"]')).toHaveText('No record matches');
  await search.fill('');
  await expect(rows).toHaveCount(2);
  watcher.assertClean();
});
