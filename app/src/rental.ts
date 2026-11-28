import {
  PICKUP_DATE_FIELD,
  PICKUP_SEAL_FIELD,
  pickupReference,
  readableDate,
  RENTAL_PICKUP_TEMPLATE,
  sealWords,
  type HandoverRecord,
  type VerifyResult,
} from 'core';
import { rentalReturn } from './templates/rental-return.js';
import type { Template } from './templates/types.js';
import { VERDICT_TEXT } from './verify/check.js';

/** The title of a rental pickup record. The Library offers Start return on a record with this title. */
export const PICKUP_TITLE = 'Rental pickup';

/** The rental return that refers to a pickup: the pickup seal is a locked line, and damage notes and the front photo are needed. */
export const linkedReturnTemplate: Template = {
  ...rentalReturn,
  fields: [
    ...rentalReturn.fields.map((f) => (f.id === 'damage' || f.id === 'photo-front' ? { ...f, required: true } : f)),
    { id: PICKUP_SEAL_FIELD, label: 'Pickup seal', kind: 'text', required: true, locked: true },
    // The sealed-at text of the pickup. Optional: a return begun before this line existed has none, and no date is made up.
    { id: PICKUP_DATE_FIELD, label: 'Pickup date', kind: 'text', required: false, locked: true },
  ],
};

export const isPickup = (record: HandoverRecord): boolean => record.form.templateId === RENTAL_PICKUP_TEMPLATE;

/** The form that fills a record again: the linked return form for a return that refers to a pickup, else null. */
export function linkedTemplateFor(record: HandoverRecord): Template | null {
  return pickupReference(record) === null ? null : linkedReturnTemplate;
}

/** pickup, eturn (linked) or copy for every other record, which keeps its old name. */
export function copyKind(record: HandoverRecord): 'pickup' | 'return' | 'copy' {
  if (isPickup(record)) return 'pickup';
  return pickupReference(record) === null ? 'copy' : 'return';
}

/**
 * The start of the return of a sealed pickup: the same people and item, and the seal of the pickup as a locked line.
 * Condition, photos and signatures start empty. They are new events and need new answers and new signatures.
 */
export function startReturn(pickup: HandoverRecord): HandoverRecord {
  if (!isPickup(pickup) || pickup.seal === undefined) throw new TypeError('startReturn: needs a sealed rental pickup');
  const item = pickup.fields.find((f) => f.id === 'item');
  return {
    format: 1,
    form: { templateId: linkedReturnTemplate.id, title: linkedReturnTemplate.title },
    sealedAt: null,
    parties: { ...pickup.parties },
    fields: [
      { id: 'item', label: 'Item', kind: 'text', value: item?.value ?? null },
      { id: PICKUP_SEAL_FIELD, label: 'Pickup seal', kind: 'text', value: pickup.seal },
      ...(pickup.sealedAt === null ? [] : [{ id: PICKUP_DATE_FIELD, label: 'Pickup date', kind: 'text' as const, value: pickup.sealedAt }]),
    ],
    photos: [],
    signatures: [],
  };
}

export interface PairSide {
  record: HandoverRecord;
  verdict: VerifyResult;
}

export interface PairView {
  pickup: PairSide | null;
  ret: PairSide | null;
  /** True only when both copies match their seals and the return refers to this pickup, for the same item, sealed no earlier. */
  verified: boolean;
  /** Each reason a pair is not verified, in plain words. Empty when verified. */
  reasons: string[];
  /** The two copies are dated on the same calendar day (the dates of the seal text). */
  sameDay: boolean;
}

const itemOf = (record: HandoverRecord): string =>
  (record.fields.find((f) => f.id === 'item')?.value ?? '').trim().toLowerCase();

/**
 * Reads two checked copies as a rental pair, in whatever order they were given. Returns null when neither copy
 * is a rental pickup or a linked return: the page then compares them as it always did.
 */
export function analysePair(a: PairSide, b: PairSide): PairView | null {
  const sides = [a, b];
  const pickups = sides.filter((s) => isPickup(s.record));
  const returns = sides.filter((s) => pickupReference(s.record) !== null);
  if (pickups.length === 0 && returns.length === 0) return null;
  if (pickups.length !== 1 || returns.length !== 1) {
    return {
      pickup: pickups[0] ?? null,
      ret: returns[0] ?? null,
      verified: false,
      reasons: ['These two copies are not one pickup and its return.'],
      sameDay: false,
    };
  }
  const pickup = pickups[0] as PairSide;
  const ret = returns[0] as PairSide;
  const reasons: string[] = [];
  if (pickup.verdict !== 'matches') reasons.push(`The pickup copy: ${VERDICT_TEXT[pickup.verdict]}.`);
  if (ret.verdict !== 'matches') reasons.push(`The return copy: ${VERDICT_TEXT[ret.verdict]}.`);
  const reference = pickupReference(ret.record) as string;
  if (pickup.record.seal !== reference) {
    reasons.push(`The return refers to another pickup (seal words ${sealWords(reference)}), not to this one.`);
  }
  if (itemOf(pickup.record) !== itemOf(ret.record)) {
    reasons.push(`Different item: pickup ${itemOf(pickup.record) || 'none'}, return ${itemOf(ret.record) || 'none'}.`);
  }
  const claimed = ret.record.fields.find((f) => f.id === PICKUP_DATE_FIELD)?.value;
  if (typeof claimed === 'string' && claimed !== pickup.record.sealedAt) {
    reasons.push(`The return says the pickup was sealed ${readableDate(claimed) || claimed}, but this pickup was sealed ${readableDate(pickup.record.sealedAt) || 'at no known time'}.`);
  }
  const before = Date.parse(pickup.record.sealedAt ?? '');
  const after = Date.parse(ret.record.sealedAt ?? '');
  if (Number.isNaN(before) || Number.isNaN(after) || after < before) {
    reasons.push('The return was sealed before the pickup.');
  }
  return {
    pickup,
    ret,
    verified: reasons.length === 0,
    reasons,
    sameDay: (pickup.record.sealedAt ?? '').slice(0, 10) === (ret.record.sealedAt ?? '').slice(0, 10),
  };
}