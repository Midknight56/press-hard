import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { editRecordValue, expectScreen, holdStamp, noShareSheet, tearOffTo, writeText } from './support.js';

const MIN = 4.5;

interface Sample {
  tag: string;
  text: string;
  color: string;
  background: string;
  ratio: number;
  /** False when the paper under the text is not one plain opaque colour. */
  plain: boolean;
  inside: boolean;
}

/** Makes a sealed pickup and its linked return with the sample, and keeps both copy files. */
async function makePair(page: Page, testInfo: TestInfo): Promise<{ pickup: { path: string; text: string }; ret: { path: string; text: string } }> {
  await noShareSheet(page);
  await page.goto('/');
  await page.click('[data-control="open-rental"]');
  await expectScreen(page, 'fill');
  await holdStamp(page, 1300);
  await expectScreen(page, 'copy');
  const pickup = await tearOffTo(page, testInfo, 'pickup.html');
  await page.click('[data-control="start-return"]');
  await expectScreen(page, 'fill');
  await holdStamp(page, 1300);
  await expectScreen(page, 'copy');
  const ret = await tearOffTo(page, testInfo, 'return.html');
  return { pickup, ret };
}

/** Runs in the page: every visible text node under the pair panel, its colour and the real paper under it. */
async function pairSamples(page: Page, selector = '[data-role="rental-pair"]'): Promise<{ samples: Sample[]; panel: { left: number; right: number }; overflow: number }> {
  return page.evaluate((sel) => {
    const parse = (value: string): [number, number, number, number] => {
      const m = /rgba?\(([^)]+)\)/.exec(value);
      if (m === null) return [0, 0, 0, 0];
      const parts = (m[1] as string).split(/[\s,/]+/).filter(Boolean).map(Number);
      return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
    };
    const lum = (c: number[]) => {
      const f = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(c[0] as number) + 0.7152 * f(c[1] as number) + 0.0722 * f(c[2] as number);
    };
    const panel = document.querySelector(sel) as HTMLElement;
    const rect = panel.getBoundingClientRect();
    const samples: Sample[] = [];
    const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const text = (node.textContent ?? '').trim();
      const el = node.parentElement;
      if (text === '' || el === null) continue;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none') continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (box.width === 0 && box.height === 0) continue;
      // The paper: layers from the element up, until one is opaque. A background image on the way makes it not plain.
      let plain = true;
      let layers: [number, number, number, number][] = [];
      for (let up: HTMLElement | null = el; up !== null; up = up.parentElement) {
        const s = getComputedStyle(up);
        if (s.backgroundImage !== 'none') plain = false;
        const c = parse(s.backgroundColor);
        if (c[3] > 0) layers.push(c);
        if (c[3] >= 1) break;
      }
      let base: number[] = [255, 255, 255];
      if (!(layers.length > 0 && (layers[layers.length - 1] as number[])[3] === 1)) plain = false;
      layers = layers.reverse();
      for (const layer of layers) {
        base = [0, 1, 2].map((i) => (layer[i] as number) * layer[3] + (base[i] as number) * (1 - layer[3]));
      }
      const fg = parse(style.color);
      const fgMixed = [0, 1, 2].map((i) => fg[i] as number * fg[3] + (base[i] as number) * (1 - fg[3]));
      const a = lum(fgMixed);
      const b = lum(base);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      samples.push({
        tag: el.tagName.toLowerCase() + (el.className ? `.${String(el.className).split(' ').join('.')}` : ''),
        text,
        color: style.color,
        background: `rgb(${base.map(Math.round).join(',')})`,
        ratio,
        plain,
        inside: box.left >= rect.left - 0.5 && box.right <= rect.right + 0.5,
      });
    }
    const page = document.documentElement;
    return { samples, panel: { left: rect.left, right: rect.right }, overflow: page.scrollWidth - page.clientWidth };
  }, selector);
}

function expectReadable(samples: Sample[], needles: string[]): void {
  const low = samples.filter((s) => s.ratio < MIN).map((s) => `${s.tag} "${s.text.slice(0, 60)}" ${s.color} on ${s.background}: ${s.ratio.toFixed(2)}`);
  expect(low, 'text under 4.5:1 against its own paper').toEqual([]);
  expect(samples.filter((s) => !s.plain), 'text over something other than one plain opaque colour').toEqual([]);
  expect(samples.filter((s) => !s.inside).map((s) => s.text), 'text outside the panel').toEqual([]);
  for (const needle of needles) {
    expect(samples.some((s) => s.text.includes(needle)), `rendered text "${needle}"`).toBe(true);
  }
}

const configs = [
  { width: 1280, height: 800, scheme: 'light' },
  { width: 1280, height: 800, scheme: 'dark' },
  { width: 360, height: 740, scheme: 'light' },
  { width: 360, height: 740, scheme: 'dark' },
] as const;

