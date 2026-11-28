import { sealWords } from 'core';
import { PICKUP_TITLE } from '../rental.js';
import { entryMatches, type Draft, type SealedEntry, type Store } from '../store.js';

export interface LibraryOptions {
  store: Store;
  /** Opens an unfinished draft again. */
  onContinue?(draft: Draft): void;
  onOpen(seal: string): void;
  onTearOff(seal: string): void;
  onTamper?(seal: string): void;
  /** Opens the Check a copy page with this saved record as the first copy. */
  onCompare?(seal: string): void;
  /** Starts the dated return of a saved rental pickup. */
  onStartReturn?(seal: string): void;
  /** Opens the Check a copy page to choose a pickup copy and a return copy. */
  onComparePair?(): void;
  onBack(): void;
}

function button(control: string, text: string, onClick: (self: HTMLButtonElement) => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.setAttribute('data-control', control);
  b.addEventListener('click', () => onClick(b));
  return b;
}

/** The name says which record the button is for, and keeps the visible text first. */
function compareButton(key: string, words: string, onClick: () => void): HTMLButtonElement {
  const b = button(`compare-${key}`, 'Compare with a copy', onClick);
  b.setAttribute('aria-label', `Compare with a copy, ${words}`);
  return b;
}

/** Starts the return of a saved pickup. The name says which pickup. */
function returnButton(key: string, words: string, onClick: () => void): HTMLButtonElement {
  const b = button(`start-return-${key}`, 'Start return', onClick);
  b.setAttribute('aria-label', `Start return, ${words}`);
  return b;
}

/**
 * The list of sealed records. The only actions are view, tear off again, compare with a received copy
 * and delete with a confirmation box. Nothing here changes a sealed record.
 */
