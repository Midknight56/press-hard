import { diffRecords, findChangedLines, PICKUP_DATE_FIELD, pickupReference, readableDate, sealWords, type Difference, type HandoverRecord } from 'core';
import { renderForm } from '../form/index.js';
import { analysePair } from '../rental.js';
import { prepareCopy } from '../share.js';
import { checkCopy, lineName, placeDifferences, VERDICT_TEXT, type Checked } from './check.js';
import { RENTAL_EXAMPLE_FAILED } from './example.js';
import { renderPair } from './pair-view.js';

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== undefined) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export const EXAMPLE_LABEL = 'Example: two copies of one rental return';
export const SAVED_MISSING_TEXT = 'This saved copy is not on this device any more. Choose the copy files yourself.';

const show = (value: string | null) => (value === null ? 'nothing' : value);

/** The verify page. It reads every file as text and draws every value as text. */
export interface VerifyPageOptions {
  /** Called after a file load that gave a copy, with the template id of that copy. */
  onChecked?: (templateId: string) => void;
}

export function createVerifyPage(options: VerifyPageOptions = {}): {
  element: HTMLElement;
  loadFiles(files: File[]): Promise<void>;
  /** Checks the example copies. They are not chosen by the visitor: the file picker stays empty and a label says they are examples. */
  loadExample(files: File[], label?: string): Promise<void>;
  /** Says that the ready example could not be made. The normal two file route stays. */
  showExampleFailed(): void;
  /** Takes a saved record of this device as the first copy. The clerk then chooses only the received copy. */
  useSaved(record: HandoverRecord): void;
  /** Says that the saved record is not on this device any more. The normal two file route stays. */
  showSavedMissing(): void;
  ready(): Promise<void>;
} {
  const element = make('main', 'screen verify');
  element.setAttribute('data-screen', 'verify');

  const title = make('h1', undefined, 'Check a copy');
  const instruction = make('p', undefined, 'Choose a copy file');
  instruction.setAttribute('data-role', 'instruction');

  const fileLabel = make('label', 'field-label', 'Copy file');
  const picker = make('span', 'file-picker');
  const button = make('span', 'file-button');
  const buttonText = document.createTextNode('Choose a copy file');
  const fileInput = make('input');
  fileInput.type = 'file';
  fileInput.multiple = true;
  fileInput.accept = '.html,text/html';
  fileInput.setAttribute('data-control', 'verify-file');
  // The browser's own box is not shown. The real input lies over this button and takes the click.
  const fileNames = make('span', 'file-names', 'No file chosen');
  fileNames.setAttribute('data-role', 'file-names');
  button.append(buttonText, fileInput);
  picker.append(button, fileNames);
  fileLabel.append(picker);
  const fileHint = make(
    'p',
    'field-hint',
    'Choose one copy file (.html) first. Choose two copy files to compare them line by line',
  );
  fileHint.id = 'verify-file-hint';
  fileInput.setAttribute('aria-describedby', fileHint.id);

  const typedLabel = make('label', 'field-label', 'Seal words, optional');
  const typedInput = make('input');
  typedInput.type = 'text';
  typedInput.autocomplete = 'off';
  typedInput.spellcheck = false;
  typedInput.setAttribute('data-control', 'verify-typed');
  typedLabel.append(typedInput);
  const typedHint = make('p', 'field-hint', 'Choose a copy file first. The four words on the copy. They show it is the copy you were given.');
  typedHint.id = 'verify-typed-hint';
  typedInput.setAttribute('aria-describedby', typedHint.id);

  const savedCopy = make('p', 'saved-copy');
  savedCopy.setAttribute('data-role', 'saved-copy');
  const savedMissing = make('p', 'saved-missing', SAVED_MISSING_TEXT);
  savedMissing.setAttribute('data-role', 'saved-missing');

  const exampleLabel = make('p', 'example-label', EXAMPLE_LABEL);
  exampleLabel.setAttribute('data-role', 'example-label');

  const result = make('div', 'verify-result');
  result.setAttribute('aria-live', 'polite');
  // The file chooser block. Above the result for one copy, below it when the page shows a rental pair.
  const chooser = make('div', 'verify-chooser');
  const chooserTitle = make('h2', 'verify-chooser-title', 'Check other copies');
  chooserTitle.hidden = true;
  chooser.append(chooserTitle, instruction, fileLabel, fileHint, typedLabel, typedHint);
  element.append(title, chooser, result);
  let isExample = false;
  function placeChooser(afterResult: boolean): void {
    chooserTitle.hidden = !afterResult;
    if (afterResult) result.after(chooser);
    else title.after(chooser);
  }

  let texts: string[] = [];
  /** The copy file text of the saved record, when one was taken as the first copy. */
  let saved: string | null = null;
  let pending: Promise<void> = Promise.resolve();

  /** Draws the result. Returns the template id of the first copy when it was a copy. */
  function render(): string | null {
    result.replaceChildren();
    placeChooser(false);
    if (isExample) fileHint.after(exampleLabel);
    // With a saved copy, nothing is checked until the received copy is chosen.
    if (saved !== null && texts.length < 2) return null;
    if (texts.length === 0) {
      if (typedInput.value.trim() !== '') {
        const need = make('p', 'verify-need', 'Choose the copy file to check these words');
        need.setAttribute('data-role', 'need-file');
        result.append(need);
      }
      return null;
    }
    const checks: Checked[] = texts.slice(0, 2).map((text, i) => checkCopy(text, i === 0 ? typedInput.value : ''));
    const bad = checks.find((c) => !c.ok);
    if (bad !== undefined && !bad.ok) {
      const error = make('p', 'verify-error', bad.line);
      error.setAttribute('data-role', 'error');
      result.append(error);
      return null;
    }
    const [first, second] = checks;
    if (first === undefined || !first.ok) return null;

    // With two files each verdict names its copy, so that two answers never read as one.
    const verdictText = second === undefined ? VERDICT_TEXT[first.verdict] : `First copy: ${VERDICT_TEXT[first.verdict]}`;
    const verdict = make('p', `verdict verdict-${first.verdict}`, verdictText);
    verdict.setAttribute('data-role', 'verdict');
    verdict.setAttribute('data-verdict', first.verdict);
    let differences: Difference[] = [];
    if (second !== undefined && second.ok) {
      // A rental pickup and its return are read as one pair, in whatever order the files came.
      const pair = analysePair({ record: first.record, verdict: first.verdict }, { record: second.record, verdict: second.verdict });
      const other = make('p', pair === null ? 'verdict-second' : `verdict verdict-${second.verdict}`, `Second copy: ${VERDICT_TEXT[second.verdict]}`);
      other.setAttribute('data-role', 'verdict-b');
      other.setAttribute('data-verdict', second.verdict);
      if (pair === null) {
        result.append(verdict, other);
      } else {
        const panel = renderPair(pair, [verdict, other]);
        result.append(panel);
        if (isExample) panel.querySelector('[data-role="pair-status"]')?.after(exampleLabel);
        placeChooser(saved === null);
        if (pair.verified) return first.record.form.templateId;
      }
      differences = diffRecords(first.record, second.record);
    }
    if (second === undefined) result.append(verdict);
    const reference = second === undefined ? pickupReference(first.record) : null;
    if (reference !== null) {
      const when = readableDate(first.record.fields.find((f) => f.id === PICKUP_DATE_FIELD)?.value);
      const link = make('p', 'verify-note', `This return refers to the pickup with seal words ${sealWords(reference)}${when === '' ? '' : `, sealed ${when}`}. Choose that pickup copy too to compare them.`);
      link.setAttribute('data-role', 'pickup-link');
      result.append(link);
    }

    const placed = placeDifferences(differences);
    const form = renderForm(first.record, { mode: 'top' });

    // One changed file: the line marks of the file show which lines no longer match.
    const marked: string[] = [];
    let unmarked: string[] = [];
    if (second === undefined && first.verdict === 'changed') {
      const lines = findChangedLines(texts[0] as string, first.record) ?? [];
      for (const name of lines) {
        const id = /^parties\.(giver|receiver)$/.exec(name)?.[1] ?? /^fields\.(.+)$/.exec(name)?.[1];
        const line = id === undefined ? null : form.querySelector(`[data-field="${id}"]`);
        if (line === null) {
          unmarked.push(lineName(name));
          continue;
        }
        line.classList.add('changed');
        const note = make('p', 'diff', 'This line was changed after sealing');
        note.setAttribute('data-role', 'diff');
        line.append(note);
        marked.push(name);
      }
      unmarked = [...new Set(unmarked)];
      if (lines.length === 0) {
        const none = make('p', 'verify-note', 'This file cannot show the changed line. Choose the other copy too to compare them.');
        none.setAttribute('data-role', 'no-line');
        result.append(none);
      }
    }
    for (const [id, list] of placed.lines) {
      const line = form.querySelector(`[data-field="${id}"]`);
      if (line === null) {
        placed.others.push(...list);
        continue;
      }
      line.classList.add('changed');
      for (const d of list) {
        const what = d.path.endsWith('.label') ? 'Label' : 'Value';
        const note = make('p', 'diff', `${what}: first copy ${show(d.a)}, second copy ${show(d.b)}`);
        note.setAttribute('data-role', 'diff');
        line.append(note);
      }
    }
    result.append(form);

    if (unmarked.length > 0) {
      const box = make('section', 'diff-list');
      box.setAttribute('data-box', 'panel');
      box.setAttribute('data-role', 'changed-parts');
      box.append(make('h2', undefined, marked.length > 0 ? 'Other changed parts' : 'Changed parts'));
      const list = make('ul');
      for (const name of unmarked) list.append(make('li', undefined, name));
      box.append(list);
      result.append(box);
    }

    if (second !== undefined && differences.length === 0) {
      const same = make('p', 'verify-same', 'These two copies are the same');
      same.setAttribute('data-role', 'same');
      result.append(same);
    }
    if (placed.others.length > 0) {
      const box = make('section', 'diff-list');
      box.setAttribute('data-box', 'panel');
      box.setAttribute('data-role', 'differences');
      box.append(make('h2', undefined, 'Other differences'));
      const list = make('ul');
      for (const d of placed.others) {
        list.append(make('li', undefined, `${d.path}: first copy ${show(d.a)}, second copy ${show(d.b)}`));
      }
      box.append(list);
      result.append(box);
    }
    return first.record.form.templateId;
  }

  function load(files: File[], example: boolean, label = EXAMPLE_LABEL): Promise<void> {
    exampleLabel.textContent = label;
    isExample = example;
    if (example) fileHint.after(exampleLabel);
    else exampleLabel.remove();
    if (example) fileInput.value = '';
    fileNames.textContent = files.length === 0 ? 'No file chosen' : example ? 'No file chosen' : files.map((f) => f.name).join(', ');
    const first = !example && saved !== null ? [saved] : [];
    if (files.length > (first.length > 0 ? 1 : 2)) {
      // The page compares at most two copies. With more, it checks none and says so.
      texts = first;
      result.replaceChildren();
      const many = make(
        'p',
        'verify-error',
        first.length > 0 ? 'Choose one copy file. Your saved copy is the first.' : `Choose one or two copy files. You chose ${files.length}.`,
      );
      many.setAttribute('data-role', 'too-many');
      result.append(many);
      pending = Promise.resolve();
      return pending;
    }
    const run = Promise.all(files.map((f) => f.text()))
      .then((loaded) => {
        texts = [...first, ...loaded];
        const templateId = render();
        if (templateId !== null && !example) options.onChecked?.(templateId);
        // After a person chooses two files of a pair, the result heading takes focus and the page scrolls to it.
        const heading = example ? null : result.querySelector<HTMLElement>('[data-role="rental-pair"] > h2');
        if (heading !== null) {
          heading.tabIndex = -1;
          heading.focus();
          heading.scrollIntoView?.({ block: 'start' });
        }
      })
      .catch(() => {
        texts = first;
        result.replaceChildren();
        const error = make('p', 'verify-error', 'This file could not be read');
        error.setAttribute('data-role', 'error');
        result.append(error);
      });
    pending = run;
    return run;
  }

  function useSaved(record: HandoverRecord): void {
    const copy = prepareCopy(record);
    saved = copy.html;
    texts = [copy.html];
    savedMissing.remove();
    isExample = false;
    exampleLabel.remove();
    savedCopy.textContent = `Your saved copy: ${sealWords(record.seal ?? '')}`;
    instruction.after(savedCopy);
    instruction.textContent = 'Choose the received copy';
    buttonText.data = 'Choose the received copy';
    fileInput.multiple = false;
    fileInput.value = '';
    fileNames.textContent = 'No file chosen';
    fileHint.textContent = 'Choose the copy file you received. It is compared with your saved copy line by line';
    // The seal words box checks the first copy. Your saved copy needs no words.
    typedInput.value = '';
    typedLabel.hidden = true;
    typedHint.hidden = true;
    render();
  }

  function showSavedMissing(): void {
    instruction.after(savedMissing);
  }

  const loadFiles = (files: File[]) => load(files, false);
  const loadExample = (files: File[], label?: string) => load(files, true, label);
  function showExampleFailed(): void {
    result.replaceChildren();
    const error = make('p', 'verify-error', RENTAL_EXAMPLE_FAILED);
    error.setAttribute('data-role', 'example-failed');
    result.append(error);
  }

  fileInput.addEventListener('change', () => {
    void loadFiles(Array.from(fileInput.files ?? []));
  });
  typedInput.addEventListener('input', () => {
    render();
  });
  element.addEventListener('dragover', (event) => event.preventDefault());
  element.addEventListener('drop', (event) => {
    event.preventDefault();
    const dropped = Array.from((event as DragEvent).dataTransfer?.files ?? []);
    if (dropped.length > 0) void loadFiles(dropped);
  });

  return { element, loadFiles, loadExample, showExampleFailed, useSaved, showSavedMissing, ready: () => pending };
}
