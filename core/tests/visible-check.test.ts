import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { buildCopyFile, findChangedLines, parseCopyFile, sealRecord, sealWords, type HandoverRecord } from '../src/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(resolve(here, 'fixtures', 'rental-return.json'), 'utf8')) as HandoverRecord;
const sealed = (() => {
  const result = sealRecord(fixture, '2026-11-20T10:30:00Z');
  if (!result.ok) throw new Error(result.problems.join('; '));
  return result.record;
})();

const options = { title: 'Rental return', paper: 'carbon' as const };
const html = buildCopyFile(sealed, options);

const RECORD_OPEN = '<script id="record" type="application/json">';
/** Replaces a string in the visible HTML only (before the record script element). */
const editVisibleOnly = (fullHtml: string, from: string, to: string): string => {
  const recordIndex = fullHtml.indexOf(RECORD_OPEN);
  const visiblePart = fullHtml.slice(0, recordIndex);
  const rest = fullHtml.slice(recordIndex);
  expect(visiblePart, `expected visible HTML to contain ${from}`).toContain(from);
  return visiblePart.replace(from, to) + rest;
};

const inlineScript = (fullHtml: string): string => {
  const found = [...fullHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  expect(found).toHaveLength(1);
  return (found[0] as RegExpMatchArray)[1] as string;
};

const recordText = (fullHtml: string): string => {
  const open = '<script id="record" type="application/json">';
  const start = fullHtml.indexOf(open) + open.length;
  return fullHtml.slice(start, fullHtml.indexOf('</script>', start));
};

/** Executes the check script in a simulated DOM context representing the HTML document. */
const runScriptWithDom = (fullHtml: string): { stampText: string; stampClass: string } => {
  const stamp = { textContent: 'not run', className: '' };

  // Parse visible main from HTML text to construct DOM mock
  const mainOpen = fullHtml.indexOf('<main');
  const mainClose = fullHtml.indexOf('</main>') + '</main>'.length;
  const mainHtml = fullHtml.slice(mainOpen, mainClose);

  // Helper mock DOM parser for testing checkScript in Node
  const extractText = (h: string, tag: string) => {
    const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(h);
    return m && m[1] ? m[1].replace(/<[^>]+>/g, '').trim() : '';
  };

  const getAttr = (h: string, tag: string, attr: string) => {
    const m = new RegExp(`<${tag}[^>]*\\s${attr}=["']([^"']*)["']`, 'i').exec(h);
    return m ? m[1] : null;
  };

  const elements: Record<string, unknown> = {
    stamp,
    record: { textContent: recordText(fullHtml) },
  };

  const dlMatches = [...mainHtml.matchAll(/<dl>([\s\S]*?)<\/dl>/gi)];
  const peopleDl = dlMatches[0]?.[1] ?? '';
  const formDl = dlMatches[1]?.[1] ?? '';

  const parseDtsAndDds = (dlContent: string) => {
    const dts = [...dlContent.matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>/gi)].map((m) => (m[1] ?? '').trim());
    const dds = [...dlContent.matchAll(/<dd[^>]*>([\s\S]*?)<\/dd>/gi)].map((m) => {
      const raw = (m[1] ?? '').trim();
      const text = raw.replace(/<[^>]+>/g, '').trim();
      const imgMatch = /<img[^>]*\ssrc=["']([^"']*)["'][^>]*\swidth=["']([^"']*)["'][^>]*\sheight=["']([^"']*)["']/i.exec(raw);
      const capMatch = /<figcaption>([\s\S]*?)<\/figcaption>/i.exec(raw);
      return {
        textContent: text,
        querySelector: (sel: string) => {
          if (sel === 'img' && imgMatch) {
            return {
              getAttribute: (a: string) => (a === 'src' ? imgMatch[1] : a === 'width' ? imgMatch[2] : a === 'height' ? imgMatch[3] : null),
            };
          }
          if (sel === 'figcaption' && capMatch && capMatch[1]) {
            return { textContent: capMatch[1].trim() };
          }
          return null;
        },
      };
    });
    return { dts, dds };
  };

  const peoplePairs = parseDtsAndDds(peopleDl);
  const formPairs = parseDtsAndDds(formDl);

  const mainMock = {
    querySelector: (selector: string) => {
      if (selector === 'h1') return { textContent: extractText(mainHtml, 'h1') };
      if (selector === 'p.meta') return { textContent: extractText(mainHtml, 'p') };
      if (selector === '.seal .words') {
        const m = /<p class="words">([\s\S]*?)<\/p>/.exec(mainHtml);
        return m && m[1] ? { textContent: m[1].trim() } : null;
      }
      if (selector === '.seal .hash') {
        const m = /<p class="hash">([\s\S]*?)<\/p>/.exec(mainHtml);
        return m && m[1] ? { textContent: m[1].trim() } : null;
      }
      return null;
    },
    querySelectorAll: (selector: string) => {
      if (selector === 'dl') {
        return [
          {
            querySelectorAll: (sub: string) => {
              if (sub.includes('dt')) return peoplePairs.dts.map((t) => ({ textContent: t }));
              if (sub.includes('dd')) return peoplePairs.dds;
              return [];
            },
          },
          {
            querySelectorAll: (sub: string) => {
              if (sub.includes('dt')) return formPairs.dts.map((t) => ({ textContent: t }));
              if (sub.includes('dd')) return formPairs.dds;
              return [];
            },
          },
        ];
      }
      if (selector === 'figure') {
        const sigMatches = [...mainHtml.matchAll(/<figure>([\s\S]*?)<\/figure>/gi)];
        return sigMatches.map((sm) => {
          const sm1 = sm[1] ?? '';
          const cap = /<figcaption>([\s\S]*?)<\/figcaption>/.exec(sm1)?.[1] ?? '';
          const ariaLabel = /aria-label=["']([^"']*)["']/.exec(sm1)?.[1] ?? null;
          const circles = [...sm1.matchAll(/<circle\s+cx=["']([^"']*)["']\s+cy=["']([^"']*)["']/g)].map((cm) => ({
            tagName: 'circle',
            getAttribute: (a: string) => (a === 'cx' ? cm[1] ?? null : a === 'cy' ? cm[2] ?? null : null),
          }));
          const polylines = [...sm1.matchAll(/<polyline\s+points=["']([^"']*)["']/g)].map((pm) => ({
            tagName: 'polyline',
            getAttribute: (a: string) => (a === 'points' ? pm[1] ?? null : null),
          }));
          return {
            querySelector: (sel: string) => {
              if (sel === 'figcaption') return { textContent: cap };
              if (sel === 'svg') return {
                getAttribute: (a: string) => (a === 'aria-label' ? ariaLabel : null),
                querySelectorAll: () => [...circles, ...polylines],
              };
              return null;
            },
          };
        });
      }
      return [];
    },
  };

  const document = {
    getElementById: (id: string) => elements[id] ?? null,
    querySelector: (sel: string) => (sel === 'main' ? mainMock : elements[sel] ?? null),
    body: {
      className: getAttr(fullHtml, 'body', 'class') ?? '',
      classList: {
        contains: (c: string) => (getAttr(fullHtml, 'body', 'class') ?? '').includes(c),
      },
    },
  };

  runInNewContext(inlineScript(fullHtml), { document, TextEncoder });
  return { stampText: stamp.textContent, stampClass: stamp.className };
};