export function createLibraryScreen(options: LibraryOptions): {
  element: HTMLElement;
  ready: Promise<void>;
  refresh(): Promise<void>;
} {
  const { store } = options;
  const element = document.createElement('main');
  element.className = 'screen library';
  const pageTitle = document.createElement('h1');
  pageTitle.className = 'sr-only';
  pageTitle.textContent = 'Sealed records on this device';
  element.append(pageTitle);
  element.setAttribute('data-screen', 'library');

  const list = document.createElement('div');
  list.className = 'library-list';
  const dialogHolder = document.createElement('div');
  const searchWrap = document.createElement('div');
  searchWrap.className = 'library-search';
  searchWrap.hidden = true;
  const searchLabel = document.createElement('label');
  searchLabel.htmlFor = 'library-search';
  searchLabel.textContent = 'Find by item or name';
  const search = document.createElement('input');
  search.type = 'search';
  search.id = 'library-search';
  search.setAttribute('data-control', 'library-search');
  search.autocomplete = 'off';
  search.maxLength = 200;
  searchWrap.append(searchLabel, search);
  element.append(
    button('back', 'Back', options.onBack),
    ...(options.onComparePair ? [button('compare-pair', 'Compare pickup and return', () => options.onComparePair?.())] : []),
    searchWrap, list,
    dialogHolder,
  );
  let shownEntries: SealedEntry[] = [];
  let shownDrafts: Draft[] = [];

  function askDelete(question: string, remove: () => Promise<void>, opener: HTMLButtonElement): void {
    const box = document.createElement('div');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.className = 'confirm';
    box.setAttribute('data-box', 'card');
    const text = document.createElement('p');
    text.textContent = question;
    text.id = 'confirm-text';
    box.setAttribute('aria-labelledby', 'confirm-text');
    // Focus stays inside the open box. Escape closes it from anywhere and focus goes back to the button that opened it.
    const onDocumentKey = (event: KeyboardEvent) => {
      if (!box.isConnected) {
        document.removeEventListener('keydown', onDocumentKey, true);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        close(true);
      }
    };
    const close = (restoreFocus: boolean) => {
      document.removeEventListener('keydown', onDocumentKey, true);
      box.remove();
      if (restoreFocus) opener.focus();
    };
    const cancel = button('cancel-delete', 'Keep it', () => close(true));
    const confirm = button('confirm-delete', 'Delete', () => {
      close(false);
      void remove().then(refresh);
    });
    document.addEventListener('keydown', onDocumentKey, true);
    box.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab') return;
      const first = cancel;
      const last = confirm;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (!box.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      }
    });
    box.append(text, cancel, confirm);
    dialogHolder.replaceChildren(box);
    cancel.focus();
  }

  async function refresh(): Promise<void> {
    shownEntries = await store.listSealed();
    shownDrafts = (await store.listDrafts()).sort((a, b) => b.updatedAt - a.updatedAt);
    render();
  }

  /** Draws the list from what was read last, with only the sealed records that match the search box. */
  function render(): void {
    const drafts = shownDrafts;
    const entries = shownEntries.filter((entry) => entryMatches(entry, search.value));
    searchWrap.hidden = shownEntries.length === 0;
    list.replaceChildren();
    for (const draft of drafts) {
      const key = draft.id.replace(/[^a-z0-9]/gi, '').slice(-8);
      const row = document.createElement('article');
      row.className = 'record';
      row.setAttribute('data-box', 'card');
      row.setAttribute('data-role', 'draft');
      const info = document.createElement('p');
      info.textContent = `Not sealed: ${draft.record.form.title}, ${new Date(draft.updatedAt).toISOString().slice(0, 10)}`;
      row.append(
        info,
        button(`draft-continue-${key}`, 'Continue', () => options.onContinue?.(draft)),
        button(`draft-delete-${key}`, 'Delete', (self) =>
          askDelete('Delete this unfinished form from this device?', () => store.deleteDraft(draft.id), self),
        ),
      );
      list.append(row);
    }
    if (entries.length === 0) {
      const empty = document.createElement('p');
      if (shownEntries.length === 0) {
        empty.setAttribute('data-role', 'empty');
        empty.textContent = 'No sealed records yet.';
      } else {
        empty.setAttribute('data-role', 'no-match');
        empty.textContent = 'No record matches';
      }
      list.append(empty);
      return;
    }
    for (const entry of entries) {
      const key = entry.seal.slice(0, 8);
      const words = sealWords(entry.seal);
      const row = document.createElement('article');
      row.className = 'record';
      row.setAttribute('data-box', 'card');
      row.setAttribute('data-role', 'record');
      const info = document.createElement('p');
      info.textContent = `${entry.title}, ${entry.sealedAt.slice(0, 10)}, ${words}`;
      const item = document.createElement('p');
      item.className = 'record-detail';
      item.setAttribute('data-role', 'record-item');
      item.textContent = `Item: ${entry.item === '' ? 'none' : entry.item}`;
      const names = document.createElement('p');
      names.className = 'record-detail';
      names.setAttribute('data-role', 'record-names');
      names.textContent = `Given by ${entry.giver}, received by ${entry.receiver}`;
      row.append(
        info,
        item,
        names,
        button(`open-${key}`, 'View', () => options.onOpen(entry.seal)),
        ...(options.onStartReturn && entry.title === PICKUP_TITLE
          ? [returnButton(key, words, () => options.onStartReturn?.(entry.seal))]
          : []),
        button(`tear-off-${key}`, 'Tear off', () => options.onTearOff(entry.seal)),
        ...(options.onCompare ? [compareButton(key, words, () => options.onCompare?.(entry.seal))] : []),
        ...(options.onTamper ? [button(`tamper-${key}`, 'Try to change', () => options.onTamper?.(entry.seal))] : []),
        button(`delete-${key}`, 'Delete', (self) =>
          askDelete(`Delete ${words} from this device?`, () => store.deleteSealed(entry.seal), self),
        ),
      );
      list.append(row);
    }
  }

  search.addEventListener('input', render);

  return { element, ready: refresh(), refresh };
}