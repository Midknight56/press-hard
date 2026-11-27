import { verifyRecord, type HandoverRecord } from 'core';
import './fonts.css';
import './form/theme.css';
import './app.css';
import './print.css';
import './look.css';
import { appConfig } from '../app.config.js';
import { createAudio } from './audio.js';
import { buildBeacon } from './beacon.js';
import { browserHintStorage, createHints } from './hints.js';
import { prefersReducedMotion } from './motion.js';
import { createNav } from './nav.js';
import { registerWorker } from './offline.js';
import { createCopyScreen } from './screens/copy.js';
import { createFillScreen } from './screens/fill.js';
import { createHelpScreen } from './screens/help.js';
import { createLibraryScreen } from './screens/library.js';
import { attachPress } from './screens/press.js';
import { createPickScreen } from './screens/pick.js';
import { createTamperScreen } from './screens/tamper.js';
import { copyFileName, prepareCopy, tearOff } from './share.js';
import { runTearOff } from './tear-status.js';
import { openStore, type Store } from './store.js';
import { getTemplate, templates, type Template } from './templates/index.js';
import { sampleRecord } from './templates/sample.js';
import { VERDICT_TEXT } from './verify/check.js';

/** The nav button that stands for each screen. The copy and the tamper screens belong to no button. */
const CURRENT_PAGE: Record<string, string> = { pick: 'nav-home', fill: 'nav-home', library: 'nav-library', help: 'nav-help' };

/** The part of the address after the hash that opens the prefilled rental return. The landing page links to it. */
const PREFILLED_HASH = '#prefilled';