describe('verification gap: visible text changes must fail the check', () => {
  it('editing visible Mileage from 48210.5 km to 99999.9 km fails the check', () => {
    // Tester Sonnet 3 found that changing only visible text "312.5 km" to "999.5 km" still showed "Seal matches this copy"
    const edited = editVisibleOnly(html, '48210.5 km', '99999.9 km');
    expect(edited).not.toBe(html);

    // 1. findChangedLines must catch that fields.mileage was changed in visible text
    const parsed = parseCopyFile(edited);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const changed = findChangedLines(edited, parsed.record);
    expect(changed).toContain('fields.mileage');

    // 2. The inline check script inside the copy file must show "This copy was changed after sealing"
    const result = runScriptWithDom(edited);
    expect(result.stampText).toBe('This copy was changed after sealing');
    expect(result.stampClass).toBe('bad');
  });

  it('an edit of any visible value fails the check', () => {
    // Every value a person can see on the copy:
    // Form title, sealedAt, Giver, Receiver, field label, field value, seal words, seal hash
    const edits: Array<{ label: string; from: string; to: string; expectedLine: string }> = [
      { label: 'form title', from: '<h1>Rental return</h1>', to: '<h1>Trailer return</h1>', expectedLine: 'form.title' },
      { label: 'time of sealing', from: 'Sealed at 2026-11-20T10:30:00Z', to: 'Sealed at 2026-11-21T10:30:00Z', expectedLine: 'sealedAt' },
      { label: 'giver name', from: '<dt>Giver</dt><dd>Mara Oduya</dd>', to: '<dt>Giver</dt><dd>Mara Oduyo</dd>', expectedLine: 'parties.giver' },
      { label: 'receiver name', from: '<dt>Receiver</dt><dd>Tobin Larch</dd>', to: '<dt>Receiver</dt><dd>Tobin Larsh</dd>', expectedLine: 'parties.receiver' },
      { label: 'field value', from: '<dd>Cargo van, white</dd>', to: '<dd>Cargo van, blue</dd>', expectedLine: 'fields.item' },
      { label: 'field label', from: '<dt>Fuel level</dt>', to: '<dt>Gas level</dt>', expectedLine: 'fields.fuel' },
      { label: 'seal words', from: sealWords(sealed.seal as string), to: 'wrong-seal-words-now', expectedLine: 'seal.words' },
      { label: 'seal hash', from: sealed.seal as string, to: '0'.repeat(64), expectedLine: 'seal.hash' },
    ];

    for (const { label, from, to, expectedLine } of edits) {
      const edited = editVisibleOnly(html, from, to);
      const parsed = parseCopyFile(edited);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;

      const changed = findChangedLines(edited, parsed.record);
      expect(changed, `edit of ${label} must be detected`).toContain(expectedLine);

      const result = runScriptWithDom(edited);
      expect(result.stampText, `edit of ${label} must fail inline check`).toBe('This copy was changed after sealing');
      expect(result.stampClass, `edit of ${label} must set bad class`).toBe('bad');
    }
  });
});
