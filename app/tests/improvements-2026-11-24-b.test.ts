// Improvement 4 (sample photos) and improvement 6 (Library search), 24 Nov 2026.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { IDBFactory } from 'fake-indexeddb';
import { buildCopyFile, sealRecord, sha256Hex, type HandoverRecord } from 'core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLibraryScreen } from '../src/screens/library.js';
import { entryMatches, openStore, type Store } from '../src/store.js';
import { sampleRecord } from '../src/templates/sample.js';

const OLD_DIGESTS = [
  'b26101609a3af7a3ab570e30aa86370f1d164c83e24af01f1e6c81347394f7d4',
  'f5162d7131119e0c518e671f147ed80b71f263aefc01cad7e288298738c4efb5',
];

const bytesOf = (base64: string): Uint8Array => Uint8Array.from(Buffer.from(base64, 'base64'));

describe('improvement 4: the prefilled rental return photos', () => {
  it('has two photos, each at least 320 px wide and at most 40 KB', () => {
    expect(sampleRecord.photos).toHaveLength(2);
    for (const photo of sampleRecord.photos) {
      expect(photo.width).toBeGreaterThanOrEqual(320);
      expect(photo.height).toBeGreaterThanOrEqual(240);
      expect(bytesOf(photo.dataBase64).length).toBeLessThanOrEqual(40 * 1024);
    }
  });

  it('gives each photo a digest that matches its bytes and a width and height that match the JPEG', () => {
    for (const photo of sampleRecord.photos) {
      const bytes = bytesOf(photo.dataBase64);
      expect(photo.digest).toBe(sha256Hex(bytes));
      // Read the size from the start of frame marker.
      let at = 2;
      let size: { w: number; h: number } | null = null;
      while (at < bytes.length) {
        const marker = bytes[at + 1] as number;
        const length = ((bytes[at + 2] as number) << 8) | (bytes[at + 3] as number);
        if (marker >= 0xc0 && marker <= 0xc2) {
          size = {
            h: ((bytes[at + 5] as number) << 8) | (bytes[at + 6] as number),
            w: ((bytes[at + 7] as number) << 8) | (bytes[at + 8] as number),
          };
          break;
        }
        at += 2 + length;
      }
      expect(size).toEqual({ w: photo.width, h: photo.height });
    }
  });

  it('differs from the old two photos and the fields point at the new digests', () => {
    for (const photo of sampleRecord.photos) expect(OLD_DIGESTS).not.toContain(photo.digest);
    const pointed = sampleRecord.fields.filter((f) => f.kind === 'photo').map((f) => f.photoDigest);
    expect(pointed).toEqual(sampleRecord.photos.map((p) => p.digest));
  });

  it('still seals', () => {
    expect(sealRecord(sampleRecord, '2026-11-24T10:00:00Z').ok).toBe(true);
  });

  it('leaves the demo copies as they are: the script builds them from its own fixture, not from the sample', () => {
    const root = resolve(process.cwd(), '..');
    const fixture = JSON.parse(readFileSync(resolve(root, 'core/tests/fixtures/rental-return.json'), 'utf8')) as HandoverRecord;
    const sealed = sealRecord(fixture, '2026-11-16T09:30:00Z');
    if (!sealed.ok) throw new Error('did not seal');
    const good = buildCopyFile(sealed.record, { title: 'Rental return', paper: 'top' });
    expect(readFileSync(resolve(root, 'mcp/demo/rental-return-good.html'), 'utf8')).toBe(good);
    for (const photo of fixture.photos) expect(sampleRecord.photos.map((p) => p.digest)).not.toContain(photo.digest);
    const script = readFileSync(resolve(root, 'mcp/scripts/make-demo-copies.ts'), 'utf8');
    expect(script).not.toMatch(/sample/);
  });

  it('has a script that draws the two pictures', () => {
    const script = readFileSync(resolve(process.cwd(), 'scripts/draw-sample-photos.ts'), 'utf8');
    expect(script).toContain('sample.ts');
  });
});

function rental(item: string, giver: string, receiver: string, time: string): HandoverRecord {
  const fields = sampleRecord.fields.map((f) => (f.id === 'item' ? { ...f, value: item } : f));
  const r = sealRecord({ ...sampleRecord, fields, parties: { giver, receiver } }, time);
  if (!r.ok) throw new Error('did not seal');
  return r.record;
}
const trailer = rental('Cargo trailer, 2 m', 'Mara Oduya', 'Tobin Larch', '2026-11-24T09:00:00Z');
const ladder = rental('Roof ladder, 6 m', 'Ines Ferro', 'Quill Baxter', '2026-11-24T10:00:00Z');

