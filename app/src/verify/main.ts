import '../fonts.css';
import '../form/theme.css';
import '../app.css';
import '../look.css';
import { appConfig } from '../../app.config.js';
import { buildBeacon } from '../beacon.js';
import { createNav } from '../nav.js';
import { registerWorker } from '../offline.js';
import { browserHintStorage, createHints } from '../hints.js';
import { openStore } from '../store.js';
import { createVerifyPage } from './page.js';
import { buildRentalExample, RENTAL_EXAMPLE_HASH, RENTAL_EXAMPLE_LABEL } from './example.js';
import { drawSamplePhotos } from '../templates/rental-sample.js';
import { loadSaved, savedSealFromHash } from './saved.js';

registerWorker();
const root = document.getElementById('root');
if (root !== null) {
  document.title = `Check a copy, ${appConfig.title}`;
  const nav = createNav({ page: 'verify', verifyHref: '../verify/', appHref: '../app/' });
  const beacon = buildBeacon();
  const page = createVerifyPage({ onChecked: (templateId) => beacon.send('verify', templateId) });
  const hints = createHints(browserHintStorage());
  for (const line of page.element.querySelectorAll<HTMLElement>('[data-role="instruction"]')) {
    if (!hints.take('verify')) line.hidden = true;
  }
  root.append(nav.element, page.element);

// The Library links to verify/#saved=<seal>. The record is read from the store of this device. Nothing is sent.
const savedSeal = savedSealFromHash(location.hash);
if (savedSeal !== null) {
  history.replaceState(null, '', location.pathname + location.search);
  void openStore({ onNotice: () => undefined })
    .then((store) => loadSaved(page, store, savedSeal))
    .catch(() => page.showSavedMissing());
}

// The app links to verify/#rental-example. Both copies are made and sealed here with the real core, then checked like chosen
// files. Nothing is stored and nothing is read from the draft or the Library.
if (location.hash === RENTAL_EXAMPLE_HASH) {
  history.replaceState(null, '', location.pathname + location.search);
  void drawSamplePhotos()
    .then((photos) => page.loadExample(buildRentalExample(photos), RENTAL_EXAMPLE_LABEL))
    .catch(() => page.showExampleFailed());
}

// The landing page links to verify/#compare. The two example copies are files of the site, kept for offline use.
if (location.hash === '#compare') {
  history.replaceState(null, '', location.pathname + location.search);
  const names = ['rental-return-good.html', 'rental-return-changed.html'];
  void Promise.all(
    names.map(async (name) => {
      const response = await fetch(new URL(`../examples/${name}`, location.href));
      if (!response.ok) throw new Error(name);
      return new File([await response.blob()], name, { type: 'text/html' });
    }),
  )
    .then((files) => page.loadExample(files))
    .catch(() => undefined);
}
}
