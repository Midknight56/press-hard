// What three first-time testers and the lead found on 22 Nov 2026 (round 4), checked in a headless browser with sound muted.
// The list with the tester of each row is docs/acceptance/blind-test-fixes-2026-11-22-r4.md.
import { expect, test, type Page } from '@playwright/test';
import { expectScreen, holdStamp, noShareSheet, watch } from './support.js';

const PREFILLED_WORDS = 'Try it prefilled: rental return';

async function sealPrefilled(page: Page): Promise<void> {
  await noShareSheet(page);
  await page.goto('/app/');
  await expectScreen(page, 'pick');
  await page.click('[data-control="pick-prefilled"]');
  await expectScreen(page, 'fill');
  await holdStamp(page, 1300);
  await expectScreen(page, 'copy');
}

/** True when any roller picture of the page is drawn now: not display none, not hidden, not clear. */
const rollShown = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.roll')].some((el) => {
      const style = getComputedStyle(el);
      return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0;
    }),
  );

/** Looks at the roller on every frame for the given time and says on how many frames it was drawn. */
const rollFrames = (page: Page, ms: number) =>
  page.evaluate(
    (time) =>
      new Promise<{ frames: number; shown: number }>((done) => {
        const start = performance.now();
        let frames = 0;
        let shown = 0;
        const look = () => {
          frames += 1;
          const on = [...document.querySelectorAll('.roll')].some((el) => {
            const style = getComputedStyle(el);
            return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0;
          });
          if (on) shown += 1;
          if (performance.now() - start < time) requestAnimationFrame(look);
          else done({ frames, shown });
        };
        look();
      }),
    ms,
  );

const settle = (page: Page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)).then(() => undefined));

// ---------------------------------------------------------------- lead 1: the roller stays on the sealed copy