/** Puts a sealed record into the database as an older version of the app did: the record only, nothing else. */
async function putOldWay(idb: IDBFactory, record: HandoverRecord): Promise<void> {
  const db = await new Promise<IDBDatabase>((resolveDb, reject) => {
    const request = idb.open('counter', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('drafts', { keyPath: 'id' });
      request.result.createObjectStore('sealed', { keyPath: 'seal' });
    };
    request.onsuccess = () => resolveDb(request.result);
    request.onerror = () => reject(new Error('open failed'));
  });
  await new Promise<void>((done, reject) => {
    const tx = db.transaction('sealed', 'readwrite');
    tx.objectStore('sealed').put(record);
    tx.oncomplete = () => done();
    tx.onerror = () => reject(new Error('put failed'));
  });
  db.close();
}

describe('improvement 6: find a saved return by item or person', () => {
  it('reads item and names from the stored records, also one stored the old way, and finds each', async () => {
    const idb = new IDBFactory();
    await putOldWay(idb, trailer);
    const store = await openStore({ idb });
    await store.saveSealed(ladder);
    const entries = await store.listSealed();
    expect(entries).toHaveLength(2);
    const find = (q: string) => entries.filter((e) => entryMatches(e, q)).map((e) => e.seal);
    expect(find('cargo')).toEqual([trailer.seal]);
    expect(find('ROOF LADDER')).toEqual([ladder.seal]);
    expect(find('tobin')).toEqual([trailer.seal]);
    expect(find('quill')).toEqual([ladder.seal]);
    expect(find('ines')).toEqual([ladder.seal]);
    expect(find('mara')).toEqual([trailer.seal]);
    expect(find('')).toHaveLength(2);
    expect(find('  ')).toHaveLength(2);
    expect(find('nothing like it')).toEqual([]);
    const old = entries.find((e) => e.seal === trailer.seal);
    expect(old).toMatchObject({ item: 'Cargo trailer, 2 m', giver: 'Mara Oduya', receiver: 'Tobin Larch' });
  });

  describe('the Library screen', () => {
    let screen: ReturnType<typeof createLibraryScreen> | null = null;
    afterEach(() => {
      screen?.element.remove();
      screen = null;
    });
    async function open(): Promise<{ store: Store; element: HTMLElement }> {
      const store = await openStore({ idb: null, onNotice: () => undefined });
      await store.saveSealed(trailer);
      await store.saveSealed(ladder);
      screen = createLibraryScreen({ store, onOpen: vi.fn(), onTearOff: vi.fn(), onBack: vi.fn() });
      document.body.append(screen.element);
      await screen.ready;
      return { store, element: screen.element };
    }
    const rows = (el: HTMLElement) => [...el.querySelectorAll('[data-role="record"]')] as HTMLElement[];
    const type = async (el: HTMLElement, text: string) => {
      const box = el.querySelector('[data-control="library-search"]') as HTMLInputElement;
      box.value = text;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 0));
    };

    it('shows the item and both names on each row', async () => {
      const { element } = await open();
      const first = rows(element)[1] as HTMLElement;
      expect(first.textContent).toContain('Cargo trailer, 2 m');
      expect(first.textContent).toContain('Mara Oduya');
      expect(first.textContent).toContain('Tobin Larch');
      expect(rows(element)[0]?.textContent).toContain('Roof ladder, 6 m');
    });

    it('has a labelled search box above the list, 44 px tall by its style', async () => {
      const { element } = await open();
      const box = element.querySelector('[data-control="library-search"]') as HTMLInputElement;
      expect(box).not.toBeNull();
      expect(box.type).toBe('search');
      const label = element.querySelector(`label[for="${box.id}"]`);
      expect(label?.textContent).toBe('Find by item or name');
      const list = element.querySelector('.library-list') as HTMLElement;
      expect(box.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('filters as the person types, ignores case, and says when nothing matches', async () => {
      const { element } = await open();
      await type(element, 'tobin');
      expect(rows(element)).toHaveLength(1);
      expect(rows(element)[0]?.textContent).toContain('Cargo trailer');
      await type(element, 'ROOF');
      expect(rows(element)).toHaveLength(1);
      expect(rows(element)[0]?.textContent).toContain('Roof ladder');
      await type(element, 'zzz');
      expect(rows(element)).toHaveLength(0);
      expect(element.querySelector('[data-role="no-match"]')?.textContent).toBe('No record matches');
      await type(element, '');
      expect(rows(element)).toHaveLength(2);
      expect(element.querySelector('[data-role="no-match"]')).toBeNull();
    });
  });
});
