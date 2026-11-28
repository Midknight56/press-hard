import { PICKUP_DATE_FIELD, PICKUP_SEAL_FIELD, readableDate, sealWords, type HandoverRecord } from 'core';
import type { PairSide, PairView } from '../rental.js';
import { VERDICT_TEXT } from './check.js';

export const PAIR_OK_TEXT = 'Matched pair: both copies match their seals, and the return refers to this pickup.';
export const PAIR_BAD_TEXT = 'Not a matched pair';
export const PAIR_NOTE = 'A matching seal shows that a copy was not changed after it was sealed. It does not show who signed.';
export const DAMAGE_QUESTION = 'Which damage was already there at pickup?';

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== undefined) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function shown(record: HandoverRecord, id: string): string {
  const field = record.fields.find((f) => f.id === id);
  if (field === undefined || field.value === null || field.value === '') return 'Not filled';
  return field.kind === 'number' && field.unit ? `${field.value} ${field.unit}` : field.value;
}

function sideCard(role: 'pickup' | 'return', event: number, side: PairSide): HTMLElement {
  const card = make('article', `pair-side pair-${role}`);
  card.setAttribute('data-role', `pair-${role}`);
  card.setAttribute('data-verdict', side.verdict);
  card.append(make('h3', undefined, `${role === 'pickup' ? 'Pickup' : 'Return'}, event ${event} of 2`));
  const list = make('dl');
  const row = (name: string, value: string, attr: string) => {
    const dt = make('dt', undefined, name);
    const dd = make('dd', undefined, value);
    dd.setAttribute('data-role', attr);
    list.append(dt, dd);
  };
  row('Sealed', readableDate(side.record.sealedAt) || (side.record.sealedAt ?? 'not sealed'), `${role}-sealed`);
  list.lastElementChild?.setAttribute('title', side.record.sealedAt ?? '');
  row('Seal words', side.record.seal === undefined ? 'none' : sealWords(side.record.seal), `${role}-words`);
  row('Integrity', VERDICT_TEXT[side.verdict], `${role}-integrity`);
  card.append(list);
  return card;
}

function figure(role: string, label: string, record: HandoverRecord, id: string): HTMLElement {
  const box = make('figure', 'pair-photo');
  const field = record.fields.find((f) => f.id === id && f.kind === 'photo');
  const photo = field === undefined ? undefined : record.photos.find((p) => p.digest === field.photoDigest);
  const caption = `${role}: ${label}`;
  if (photo === undefined || !BASE64.test(photo.dataBase64)) {
    box.append(make('p', 'pair-no-photo', `${caption}. No photo`));
    return box;
  }
  const img = make('img', 'photo');
  img.setAttribute('src', `data:image/jpeg;base64,${photo.dataBase64}`);
  img.setAttribute('alt', `${caption}, sealed ${record.sealedAt ?? 'not sealed'}`);
  img.setAttribute('width', String(photo.width));
  img.setAttribute('height', String(photo.height));
  box.append(img, make('figcaption', undefined, caption));
  return box;
}

/**
 * The panel for one rental: pickup and return in a fixed order whatever order the files were chosen in, the date
 * and integrity of each, the notes side by side, and the photos side by side. Every value is set as text.
 */
export function renderPair(view: PairView, verdicts: HTMLElement[] = []): HTMLElement {
  const panel = make('section', 'pair');
  panel.setAttribute('data-role', 'rental-pair');
  panel.setAttribute('data-status', view.verified ? 'matched' : 'not-matched');
  panel.setAttribute('data-box', 'panel');
  panel.append(make('h2', undefined, 'Rental pickup and return'));
  const status = make('p', `pair-status ${view.verified ? 'pair-ok' : 'pair-bad'}`, view.verified ? PAIR_OK_TEXT : PAIR_BAD_TEXT);
  status.setAttribute('data-role', 'pair-status');
  panel.append(status);
  if (view.reasons.length > 0) {
    const reasons = make('ul', 'pair-reasons');
    reasons.setAttribute('data-role', 'pair-reasons');
    for (const reason of view.reasons) reasons.append(make('li', undefined, reason));
    panel.append(reasons);
  }
  const { pickup, ret } = view;
  // The seals, dates and integrity of both events come last in the panel, both copies in one style.
  const seals = make('section', 'pair-seals');
  seals.setAttribute('data-role', 'pair-seals');
  seals.append(make('h3', undefined, 'Seals and dates'), ...verdicts, make('p', 'pair-note', PAIR_NOTE));
  if (pickup === null || ret === null) {
    panel.append(seals);
    return panel;
  }
  const sides = make('div', 'pair-sides');
  sides.append(sideCard('pickup', 1, pickup), sideCard('return', 2, ret));
  seals.append(sides);
  if (view.sameDay) {
    const same = make('p', 'pair-note', 'Both copies are dated the same day. The full seal times above and the pickup seal in the return give the order.');
    same.setAttribute('data-role', 'pair-same-day');
    seals.append(same);
  }

  const photoIds: string[] = [];
  for (const side of [pickup, ret]) {
    for (const f of side.record.fields) if (f.kind === 'photo' && !photoIds.includes(f.id)) photoIds.push(f.id);
  }
  if (photoIds.length > 0) {
    const photos = make('section', 'pair-photos');
    photos.setAttribute('data-role', 'pair-photos');
    photos.append(make('h3', undefined, 'Photos, pickup on the left, return on the right'));
    for (const id of photoIds) {
      const label = (pickup.record.fields.find((f) => f.id === id) ?? ret.record.fields.find((f) => f.id === id))?.label ?? id;
      const row = make('div', 'pair-photo-row');
      row.append(figure('Pickup', label, pickup.record, id), figure('Return', label, ret.record, id));
      photos.append(row);
    }
    panel.append(photos);
  }

  const answer = make('section', 'pair-answer');
  answer.setAttribute('data-role', 'damage-answer');
  answer.append(make('h3', undefined, DAMAGE_QUESTION));
  answer.append(make('p', undefined, `Written at pickup: ${shown(pickup.record, 'damage')}`));
  answer.append(make('p', undefined, `Written at return: ${shown(ret.record, 'damage')}`));
  panel.append(answer);

  const ids: string[] = [];
  for (const side of [pickup, ret]) {
    for (const f of side.record.fields) if (f.kind !== 'photo' && f.id !== PICKUP_SEAL_FIELD && f.id !== PICKUP_DATE_FIELD && !ids.includes(f.id)) ids.push(f.id);
  }
  const table = make('table', 'pair-table');
  table.setAttribute('data-role', 'pair-notes');
  table.append(make('caption', undefined, 'Pickup and return, line by line'));
  const head = make('tr');
  for (const name of ['Line', 'At pickup', 'At return']) {
    const th = make('th', undefined, name);
    th.scope = 'col';
    head.append(th);
  }
  const thead = make('thead');
  thead.append(head);
  table.append(thead);
  const body = make('tbody');
  for (const id of ids) {
    const label = (pickup.record.fields.find((f) => f.id === id) ?? ret.record.fields.find((f) => f.id === id))?.label ?? id;
    const before = shown(pickup.record, id);
    const after = shown(ret.record, id);
    const tr = make('tr');
    tr.setAttribute('data-line', id);
    if (before !== after) tr.classList.add('changed');
    const th = make('th', undefined, before === after ? label : `${label} (changed)`);
    th.scope = 'row';
    tr.append(th, make('td', undefined, before), make('td', undefined, after));
    body.append(tr);
  }
  table.append(body);
  panel.append(table, seals);


  return panel;
}