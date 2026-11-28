import { pickupReference, verifyRecord, type HandoverRecord } from 'core';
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
import { isPickup, linkedReturnTemplate, linkedTemplateFor, startReturn } from './rental.js';
import { browserDownload, copyFileName, prepareCopy, tearOff } from './share.js';
import { runTearOff } from './tear-status.js';
import { openStore, type Store } from './store.js';
import { getTemplate, templates, type Template } from './templates/index.js';
import { drawSamplePhotos, sampleReturn, samplePickup } from './templates/rental-sample.js';
import { sampleRecord } from './templates/sample.js';
import { FIRST_ACTION, FIRST_CONTEXT, FIRST_PROBLEM, FIRST_ROUTE } from './first-screen.js';
import { VERDICT_TEXT } from './verify/check.js';
import { RENTAL_EXAMPLE_HASH } from './verify/example.js';

/** The nav button that stands for each screen. The copy and the tamper screens belong to no button. */
const CURRENT_PAGE: Record<string, string> = { pick: 'nav-home', fill: 'nav-home', library: 'nav-library', help: 'nav-help' };

/** The part of the address after the hash that opens the prefilled rental return. The landing page links to it. */
const PREFILLED_HASH = '#prefilled';
/** The landing page links to app/#rental (the prefilled pickup of the rental sample) and app/#pickup (an empty pickup). */
const RENTAL_HASH = '#rental';
const PICKUP_HASH = '#pickup';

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

  /** Opens a form. A form with an unsealed draft opens with the draft filled back in. A return that refers to a pickup is not one of them. */
  function pickForm(id: string): void {
    const template = getTemplate(id);
    if (template === undefined) return;
    void store.listDrafts().then((drafts) => {
      const draft = drafts
        .filter((d) => d.templateId === id && pickupReference(d.record) === null)
        .sort((a, b) => b.updatedAt - a.updatedAt)[0];
      if (draft === undefined) showFill(template);
      else showFill(template, draft.record, false, draft.id);
    });
  }

  function showPick(): void {
    const screen = createPickScreen({
      onPick: pickForm,
      onSample: () => showSample(),
      onRentalSample: () => void showRentalSample(),
      onCompare: () => location.assign(new URL('../verify/', location.href)),
      onCompareExample: () => location.assign(new URL(`../verify/${RENTAL_EXAMPLE_HASH}`, location.href)),
    });
    mount(screen.element, undefined, showPick);
  }

  /** Seals of the sample pickups of this visit. Their return starts prefilled, with sample signatures that the screen names. */
  const sampleSeals = new Set<string>();

  /** The problem sentence and the one main action, above the editable sample pickup. Same words and route as the landing page. */
  function firstScreenPanel(): HTMLElement {
    const panel = document.createElement('section');
    panel.className = 'first-screen';
    panel.setAttribute('data-role', 'first-screen');
    const problem = document.createElement('p');
    problem.className = 'first-problem';
    problem.textContent = FIRST_PROBLEM;
    const context = document.createElement('p');
    context.className = 'first-context';
    context.textContent = FIRST_CONTEXT;
    const link = document.createElement('a');
    link.className = 'nav-link primary';
    link.setAttribute('data-control', 'open-compare-example');
    link.href = new URL(FIRST_ROUTE, location.href).href;
    link.textContent = FIRST_ACTION;
    panel.append(problem, context, link);
    return panel;
  }

  /** The prefilled rental pickup: the first of the two events of the rental sample. */
  async function showRentalSample(): Promise<void> {
    try {
      const photos = await drawSamplePhotos();
      showFill(getTemplate('rental-pickup') as Template, samplePickup(photos), true, undefined, false, {
        badge: 'Prefilled sample. Sample signatures',
        lead: firstScreenPanel(),
        again: () => void showRentalSample(),
        onSealed: (record) => {
          if (record.seal !== undefined) sampleSeals.add(record.seal);
        },
      });
    } catch {
      nav.notice('The sample pictures could not be drawn. Start a rental pickup instead.');
      showPick();
    }
  }

  /** The return of a sealed pickup: a new dated event with its own answers, photos and signatures. */
  async function showReturn(pickup: HandoverRecord): Promise<void> {
    const isSampleReturn = pickup.seal !== undefined && sampleSeals.has(pickup.seal);
    let initial = startReturn(pickup);
    if (isSampleReturn) {
      try {
        initial = sampleReturn(pickup, await drawSamplePhotos());
      } catch {
        initial = startReturn(pickup);
      }
    }
    const prefilled = initial.photos.length > 0;
    showFill(linkedReturnTemplate, initial, prefilled, undefined, false, {
      badge: 'Prefilled sample. Sample signatures',
      again: () => void showReturn(pickup),
    });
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

  function showFill(
    template: Template,
    initialRecord?: HandoverRecord,
    isSample = false,
    resumeId?: string,
    quiet = false,
    extra: { badge?: string; lead?: HTMLElement; again?: () => void; onSealed?: (record: HandoverRecord) => void } = {},
  ): void {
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
        extra.onSealed?.(record);
        showCopy(record);
      },
      onProblem: say,
    });
    if (isSample) {
      const badge = document.createElement('p');
      badge.className = 'prefilled-badge';
      badge.setAttribute('data-role', 'prefilled-badge');
      badge.textContent = extra.badge ?? 'Prefilled';
      fill.element.prepend(badge);
    }
    if (extra.lead !== undefined) fill.element.prepend(extra.lead);
    mount(
      fill.element,
      () => {
        press.destroy();
        fill.destroy();
      },
      extra.again ?? (isSample ? showSample : () => reopenFill(template, draftId)),
      quiet,
    );
  }

  /** A return shows the button for both copies when its pickup is on this device too. */
  function showCopy(record: HandoverRecord): void {
    const reference = pickupReference(record);
    if (reference === null) {
      drawCopy(record, null);
      return;
    }
    void store
      .getSealed(reference)
      .catch((): null => null)
      .then((pickup) => drawCopy(record, pickup));
  }

  /** Saves the pickup copy and the return copy, each its own file. */
  function doTearOffPair(pickup: HandoverRecord, ret: HandoverRecord, status: HTMLElement): void {
    status.replaceChildren();
    try {
      const copies = [prepareCopy(pickup), prepareCopy(ret)];
      for (const copy of copies) browserDownload(copy.file);
      status.textContent = `Saved ${copies[0]?.file.name} and ${copies[1]?.file.name}. Each person keeps both.${store.persistent ? '' : ' Keep these files. They are not kept on this phone.'}`;
      beacon.send('tear_off', ret.form.templateId);
    } catch {
      status.textContent = 'The copies could not be saved.';
    }
  }

  function drawCopy(record: HandoverRecord, pickup: HandoverRecord | null): void {
    const screen = createCopyScreen({
      record,
      reducedMotion: prefersReducedMotion(),
      onTearOff: () => void doTearOff(record, screen.status),
      onTamper: () => showTamper(record, () => showCopy(record)),
      onPrint: () => window.print(),
      onLibrary: () => showLibrary(),
      onNew: () => showPick(),
      ...(isPickup(record) ? { onStartReturn: () => void showReturn(record) } : {}),
      ...(pickup !== null ? { onTearOffPair: () => doTearOffPair(pickup, record, screen.status) } : {}),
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
        const template = linkedTemplateFor(draft.record) ?? getTemplate(draft.templateId);
        if (template !== undefined) showFill(template, draft.record, false, draft.id);
      },
      onTamper: (seal) => {
        void store.getSealed(seal).then((record) => {
          if (record !== null) showTamper(record, showLibrary);
        });
      },
      // The Check a copy page reads the record from this device's own store. The seal in the address is not sent anywhere.
      onComparePair: () => location.assign(new URL('../verify/', location.href)),
      onCompare: (seal) => location.assign(new URL(`../verify/#saved=${seal}`, location.href)),
      onStartReturn: (seal) => {
        void store.getSealed(seal).then((record) => {
          if (record !== null) void showReturn(record);
        });
      },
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
  } else if (location.hash === RENTAL_HASH) {
    history.replaceState(null, '', location.pathname + location.search);
    void showRentalSample();
  } else if (location.hash === PICKUP_HASH) {
    history.replaceState(null, '', location.pathname + location.search);
    pickForm('rental-pickup');
  } else {
    showPick();
  }
}

registerWorker();
void start();
