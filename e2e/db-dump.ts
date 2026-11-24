import type { Page } from '@playwright/test';

/** Every object of every object store (or of one store) of the browser database `counter`, as one text. */
export async function dumpDatabase(page: Page, only?: string): Promise<string> {
  return page.evaluate(
    (only) =>
      new Promise<string>((resolve, reject) => {
        const open = indexedDB.open('counter');
        open.onerror = () => reject(new Error('open failed'));
        open.onsuccess = () => {
          const db = open.result;
          const names = [...db.objectStoreNames].filter((n) => only === undefined || n === only);
          const parts: string[] = [];
          let left = names.length;
          if (left === 0) resolve('');
          for (const name of names) {
            const all = db.transaction(name).objectStore(name).getAll();
            all.onsuccess = () => {
              parts.push(JSON.stringify(all.result));
              if (--left === 0) {
                db.close();
                resolve(parts.join('\n'));
              }
            };
          }
        };
      }),
    only,
  );
}
