import { PICKUP_DATE_FIELD, PICKUP_SEAL_FIELD, readableDate, sealWords, type Field, type HandoverRecord, type Photo, type Signature } from 'core';
import { prefersReducedMotion } from '../motion.js';
import type { Template, TemplateField } from '../templates/types.js';

export type FormMode = 'edit' | 'top' | 'carbon';

export type FormChange =
  | { kind: 'party'; party: 'giver' | 'receiver'; value: string }
  | { kind: 'field'; id: string; value: string | null }
  | { kind: 'photo-request'; id: string };

export interface RenderOptions {
  mode: FormMode;
  /** When given, the lines come from the template, so that empty photo lines are drawn too. */
  template?: Template;
  onChange?: (change: FormChange) => void;
}

/** What one line needs to be drawn. */
interface Line {
  id: string;
  label: string;
  kind: TemplateField['kind'];
  options?: string[];
  unit?: string;
  /** False for a line of a template that may stay empty. Undefined when no template is given. */
  required?: boolean;
  /** Shown as text while filling: the value comes with the record the form started from. */
  locked?: boolean;
}

const MAX_TEXT = 500;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const SVG_NS = 'http://www.w3.org/2000/svg';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== undefined) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

let labelCount = 0;

function lineShell(id: string, label: string, kind: string): HTMLElement {
  const line = el('div', `line line-${kind}`);
  line.setAttribute('data-field', id);
  const name = el('span', 'label', label);
  name.id = `line-label-${(labelCount += 1)}`;
  line.append(name);
  return line;
}

/** Names a control by the visible label of its line, as on paper. */
function nameByLabel(line: HTMLElement, control: HTMLElement): void {
  const label = line.querySelector('.label');
  if (label !== null) control.setAttribute('aria-labelledby', label.id);
}

function photoImage(photo: Photo): HTMLImageElement | null {
  if (!BASE64.test(photo.dataBase64)) return null;
  const img = el('img', 'photo');
  img.setAttribute('src', `data:image/jpeg;base64,${photo.dataBase64}`);
  img.setAttribute('alt', '');
  img.setAttribute('width', String(photo.width));
  img.setAttribute('height', String(photo.height));
  return img;
}

function signatureSvg(signature: Signature): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  // A signature with an aspect keeps the shape of the box it was signed in. One without (a copy made before) fills its box.
  const height = signature.aspect === undefined ? 1000 : Math.round(1000000 / signature.aspect);
  const y = (n: number): number => (signature.aspect === undefined ? n : Math.round((n * height) / 1000));
  svg.setAttribute('viewBox', `0 0 1000 ${height}`);
  svg.setAttribute('preserveAspectRatio', signature.aspect === undefined ? 'none' : 'xMidYMid meet');
  svg.setAttribute('class', 'signature');
  svg.setAttribute('data-signature', signature.party);
  for (const stroke of signature.strokes) {
    const points: string[] = [];
    for (let i = 0; i + 1 < stroke.length; i += 2) points.push(`${stroke[i]},${y(stroke[i + 1] as number)}`);
    const polyline = document.createElementNS(SVG_NS, 'polyline');
    polyline.setAttribute('points', points.join(' '));
    svg.append(polyline);
  }
  return svg;
}

const HEX64 = /^[0-9a-f]{64}$/;

function shownValue(line: Line, value: string | null): string {
  if (value === null || value === '') return '';
  // The pickup a return refers to is named by its four seal words and its date. The full seal stays in the record.
  if (line.id === PICKUP_SEAL_FIELD && HEX64.test(value)) return sealWords(value);
  if (line.id === PICKUP_DATE_FIELD) return readableDate(value) || value;
  return line.kind === 'number' && line.unit ? `${value} ${line.unit}` : value;
}

/**
 * A typed character inks in over 60 ms (a 150 ms cross fade with reduced motion): the ink bleeds a little and settles.
 * Only a text shadow moves, so the colour of the text, and its contrast, are never lowered, and nothing shifts.
 */