for (const config of configs) {
  test.describe(`pair check at ${config.width} px, ${config.scheme} system setting`, () => {
    test.use({ viewport: { width: config.width, height: config.height }, colorScheme: config.scheme });

    test('matched pair, changed label, notes, photo captions and failure text read at 4.5:1 or more', async ({ page }, testInfo) => {
      const { pickup, ret } = await makePair(page, testInfo);
      const edited = writeText(testInfo.outputPath('pickup-edited.html'), editRecordValue(pickup.text, 'One scratch on the left panel', 'No damage'));

      await page.goto('/verify/');
      await page.evaluate(() => document.fonts.ready);
      await page.setInputFiles('[data-control="verify-file"]', [pickup.path, ret.path]);
      await expect(page.locator('[data-role="pair-status"]')).toContainText('Matched pair');
      await expect(page.locator('[data-role="pair-photos"] img')).toHaveCount(4);
      let result = await pairSamples(page);
      // The panel and its text are not the same colour (the page text is paper coloured).
      const heading = result.samples.find((s) => s.tag === 'h2');
      expect(heading?.color).not.toBe(heading?.background);
      expectReadable(result.samples, [
        'Rental pickup and return',
        'Matched pair',
        'Sealed',
        'Integrity',
        'Seal matches',
        'Seal words',
        'Pickup, event 1 of 2',
        'Return, event 2 of 2',
        'Which damage was already there at pickup?',
        'Written at pickup',
        'Written at return',
        'Pickup: ',
        'Return: ',
        'One scratch on the left panel',
        '(changed)',
        'A matching seal shows that a copy was not changed after it was sealed',
      ]);
      expect(result.overflow, 'the page is wider than the view').toBeLessThanOrEqual(0);

      await page.goto('/verify/');
      await page.setInputFiles('[data-control="verify-file"]', [edited, ret.path]);
      await expect(page.locator('[data-role="pair-status"]')).toHaveText('Not a matched pair');
      await expect(page.locator('[data-role="pair-reasons"] li').first()).toBeVisible();
      result = await pairSamples(page);
      expectReadable(result.samples, ['Not a matched pair']);
      const reasons = await page.locator('[data-role="pair-reasons"] li').allTextContents();
      expect(reasons.length).toBeGreaterThan(0);
      for (const reason of reasons) expect(result.samples.some((s) => reason.includes(s.text)), `reason "${reason}" was measured`).toBe(true);
      expect(result.overflow, 'the page is wider than the view').toBeLessThanOrEqual(0);
      // The lists of changed parts below the pair are paper too.
      for (const role of ['changed-parts', 'differences']) {
        if ((await page.locator(`[data-role="${role}"]`).count()) === 0) continue;
        const box = await pairSamples(page, `[data-role="${role}"]`);
        // These boxes carry the faint paper tile of the design, so only the ratio on the paper colour is checked.
        expect(box.samples.filter((s) => s.ratio < MIN).map((s) => `${s.text.slice(0, 40)}: ${s.ratio.toFixed(2)}`)).toEqual([]);
        expect(box.samples.length).toBeGreaterThan(1);
      }

      // The side that was edited no longer says Seal matches.
      await expect(page.locator('[data-role="pickup-integrity"]')).not.toHaveText('Seal matches');
    });
  });
}

const seals = [
  { width: 1728, height: 936 },
  { width: 360, height: 740 },
] as const;