for (const viewport of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]) {
  test.describe(`lead 1, the roller on the sealed copy, ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('once the peel has played, no roller picture is drawn, and it stays away after the swap', async ({ page, context }) => {
      const watcher = watch(context);
      await sealPrefilled(page);
      await settle(page);
      await page.waitForTimeout(300);
      expect(await rollShown(page), 'the roller is drawn after the peel').toBe(false);
      await page.waitForTimeout(3000);
      expect(await rollShown(page), 'the roller is drawn 3 seconds after the peel').toBe(false);
      await page.click('[data-control="swap-sheets"]');
      await page.click('[data-control="swap-sheets"]');
      expect(await rollShown(page), 'the roller is drawn after Show carbon copy and back').toBe(false);
      watcher.assertClean();
    });

    test('with reduced motion the roller never crosses the copy', async ({ page, context }) => {
      const watcher = watch(context);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await sealPrefilled(page);
      const seen = await rollFrames(page, 1200);
      expect(seen.frames, 'frames looked at').toBeGreaterThan(5);
      expect(seen.shown, 'frames with the roller drawn').toBe(0);
      watcher.assertClean();
    });

    test('while the peel plays the roller crosses the copy', async ({ page }) => {
      await sealPrefilled(page);
      // The copy screen is already on show, so the look starts within a few frames of the peel.
      const seen = await rollFrames(page, 600);
      expect(seen.shown, 'frames with the roller drawn during the peel').toBeGreaterThan(0);
    });
  });
}

// ---------------------------------------------------------------- lead 2: a tap on Hold to seal

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1920, height: 1080 },
]) {
  test.describe(`lead 2, the stamp shows its hold, ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    async function openPrefilled(page: Page): Promise<void> {
      await noShareSheet(page);
      await page.goto('/app/');
      await page.click('[data-control="pick-prefilled"]');
      await expectScreen(page, 'fill');
    }
    const progressVar = (page: Page) => page.locator('[data-control="stamp"]').evaluate((el) => Number(getComputedStyle(el).getPropertyValue('--progress')));

    test('a short press: the button fills while held, the line says keep holding, the fill drains back', async ({ page, context }) => {
      const watcher = watch(context);
      await openPrefilled(page);
      const stamp = page.locator('[data-control="stamp"]');
      const line = page.locator('.stamp-area [data-role="instruction"]');
      await expect(line).toHaveText('Press and hold the stamp');
      await stamp.scrollIntoViewIfNeeded();
      const b = (await stamp.boundingBox()) as { x: number; y: number; width: number; height: number };
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(500);
      expect(await progressVar(page), 'the fill of the button while held').toBeGreaterThan(0.2);
      const fill = await stamp.evaluate((el) => getComputedStyle(el, '::before').backgroundSize);
      expect(parseFloat(fill), `the fill layer of the button (${fill}) follows the hold`).toBeGreaterThan(15);
      await page.mouse.up();
      // The meter drains back: right after the release it is not yet empty.
      expect(await progressVar(page), 'the fill right after the release').toBeGreaterThan(0.02);
      await expect(line).toBeVisible();
      await expect(line).toHaveText('Keep holding until the ring fills');
      const size = await line.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      expect(size, 'font size of the line').toBeGreaterThanOrEqual(12);
      await page.waitForTimeout(900);
      expect(await progressVar(page), 'the fill after the drain').toBe(0);
      await expect(line).toHaveText('Keep holding until the ring fills');
      watcher.assertClean();
    });

    test('a plain click gives the same line', async ({ page }) => {
      await openPrefilled(page);
      await page.locator('[data-control="stamp"]').click();
      await expect(page.locator('.stamp-area [data-role="instruction"]')).toHaveText('Keep holding until the ring fills');
    });

    test('with reduced motion the hold reads in steps, and it empties at once', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openPrefilled(page);
      const stamp = page.locator('[data-control="stamp"]');
      await stamp.scrollIntoViewIfNeeded();
      const b = (await stamp.boundingBox()) as { x: number; y: number; width: number; height: number };
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      const values = new Set<string>();
      for (let i = 0; i < 9; i++) {
        await page.waitForTimeout(100);
        values.add((await stamp.getAttribute('data-progress')) as string);
      }
      expect([...values].filter((v) => !['0', '0.25', '0.5', '0.75'].includes(v)), `values seen ${[...values].join(', ')}`).toEqual([]);
      expect(values.size, 'steps seen').toBeGreaterThanOrEqual(2);
      await page.mouse.up();
      expect(await progressVar(page), 'no drain with reduced motion').toBe(0);
      await expect(page.locator('.stamp-area [data-role="instruction"]')).toHaveText('Keep holding until the ring fills');
    });
  });
}

// ---------------------------------------------------------------- lead 3: a hold on an incomplete form

