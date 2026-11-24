import { sealWords } from 'core';
import type { Draft, Store } from '../store.js';

export interface LibraryOptions {
  store: Store;
  /** Opens an unfinished draft again. */
  onContinue?(draft: Draft): void;
  onOpen(seal: string): void;
  onTearOff(seal: string): void;
  onTamper?(seal: string): void;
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

/**
 * The list of sealed records. The only actions are view, tear off again and delete with a
 * confirmation box. Nothing here changes a sealed record.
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
  element.append(button('back', 'Back', options.onBack), list, dialogHolder);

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
    const entries = await store.listSealed();
    const drafts = (await store.listDrafts()).sort((a, b) => b.updatedAt - a.updatedAt);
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
      empty.setAttribute('data-role', 'empty');
      empty.textContent = 'No sealed records yet.';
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
      row.append(
        info,
        button(`open-${key}`, 'View', () => options.onOpen(entry.seal)),
        button(`tear-off-${key}`, 'Tear off', () => options.onTearOff(entry.seal)),
        ...(options.onTamper ? [button(`tamper-${key}`, 'Try to change', () => options.onTamper?.(entry.seal))] : []),
        button(`delete-${key}`, 'Delete', (self) =>
          askDelete(`Delete ${words} from this device?`, () => store.deleteSealed(entry.seal), self),
        ),
      );
      list.append(row);
    }
  }

  return { element, ready: refresh(), refresh };
}