const INK_IN_MS = 60;
function inkIn(input: HTMLInputElement): void {
  if (typeof input.animate !== 'function') return;
  input.animate([{ textShadow: '0 0 2px currentColor' }, { textShadow: '0 0 0 transparent' }], {
    duration: prefersReducedMotion() ? 150 : INK_IN_MS,
    easing: 'ease-out',
  });
}
function textInput(controlId: string, value: string, inputMode?: string): HTMLInputElement {
  const input = el('input');
  input.type = 'text';
  input.maxLength = MAX_TEXT;
  input.value = value;
  input.setAttribute('data-control', controlId);
  input.addEventListener('input', () => inkIn(input));
  if (inputMode !== undefined) input.setAttribute('inputmode', inputMode);
  return input;
}

/** The line that holds free notes. It is a text area that grows to its text, so a long note is never cut off. */
const NOTE_FIELD = 'damage';

function fitToText(area: HTMLTextAreaElement): void {
  area.style.height = 'auto';
  area.style.height = `${area.scrollHeight}px`;
}

function noteControl(line: Line, value: string, emit: (c: FormChange) => void): HTMLElement {
  const area = el('textarea');
  area.rows = 1;
  area.maxLength = MAX_TEXT;
  area.value = value;
  area.setAttribute('data-control', `field-${line.id}`);
  const fit = () => fitToText(area);
  area.addEventListener('input', () => {
    inkInArea(area);
    fit();
    emit({ kind: 'field', id: line.id, value: area.value });
  });
  // A paste, a prefilled value, a restored draft and a change of width all show here: the box is measured when it is on the page.
  if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(area);
  fit();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fit);
  return area;
}

function inkInArea(area: HTMLTextAreaElement): void {
  if (typeof area.animate !== 'function') return;
  area.animate([{ textShadow: '0 0 2px currentColor' }, { textShadow: '0 0 0 transparent' }], {
    duration: prefersReducedMotion() ? 150 : INK_IN_MS,
    easing: 'ease-out',
  });
}

function editControl(line: Line, field: Field | undefined, emit: (c: FormChange) => void): HTMLElement {
  const current = field?.value ?? null;
  if (line.kind === 'choice') {
    const select = el('select');
    select.setAttribute('data-control', `field-${line.id}`);
    for (const option of ['', ...(line.options ?? [])]) {
      const item = el('option', undefined, option);
      item.value = option;
      select.append(item);
    }
    select.value = current ?? '';
    select.addEventListener('change', () =>
      emit({ kind: 'field', id: line.id, value: select.value === '' ? null : select.value }),
    );
    return select;
  }
  if (line.id === NOTE_FIELD) return noteControl(line, current ?? '', emit);
  const input = textInput(`field-${line.id}`, current ?? '', line.kind === 'number' ? 'decimal' : undefined);
  input.addEventListener('input', () => emit({ kind: 'field', id: line.id, value: input.value }));
  const wrap = el('span', 'control-wrap');
  wrap.append(input);
  if (line.kind === 'number' && line.unit) wrap.append(el('span', 'unit', line.unit));
  return wrap;
}