for (const viewport of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test.describe(`lead 3, a hold on the blank form, ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('goes to the first missing line, puts the focus in it and says what is missing', async ({ page, context }) => {
      const watcher = watch(context);
      await page.goto('/app/');
      await page.click('[data-control="pick-blank"]');
      await expectScreen(page, 'fill');
      const line = page.locator('.stamp-area [data-role="instruction"]');
      const before = await line.innerText();
      expect(before).toBe('Fill in Giver name');
      // The view starts at the foot of the page, so the first line is out of sight on a small screen.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await holdStamp(page, 1500);
      await expect(line).toHaveText('Still missing: Giver name');
      expect(await page.evaluate(() => document.activeElement?.getAttribute('data-control')), 'the focus').toBe('party-giver');
      const where = await page.evaluate(() => {
        const field = (document.querySelector('[data-control="party-giver"]') as HTMLElement).getBoundingClientRect();
        const bar = (document.querySelector('.stamp-area') as HTMLElement).getBoundingClientRect();
        return { top: field.top, bottom: field.bottom, barTop: bar.top, barLeft: bar.left, fieldLeft: field.left, fieldRight: field.right, barRight: bar.right, innerHeight };
      });
      expect(where.top, 'the field is in the view, below the top').toBeGreaterThanOrEqual(0);
      const barCoversRow = where.barTop < where.bottom && where.fieldLeft < where.barRight && where.barLeft < where.fieldRight;
      expect(barCoversRow, `the bar (top ${where.barTop}) covers the field (bottom ${where.bottom})`).toBe(false);
      expect(where.bottom).toBeLessThanOrEqual(where.innerHeight);
      watcher.assertClean();
    });
  });
}

// ---------------------------------------------------------------- lead 4: the landing page

for (const viewport of [
  { width: 360, height: 640 },
  { width: 1920, height: 1080 },
]) {
  test.describe(`lead 4, the landing page, ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('has a second button that opens the prefilled rental return, in the words of the app', async ({ page, context }) => {
      const watcher = watch(context);
      await page.goto('/');
      await expectScreen(page, 'landing');
      const link = page.locator('[data-control="open-prefilled"]');
      await expect(link).toBeVisible();
      await expect(link).toHaveText(PREFILLED_WORDS);
      const boxes = await page.evaluate(() => {
        const rect = (selector: string) => {
          const r = (document.querySelector(selector) as HTMLElement).getBoundingClientRect();
          return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
        };
        return { prefilled: rect('[data-control="open-prefilled"]'), start: rect('[data-control="start"]'), width: document.documentElement.clientWidth };
      });
      const a = boxes.prefilled;
      const s = boxes.start;
      expect(a.height, 'height of the new button').toBeGreaterThanOrEqual(44);
      expect(a.width, 'width of the new button').toBeGreaterThanOrEqual(44);
      expect(a.left, 'left edge').toBeGreaterThanOrEqual(16);
      expect(boxes.width - a.right, 'right edge').toBeGreaterThanOrEqual(16);
      const gapX = Math.max(a.left - s.right, s.left - a.right);
      const gapY = Math.max(a.top - s.bottom, s.top - a.bottom);
      expect(Math.max(gapX, gapY), 'space between the two buttons').toBeGreaterThanOrEqual(12);
      await link.click();
      await expectScreen(page, 'fill');
      await expect(page.locator('[data-role="prefilled-badge"]')).toBeVisible();
      await expect(page.locator('[data-control="party-giver"]')).toHaveValue('Mara Oduya');
      await expect(page.locator('[data-control="stamp"]')).toHaveAttribute('aria-disabled', 'false');
      await expect(page).toHaveURL(/\/app\/$/);
      watcher.assertClean();
    });
  });
}

test('the Open the app button still opens the form picker', async ({ page }) => {
  await page.goto('/');
  await page.click('[data-control="start"]');
  await expectScreen(page, 'pick');
});

// ---------------------------------------------------------------- tester items that were checked in the normal view

test.describe('tester 4c, the unchanged Condition field on the change screen', () => {
  test('only the line that was edited is marked as changed', async ({ page }) => {
    await sealPrefilled(page);
    await page.click('[data-control="tamper"]');
    await expectScreen(page, 'tamper');
    await page.fill('[data-control="field-item"]', 'Cargo trailer, 3 m');
    await page.locator('[data-role="diff"]').first().waitFor();
    expect(await page.locator('[data-field].changed, [data-field][data-changed="true"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-field')))).toEqual(['item']);
    const condition = await page.locator('[data-field="condition"]').evaluate((el) => {
      const style = getComputedStyle(el);
      return { outline: style.outlineStyle, border: style.borderTopColor, className: el.className };
    });
    expect(condition.className).not.toMatch(/changed|missing/);
  });
});

for (const viewport of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]) {
  test(`tester 4b, the stamp bar covers no part of the seal circle once the page is scrolled to it, ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/app/');
    await page.click('[data-control="pick-prefilled"]');
    await expectScreen(page, 'fill');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const result = await page.evaluate(() => {
      const circle = (document.querySelector('.seal-target') as HTMLElement).getBoundingClientRect();
      const bar = (document.querySelector('.stamp-area') as HTMLElement).getBoundingClientRect();
      const covers = circle.bottom > bar.top && circle.top < bar.bottom && circle.left < bar.right && bar.left < circle.right;
      return { covers, circleBottom: circle.bottom, barTop: bar.top };
    });
    expect(result.covers, JSON.stringify(result)).toBe(false);
  });
}
