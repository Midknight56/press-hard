import { appConfig } from '../../app.config.js';
import { renderForm } from '../form/index.js';
import { templates } from '../templates/index.js';
import { sampleRecord } from '../templates/sample.js';

export interface PickOptions {
  onPick(templateId: string): void;
  onSample(): void;
  /** The prefilled rental pickup, then its return. */
  onRentalSample?(): void;
  /** Opens the Check a copy page, where two copy files are chosen. */
  onCompare?(): void;
  /** Opens the Check a copy page with the made-up pickup and return already checked. */
  onCompareExample?(): void;
}

function button(control: string, text: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.setAttribute('data-control', control);
  b.addEventListener('click', onClick);
  return b;
}

/**
 * The first screen. The picture of a form stays first in the markup, but it is hidden from readers
 * of the screen and app.css draws it below the five forms and the sample, so the choices are in view first.
 */
export function createPickScreen(options: PickOptions): { element: HTMLElement } {
  const element = document.createElement('main');
  element.className = 'screen pick';
  element.setAttribute('data-screen', 'pick');

  const preview = document.createElement('div');
  preview.className = 'pick-preview';
  preview.setAttribute('aria-hidden', 'true');
  preview.setAttribute('data-first-view', 'after');
  preview.setAttribute('data-role', 'pick-preview');
  const previewLabel = document.createElement('p');
  previewLabel.className = 'preview-label';
  previewLabel.setAttribute('data-role', 'preview-label');
  previewLabel.textContent = 'Example preview';
  preview.append(previewLabel, renderForm(sampleRecord, { mode: 'top' }));

  const title = document.createElement('h1');
  title.className = 'sr-only';
  title.textContent = appConfig.title;

  const instruction = document.createElement('p');
  instruction.setAttribute('data-role', 'instruction');
  instruction.textContent = 'Pick a form to start';

  const list = document.createElement('div');
  list.className = 'pick-list';
  for (const template of templates) {
    const b = button(`pick-${template.id}`, template.title, () => options.onPick(template.id));
    b.setAttribute('data-first-view', 'whole');
    list.append(b);
  }
  const sample = button('pick-prefilled', 'Try it prefilled: rental return', options.onSample);
  sample.className = 'prefilled';
  sample.setAttribute('data-first-view', 'whole');

  // Two events of one rental, each sealed and signed on its own. Below the five forms and the sample.
  const rental = document.createElement('section');
  rental.className = 'rental-start';
  rental.setAttribute('data-role', 'rental-start');
  rental.setAttribute('aria-labelledby', 'rental-start-title');
  const rentalTitle = document.createElement('h2');
  rentalTitle.id = 'rental-start-title';
  rentalTitle.textContent = 'Rental pickup and return';
  const rentalList = document.createElement('div');
  rentalList.className = 'pick-list';
  rentalList.append(
    button('rental-start', 'Start a rental pickup', () => options.onPick('rental-pickup')),
    button('rental-sample', 'Try pickup and return', () => options.onRentalSample?.()),
    button('compare-pair', 'Compare pickup and return', () => options.onCompare?.()),
    button('compare-example', 'Show a ready example: pickup and return', () => options.onCompareExample?.()),
  );
  rental.append(rentalTitle, rentalList);

  element.append(preview, title, instruction, list, sample, rental);
  return { element };
}