for (const view of seals) {
  test.describe(`locked pickup seal at ${view.width} px`, () => {
    test.use({ viewport: { width: view.width, height: view.height } });

    test('label and wrapped value sit apart, the full seal is intact, nothing overflows', async ({ page }, testInfo) => {
      await noShareSheet(page);
      await page.goto('/');
      await page.click('[data-control="open-rental"]');
      await expectScreen(page, 'fill');
      await holdStamp(page, 1300);
      await expectScreen(page, 'copy');
      const pickup = await tearOffTo(page, testInfo, 'pickup.html');
      const pickupWords = (await page.locator('[data-role="seal-words"]').first().innerText()).trim();
      expect(pickupWords).toMatch(/^[a-z]+(?:-[a-z]+){3}$/);
      const seal = /"seal":"([0-9a-f]{64})"/.exec(pickup.text)?.[1];
      expect(seal, 'the pickup copy has a 64 character seal').toBeDefined();
      await page.click('[data-control="start-return"]');
      await expectScreen(page, 'fill');
      await page.evaluate(() => document.fonts.ready);

      const measure = async (long: string | null) =>
        page.evaluate((longValue) => {
          const line = document.querySelector('[data-field="pickup-seal"]') as HTMLElement;
          const label = line.querySelector('.label') as HTMLElement;
          const value = line.querySelector('.value') as HTMLElement;
          if (longValue !== null) value.textContent = longValue;
          const text = (el: HTMLElement) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            const rects = Array.from(range.getClientRects());
            return {
              top: Math.min(...rects.map((r) => r.top)),
              bottom: Math.max(...rects.map((r) => r.bottom)),
              left: Math.min(...rects.map((r) => r.left)),
              right: Math.max(...rects.map((r) => r.right)),
              lines: new Set(rects.map((r) => Math.round(r.top))).size,
            };
          };
          const l = text(label);
          const v = text(value);
          const lineBox = line.getBoundingClientRect();
          const others = Array.from(line.parentElement?.children ?? [])
            .filter((n) => n !== line && n.getBoundingClientRect().height > 0)
            .map((n) => n.getBoundingClientRect())
            .filter((r) => r.left < lineBox.right - 1 && r.right > lineBox.left + 1 && r.top < lineBox.bottom - 1 && r.bottom > lineBox.top + 1);
          const page = document.documentElement;
          return {
            label: l,
            value: v,
            line: { top: lineBox.top, bottom: lineBox.bottom, left: lineBox.left, right: lineBox.right },
            valueBox: value.getBoundingClientRect().toJSON() as { bottom: number; right: number; left: number },
            overlappingRows: others.length,
            font: getComputedStyle(value).fontFamily,
            size: parseFloat(getComputedStyle(value).fontSize),
            content: value.textContent,
            labelText: label.textContent,
            overflow: page.scrollWidth - page.clientWidth,
            valueScroll: value.scrollWidth - value.clientWidth,
          };
        }, long);

      const check = async (long: string | null, expected: string) => {
        const m = await measure(long);
        expect(m.content, 'the exact reference').toBe(expected);
        expect(m.labelText).toBe('Pickup seal');
        expect(m.value.top, 'value starts below the label text').toBeGreaterThanOrEqual(m.label.bottom - 0.01);
        expect(m.value.lines, 'the value wraps and is not cut').toBeGreaterThanOrEqual(1);
        expect(m.value.left).toBeGreaterThanOrEqual(m.line.left - 0.5);
        expect(m.value.right).toBeLessThanOrEqual(m.line.right + 0.5);
        expect(m.value.bottom).toBeLessThanOrEqual(m.line.bottom + 0.5);
        expect(m.valueScroll, 'no sideways scroll inside the value').toBeLessThanOrEqual(0);
        expect(m.overlappingRows, 'rows overlapping the seal line').toBe(0);
        expect(m.font, 'readable identifier font, not the handwriting').not.toMatch(/Gochi/i);
        expect(m.size).toBeGreaterThanOrEqual(13);
        expect(m.overflow, 'the page is wider than the view').toBeLessThanOrEqual(0);
        return m;
      };

      await check(null, pickupWords);
      const long = 'a1b2c3d4'.repeat(25);
      const stress = await check(long, long);
      if (view.width === 360) expect(stress.value.lines, 'a long reference wraps on a phone').toBeGreaterThan(1);

    });

    test('on the sealed return copy the seal line reads the same way', async ({ page }, testInfo) => {
      await noShareSheet(page);
      await page.goto('/');
      await page.click('[data-control="open-rental"]');
      await holdStamp(page, 1300);
      await expectScreen(page, 'copy');
      const pickupWords = (await page.locator('[data-role="seal-words"]').first().innerText()).trim();
      expect(pickupWords).toMatch(/^[a-z]+(?:-[a-z]+){3}$/);
      const pickup = await tearOffTo(page, testInfo, 'pickup.html');
      const pickupSeal = /"seal":"([0-9a-f]{64})"/.exec(pickup.text)?.[1];
      expect(pickupSeal).toBeDefined();
      await page.click('[data-control="start-return"]');
      await holdStamp(page, 1300);
      await expectScreen(page, 'copy');
      await page.evaluate(() => document.fonts.ready);
      const m = await page.evaluate(() => {
        const line = document.querySelector('.copy [data-field="pickup-seal"]') as HTMLElement;
        const label = line.querySelector('.label') as HTMLElement;
        const value = line.querySelector('.value') as HTMLElement;
        const lb = label.getBoundingClientRect();
        const vb = value.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(value);
        const first = Math.min(...Array.from(range.getClientRects()).map((r) => r.top));
        return { labelBottom: lb.bottom, firstTextTop: first, font: getComputedStyle(value).fontFamily, right: vb.right, lineRight: line.getBoundingClientRect().right, text: value.textContent ?? '' };
      });
      expect(m.firstTextTop).toBeGreaterThanOrEqual(m.labelBottom - 0.01);
      expect(m.right).toBeLessThanOrEqual(m.lineRight + 0.5);
      expect(m.font).not.toMatch(/Gochi/i);
      expect(m.text).toBe(pickupWords);
      const returned = await tearOffTo(page, testInfo, 'return.html');
      const payload = /<script id="record" type="application\/json">([\s\S]*?)<\/script>/.exec(returned.text);
      expect(payload).not.toBeNull();
      const fields = JSON.parse(payload![1]!) as { fields: { id: string; value: unknown }[] };
      expect(fields.fields.find((field) => field.id === 'pickup-seal')?.value).toBe(pickupSeal);
    });
  });
}
