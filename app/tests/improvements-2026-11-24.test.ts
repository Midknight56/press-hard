import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sealRecord, type HandoverRecord } from 'core';
import { describe, expect, it, vi } from 'vitest';
import { precacheList } from '../scripts/precache.js';
import { copyFileName, prepareCopy, tearOff, type ShareEnv, type TearOffResult } from '../src/share.js';
import { sampleRecord } from '../src/templates/sample.js';
import { runTearOff, tearOffLines } from '../src/tear-status.js';
import { createVerifyPage } from '../src/verify/page.js';

const root = resolve(import.meta.dirname, '..', '..');
const demo = (name: string) => readFileSync(resolve(root, 'mcp', 'demo', name), 'utf8');

const sealed = (() => {
  const r = sealRecord(sampleRecord, '2026-11-16T09:30:00Z');
  if (!r.ok) throw new Error('sample did not seal');
  return r.record as HandoverRecord;
})();
const fileName = copyFileName(sealed);

describe('item 1: the two example copies', () => {
  it('are in the list of files kept for offline use', () => {
    const list = precacheList(['index.html', 'examples/rental-return-good.html', 'examples/rental-return-changed.html', 'assets/a.js']);
    expect(list).toContain('./examples/rental-return-good.html');
    expect(list).toContain('./examples/rental-return-changed.html');
  });

  it('the landing page has both actions before the loop, with the old and the new control names', () => {
    const html = readFileSync(resolve(root, 'site', 'index.html'), 'utf8');
    const loop = html.indexOf('id="loop"');
    const prefilled = html.indexOf('data-control="open-prefilled"');
    const compare = html.indexOf('data-control="open-compare"');
    expect(prefilled).toBeGreaterThan(-1);
    expect(compare).toBeGreaterThan(-1);
    expect(prefilled).toBeLessThan(loop);
    expect(compare).toBeLessThan(loop);
    expect(html).toContain('href="app/#prefilled"');
    expect(html).toContain('>Try it prefilled: rental return<');
    expect(html).toContain('>Compare two copies<');
  });

  it('the check page shows the example copies with a clear label and no visitor file', async () => {
    const page = createVerifyPage();
    document.body.append(page.element);
    const files = [
      new File([demo('rental-return-good.html')], 'rental-return-good.html', { type: 'text/html' }),
      new File([demo('rental-return-changed.html')], 'rental-return-changed.html', { type: 'text/html' }),
    ];
    await page.loadExample(files);
    const input = page.element.querySelector<HTMLInputElement>('[data-control="verify-file"]');
    expect(input?.files?.length ?? 0).toBe(0);
    expect(page.element.querySelector('[data-role="example-label"]')?.textContent).toBe('Example: two copies of one rental return');
    expect(page.element.querySelector('[data-role="verdict"]')?.textContent).toBe('First copy: Seal matches');
    expect(page.element.querySelector('[data-role="verdict-b"]')?.textContent).toBe('Second copy: Changed after sealing');
    expect(page.element.querySelectorAll('.line.changed').length).toBe(1);
    // A file chosen by the visitor takes the place of the example.
    await page.loadFiles([files[1] as File]);
    expect(page.element.querySelector('[data-role="example-label"]')).toBeNull();
    page.element.remove();
  });
});

describe('item 2: the lines after Tear off', () => {
  it('download: names the file and says to give it to the other person', () => {
    expect(tearOffLines('downloaded', fileName, true)).toEqual([`Saved as ${fileName}.`, 'Give this file to the other person.']);
  });

  it('share: says it was shared through the share menu and nothing about the other person', () => {
    const lines = tearOffLines('shared', fileName, true);
    expect(lines).toEqual(['Shared through the share menu.']);
  });

  it('cancelled: says it was cancelled', () => {
    expect(tearOffLines('cancelled', fileName, true)).toEqual(['Share cancelled.']);
  });

  it('blocked storage: tells the person to keep the file', () => {
    for (const result of ['shared', 'downloaded', 'cancelled'] as TearOffResult[]) {
      const lines = tearOffLines(result, fileName, false);
      expect(lines.at(-1)).toBe('Keep this file. It is not kept on this phone.');
    }
  });

  it('no line has a dash between words', () => {
    for (const result of ['shared', 'downloaded', 'cancelled'] as TearOffResult[]) {
      for (const line of tearOffLines(result, fileName, false)) {
        expect(line.replace(fileName, '')).not.toMatch(/\s[-\u2013\u2014]\s|\w[-\u2013\u2014]\w/);
      }
    }
  });

  it('runTearOff writes the lines into a polite status and offers Try again after a cancel', async () => {
    const status = document.createElement('div');
    status.setAttribute('aria-live', 'polite');
    const results: TearOffResult[] = ['cancelled', 'shared'];
    const attempt = vi.fn(async () => results.shift() as TearOffResult);
    const done = vi.fn();
    await runTearOff(status, attempt, { fileName, persistent: () => true, onDone: done });
    expect(status.textContent).toContain('Share cancelled.');
    const retry = status.querySelector<HTMLButtonElement>('[data-control="tear-off-retry"]');
    expect(retry?.textContent).toBe('Try again');
    retry?.click();
    await vi.waitFor(() => expect(status.textContent).toContain('Shared through the share menu.'));
    expect(attempt).toHaveBeenCalledTimes(2);
    expect(status.querySelector('[data-control="tear-off-retry"]')).toBeNull();
    expect(done).toHaveBeenCalledTimes(2);
  });

  it('runTearOff says the copy could not be saved when the attempt throws', async () => {
    const status = document.createElement('div');
    await runTearOff(
      status,
      async () => {
        throw new Error('no');
      },
      { fileName, persistent: () => true },
    );
    expect(status.textContent).toBe('The copy could not be saved.');
  });

  it('a second try makes a file with the same bytes', async () => {
    const texts: string[] = [];
    const env: ShareEnv = {
      navigator: {
        canShare: () => true,
        share: async (data) => {
          texts.push(await (data.files?.[0] as File).text());
          if (texts.length === 1) throw new DOMException('cancelled', 'AbortError');
        },
      },
      download: () => undefined,
    };
    expect(await tearOff(sealed, env)).toBe('cancelled');
    expect(await tearOff(sealed, env)).toBe('shared');
    expect(texts).toHaveLength(2);
    expect(texts[0]).toBe(texts[1]);
    expect(texts[0]).toBe(prepareCopy(sealed).html);
  });
});