function partyLine(
  party: 'giver' | 'receiver',
  label: string,
  value: string,
  options: RenderOptions,
  emit: (c: FormChange) => void,
): HTMLElement {
  const line = lineShell(party, label, 'party');
  if (options.mode === 'edit') {
    const input = textInput(`party-${party}`, value);
    input.addEventListener('input', () => emit({ kind: 'party', party, value: input.value }));
    line.append(input);
    nameByLabel(line, input);
  } else {
    line.append(el('span', 'value', value));
  }
  return line;
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** A date text such as 2026-11-17T09:30:00Z, written as 17 NOV 2026. An empty string when the text is not a date. */
export function stampDate(sealedAt: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(sealedAt ?? '');
  const month = m === null ? undefined : MONTHS[Number(m[2]) - 1];
  return m === null || month === undefined ? '' : `${Number(m[3])} ${month} ${m[1]}`;
}

/** The round stamp mark on a sealed sheet: three empty parts, so that no word is a text node. look.css writes the words. */
export function stampImpression(sealedAt: string | null | undefined): HTMLElement {
  const mark = el('div', 'impression');
  mark.setAttribute('aria-hidden', 'true');
  const top = el('i', 'imp-top');
  const word = el('i', 'imp-word');
  const date = el('i', 'imp-date');
  date.setAttribute('data-date', stampDate(sealedAt));
  mark.append(top, word, date);
  return mark;
}

/** Draws one paper form from a record. Every value is set as text, never as markup. */
export function renderForm(record: HandoverRecord, options: RenderOptions): HTMLElement {
  const { mode, template } = options;
  const emit = (change: FormChange) => options.onChange?.(change);
  const root = el('section', `form form-${mode}${mode === 'carbon' ? ' ink-carbon' : ''}`);
  root.setAttribute('data-mode', mode);
  root.setAttribute('data-box', 'sheet');
  root.setAttribute('data-template', record.form.templateId);

  const head = el('header', 'form-head');
  head.append(el('h2', undefined, record.form.title));
  head.append(el('span', 'form-number', record.seal !== undefined ? record.seal.slice(0, 6) : ''));
  root.append(head);

  root.append(partyLine('giver', 'Giver name', record.parties.giver, options, emit));
  root.append(partyLine('receiver', 'Receiver name', record.parties.receiver, options, emit));

  const lines: Line[] =
    template !== undefined
      ? template.fields.map((f) => ({ id: f.id, label: f.label, kind: f.kind, options: f.options, unit: f.unit, required: f.required, locked: f.locked }))
      : record.fields.map((f) => ({ id: f.id, label: f.label, kind: f.kind, options: f.options, unit: f.unit }));

  for (const line of lines) {
    const field = record.fields.find((f) => f.id === line.id);
    // A locked reference line with no value (a return begun before it existed) is left out, and no value is made up.
    if (line.id === PICKUP_DATE_FIELD && (field?.value ?? '') === '') continue;
    const row = lineShell(line.id, line.label, line.kind);
    // While filling, a line that may stay empty says so on its label, so that nobody has to guess.
    // The word is drawn by CSS after the label (app.css), so the label text stays the label.
    // The two lines the app fills and locks never show it.
    if (mode === 'edit' && line.required === false && line.id !== PICKUP_SEAL_FIELD && line.id !== PICKUP_DATE_FIELD) row.setAttribute('data-optional', 'true');
    if (line.kind === 'photo') {
      const photo = record.photos.find((p) => p.digest === field?.photoDigest);
      const img = photo !== undefined ? photoImage(photo) : null;
      if (img !== null) row.append(img);
      if (mode === 'edit') {
        const add = el('button', 'add-photo', photo !== undefined ? 'Replace photo' : 'Add photo');
        add.type = 'button';
        add.setAttribute('data-control', `add-photo-${line.id}`);
        add.addEventListener('click', () => emit({ kind: 'photo-request', id: line.id }));
        row.append(add);
      }
    } else if (mode === 'edit' && line.locked !== true) {
      row.append(editControl(line, field, emit));
      const control = row.querySelector<HTMLElement>('input, select, textarea');
      if (control !== null) nameByLabel(row, control);
    } else {
      row.append(el('span', 'value', shownValue(line, field?.value ?? null)));
    }
    root.append(row);
  }

  const signatures = el('div', 'signatures');
  for (const party of ['giver', 'receiver'] as const) {
    const signature = record.signatures.find((s) => s.party === party);
    if (mode === 'edit') {
      const slot = el('div', 'signature-slot');
      slot.setAttribute('data-signature-slot', party);
      slot.setAttribute('data-control', `signature-${party}`);
      slot.setAttribute('data-caption', party === 'giver' ? 'Giver signs here' : 'Receiver signs here');
      slot.setAttribute('role', 'group');
      slot.tabIndex = 0;
      slot.setAttribute('aria-label', party === 'giver' ? 'Giver signature' : 'Receiver signature');
      signatures.append(slot);
    } else if (signature !== undefined) {
      signatures.append(signatureSvg(signature));
    }
  }
  root.append(signatures);

  if (record.seal !== undefined) {
    root.append(el('footer', 'seal-words', sealWords(record.seal)));
    // The stamp impression is decoration. Its words are drawn by CSS, so this markup holds no text.
    if (mode !== 'edit') root.append(stampImpression(record.sealedAt));
  }
  return root;
}