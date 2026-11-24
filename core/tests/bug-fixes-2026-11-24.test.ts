import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import {
  buildCopyFile,
  findChangedLines,
  parseCopyFile,
  sealRecord,
  validateRecord,
  verifyRecord,
  type HandoverRecord,
} from '../src/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) =>
  JSON.parse(readFileSync(resolve(here, 'fixtures', name), 'utf8')) as HandoverRecord;

function seal(record: HandoverRecord): HandoverRecord {
  const result = sealRecord(record, '2026-11-24T10:00:00Z');
  if (!result.ok) throw new Error(result.problems.join('; '));
  return result.record;
}

/** Runs the check script of a copy file in a real DOM, the way a browser does. */
function runOwnCheck(html: string): { text: string; cls: string } {
  const window = new Window();
  window.document.documentElement.innerHTML = html.replace(/^<!DOCTYPE html>\s*/i, '').replace(/<\/?html[^>]*>/gi, '');
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)][0]?.[1] as string;
  runInNewContext(script, { document: window.document, TextEncoder });
  const stamp = window.document.getElementById('stamp');
  return { text: stamp?.textContent ?? '', cls: stamp?.className ?? '' };
}

describe('bug 2: the copy file check agrees with the Check page on names with spaces', () => {
  // Fixture: giver 'Mara ' (trailing space), receiver ' Tobin  Larch', a text value with spaces at both ends.
  const spaced = seal(fixture('names-with-spaces.json'));
  const html = buildCopyFile(spaced, { title: 'Rental return', paper: 'top' });

  it("the file's own check says matches", () => {
    const result = runOwnCheck(html);
    expect(result.text).toBe('Seal matches this copy');
    expect(result.cls).toBe('ok');
  });

  it('the Check page code says matches for the same file', () => {
    const parsed = parseCopyFile(html);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(verifyRecord(parsed.record)).toBe('matches');
    expect(findChangedLines(html, parsed.record)).toEqual([]);
  });

  it("the file's own check still fails when a name changes by one space", () => {
    const edited = html.replace('<dt>Giver</dt><dd>Mara </dd>', '<dt>Giver</dt><dd>Mara</dd>');
    expect(edited).not.toBe(html);
    expect(runOwnCheck(edited).text).toBe('This copy was changed after sealing');
  });
});

/** The points of the first polyline of one signature figure in a copy file, and the ratio of its svg view box. */
function drawn(html: string, party: 'Giver' | 'Receiver'): { ink: number; box: number } {
  const pattern = new RegExp(`<figure><svg viewBox="0 0 (\\d+) (\\d+)"[^>]*aria-label="Signature of ${party}:[^>]*>([\\s\\S]*?)</svg>`, "g");
  const figure = [...html.matchAll(pattern)][0];
  if (figure === undefined) throw new Error('no signature figure');
  const numbers = [...(figure[3] as string).matchAll(/points="([^"]*)"/g)].flatMap((m) =>
    (m[1] as string).split(' ').map((p) => p.split(',').map(Number) as [number, number]),
  );
  const xs = numbers.map((p) => p[0]);
  const ys = numbers.map((p) => p[1]);
  return {
    ink: (Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys)),
    box: Number(figure[1]) / Number(figure[2]),
  };
}

describe('bug 6: a signature keeps its shape in the copy file', () => {
  const wide = fixture('wide-signature.json');
  const sealedWide = seal(wide);
  const html = buildCopyFile(sealedWide, { title: 'Tool loan', paper: 'top' });

  it('draws a signature from a wide box with the same width to height ratio as it was signed', () => {
    // Strokes span 800 by 100 units of a box 3.54 times as wide as tall: the ink is 8 x 3.54 = 28.32 times as wide as tall.
    const signed = (800 / 100) * (3540 / 1000);
    const { ink, box } = drawn(html, 'Giver');
    expect(Math.abs(ink - signed) / signed).toBeLessThan(0.05);
    expect(Math.abs(box - 3.54) / 3.54).toBeLessThan(0.05);
  });

  it('draws a signature without an aspect in the square, as before', () => {
    expect(drawn(html, 'Receiver').box).toBe(1);
  });

  it('a record with an aspect is valid and the seal changes when the aspect changes', () => {
    const other = structuredClone(wide);
    (other.signatures[0] as { aspect?: number }).aspect = 3000;
    expect(seal(other).seal).not.toBe(sealedWide.seal);
  });

  it('refuses an aspect that is not a whole number from 100 to 20000', () => {
    for (const bad of [0, 99, 20001, 3.5, '3540']) {
      const other = structuredClone(wide);
      (other.signatures[0] as { aspect?: unknown }).aspect = bad;
      expect(validateRecord(other).join(';')).toContain('signatures[0].aspect');
    }
  });

  it('copies made before the aspect existed verify exactly as before', () => {
    const old = fixture('rental-return.json');
    const result = sealRecord(old, '2026-11-20T10:30:00Z');
    if (!result.ok) throw new Error('did not seal');
    expect(result.record.seal).toBe('342bc8a867c859df8a6de15b77b8f449aafa3f91deba3d41692547f632c82cb7');
    const file = buildCopyFile(result.record, { title: 'Rental return', paper: 'top' });
    const parsed = parseCopyFile(file);
    expect(parsed.ok && verifyRecord(parsed.record)).toBe('matches');
    expect(runOwnCheck(file).text).toBe('Seal matches this copy');
    // An old file has the square view box for every signature.
    expect(drawn(file, 'Giver').box).toBe(1);
  });
});

/** WCAG contrast ratio of two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const light = (hex: string): number => {
    const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const [r, g, bl] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('bug 18: every text colour of the copy file is readable', () => {
  const sealed = seal(fixture('names-with-spaces.json'));
  for (const paper of ['top', 'carbon'] as const) {
    it(`reaches 4.5 to 1 on the ${paper} paper`, () => {
      const html = buildCopyFile(sealed, { title: 'Tool loan', paper });
      const css = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] as string;
      const background = new RegExp(`\\.paper-${paper} main \\{[^}]*background: (#[0-9a-f]{6})`).exec(css)?.[1] as string;
      expect(background).toMatch(/^#[0-9a-f]{6}$/);
      const colours = [...css.matchAll(/(?<![-\w])color: (#[0-9a-f]{6})/g)].map((m) => m[1] as string);
      expect(colours.length).toBeGreaterThan(4);
      for (const colour of colours) {
        expect(contrast(colour, background), `${colour} on ${background}`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }

  it('the colour of the Not filled text is one of the colours checked', () => {
    const html = buildCopyFile(sealed, { title: 'Tool loan', paper: 'carbon' });
    expect(html).toMatch(/\.empty \{ color: #[0-9a-f]{6}/);
  });
});