async function start(): Promise<void> {
  const root = document.getElementById('root');
  if (root === null) return;
  document.title = appConfig.title;

  const beacon = buildBeacon();
  beacon.send('open');
  const audio = createAudio();
  audio.unlockOnFirstTap(document);
  const hints = createHints(browserHintStorage());

  let notice: (message: string) => void = () => undefined;
  let pendingNotice: string | null = null;
  const store: Store = await openStore({
    onNotice: (message) => {
      if (pendingNotice === null) pendingNotice = message;
      notice(message);
    },
  });

  let current: { destroy(): void } | null = null;
  const stage = document.createElement('div');
  stage.className = 'stage';

  const nav = createNav({
    page: 'app',
    verifyHref: '../verify/',
    appHref: '../app/',
    audio,
    onHome: () => showPick(),
    onLibrary: () => showLibrary(),
    onHelp: () => showHelp(),
  });
  notice = nav.notice;
  if (pendingNotice !== null) nav.notice(pendingNotice);
  root.append(nav.element, stage);

  // Every change of screen adds one entry to the browser history, so that Back and Forward move between app screens.
  // `again` draws the same screen again when its entry comes back. An entry from before a reload is not known: it shows Forms.
  const entries = new Map<number, () => void>();
  let entryCount = 0;
  let popping = false;
  let currentKey: string | null = null;
  const STATIC_SCREENS = ['pick', 'library', 'help'];

  function mount(element: HTMLElement, destroy: (() => void) | undefined, again: () => void, quiet = false): void {
    current?.destroy();
    current = { destroy: destroy ?? (() => undefined) };
    stage.replaceChildren(element);
    const key = element.getAttribute('data-screen') ?? 'screen';
    if (!quiet && !popping) {
      if (currentKey === null) {
        entries.set(entryCount, again);
        history.replaceState({ n: entryCount }, '');
      } else if (!(currentKey === key && STATIC_SCREENS.includes(key))) {
        entryCount += 1;
        entries.set(entryCount, again);
        history.pushState({ n: entryCount }, '');
      }
    }
    currentKey = key;
    nav.setCurrent(CURRENT_PAGE[key] ?? null);
    for (const line of element.querySelectorAll<HTMLElement>('[data-role="instruction"]')) {
      if (!hints.take(key)) line.hidden = true;
    }
    window.scrollTo(0, 0);
  }

  function showPick(): void {
    const screen = createPickScreen({
      onPick: (id) => {
        const template = getTemplate(id);
        if (template === undefined) return;
        // A form with an unsealed draft opens with the draft filled back in.
        void store.listDrafts().then((drafts) => {
          const draft = drafts.filter((d) => d.templateId === id).sort((a, b) => b.updatedAt - a.updatedAt)[0];
          if (draft === undefined) showFill(template);
          else showFill(template, draft.record, false, draft.id);
        });
      },
      onSample: () => showSample(),
    });
    mount(screen.element, undefined, showPick);
  }

  /** The prefilled rental return, the same form as the button on the first screen. */
  function showSample(): void {
    showFill(templates[0] as Template, structuredClone(sampleRecord), true);
  }

  /** Draws a form again when Back or Forward comes to it: the draft it had is filled back in. */
  function reopenFill(template: Template, draftId: string): void {
    const quiet = popping;
    void store.listDrafts().then((drafts) => {
      const draft = drafts.find((d) => d.id === draftId);
      showFill(template, draft?.record, false, draftId, quiet);
    });
  }

  function showFill(template: Template, initialRecord?: HandoverRecord, isSample = false, resumeId?: string, quiet = false): void {
    beacon.send('form_start', template.id);
    const draftId = resumeId ?? `draft-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    const fill = createFillScreen({
      template,
      store,
      draftId,
      initialRecord,
    });
    const say = (line: string) => {
      const note = fill.element.querySelector('[data-role="note"]');
      if (note !== null) note.textContent = line;
    };
    const press = attachPress({
      source: { stampButton: fill.stampButton, getRecord: fill.getRecord, isLocked: fill.isLocked },
      store,
      now: () => new Date(),
      reducedMotion: prefersReducedMotion(),
      audio,
      draftId,
      onSealing: () => fill.discardDraft(),
      onSealed: (record) => {
        beacon.send('sealed', record.form.templateId);
        showCopy(record);
      },
      onProblem: say,
    });
    if (isSample) {
      const badge = document.createElement('p');
      badge.className = 'prefilled-badge';
      badge.setAttribute('data-role', 'prefilled-badge');
      badge.textContent = 'Prefilled';
      fill.element.prepend(badge);
    }
    mount(
      fill.element,
      () => {
        press.destroy();
        fill.destroy();
      },
      isSample ? showSample : () => reopenFill(template, draftId),
      quiet,
    );
  }

  function showCopy(record: HandoverRecord): void {
    const screen = createCopyScreen({
      record,
      reducedMotion: prefersReducedMotion(),
      onTearOff: () => void doTearOff(record, screen.status),
      onTamper: () => showTamper(record, () => showCopy(record)),
      onPrint: () => window.print(),
      onLibrary: () => showLibrary(),
      onNew: () => showPick(),
    });
    const info = document.createElement('div');
    info.className = 'copy-info';
    const size = document.createElement('p');
    size.setAttribute('data-role', 'size');
    size.textContent = `File size: ${prepareCopy(record).sizeLine}`;
    const stored = document.createElement('p');
    stored.setAttribute('data-role', 'stored-verdict');
    const storedVerdict = verifyRecord(record);
    stored.setAttribute('data-verdict', storedVerdict);
    stored.textContent = `Stored copy: ${VERDICT_TEXT[storedVerdict]}`;
    info.append(stored, size);
    screen.element.append(info);
    mount(screen.element, undefined, () => showCopy(record));
  }

  /** Tears off the copy and writes the result into status. Each try builds the same file from the same record. */
  function doTearOff(record: HandoverRecord, status: HTMLElement): Promise<void> {
    return runTearOff(status, () => tearOff(record), {
      fileName: copyFileName(record),
      persistent: () => store.persistent,
      onDone: (result) => {
        if (result !== 'cancelled') beacon.send('tear_off', record.form.templateId);
      },
    });
  }

  function showLibrary(): void {
    const screen = createLibraryScreen({
      store,
      onBack: () => showPick(),
      onContinue: (draft) => {
        const template = getTemplate(draft.templateId);
        if (template !== undefined) showFill(template, draft.record, false, draft.id);
      },
      onTamper: (seal) => {
        void store.getSealed(seal).then((record) => {
          if (record !== null) showTamper(record, showLibrary);
        });
      },
      // The Check a copy page reads the record from this device's own store. The seal in the address is not sent anywhere.
      onCompare: (seal) => location.assign(new URL(`../verify/#saved=${seal}`, location.href)),
      onOpen: (seal) => {
        void store.getSealed(seal).then((record) => {
          if (record !== null) showCopy(record);
        });
      },
      onTearOff: (seal) => {
        void store.getSealed(seal).then((record) => {
          if (record === null) return;
          // The result sits in the row of the record, next to its Tear off button.
          const row = screen.element.querySelector(`[data-control="tear-off-${seal.slice(0, 8)}"]`)?.parentElement ?? screen.element;
          let status = row.querySelector<HTMLElement>('[data-role="tear-status"]');
          if (status === null) {
            status = document.createElement('div');
            status.className = 'tear-status';
            status.setAttribute('data-role', 'tear-status');
            status.setAttribute('role', 'status');
            status.setAttribute('aria-live', 'polite');
            row.append(status);
          }
          return doTearOff(record, status);
        });
      },
    });
    mount(screen.element, undefined, showLibrary);
  }

  /** `back` shows the screen that opened the editor. */
  function showTamper(record: HandoverRecord, back: () => void): void {
    mount(createTamperScreen({ record, onBack: back }).element, undefined, () => showTamper(record, back));
  }

  function showHelp(): void {
    mount(createHelpScreen().element, undefined, showHelp);
  }

  window.addEventListener('popstate', (event) => {
    const n = (event.state as { n?: number } | null)?.n;
    const render = n === undefined ? undefined : entries.get(n);
    popping = true;
    try {
      (render ?? showPick)();
    } finally {
      popping = false;
    }
  });

  // The landing page links to app/#prefilled. The address is cleaned, so that a reload shows the first screen.
  if (location.hash === PREFILLED_HASH) {
    history.replaceState(null, '', location.pathname + location.search);
    showSample();
  } else {
    showPick();
  }
}

registerWorker();
void start();
