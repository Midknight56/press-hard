import { sealRecord, type HandoverRecord } from 'core';
import { prepareCopy } from '../share.js';
import { sampleReturn, samplePickup, type SamplePhotos } from '../templates/rental-sample.js';

/** The address hash of the Check a copy page that opens the ready rental example. */
export const RENTAL_EXAMPLE_HASH = '#rental-example';
export const RENTAL_EXAMPLE_LABEL = 'Example: made-up pickup and return. Not your records';
export const RENTAL_EXAMPLE_FAILED = 'The example could not be made. Choose the copy files yourself.';

// Fictional dates of the example. Pickup first, return two days later.
const PICKUP_AT = '2026-11-27T09:00:00Z';
const RETURN_AT = '2026-11-29T16:30:00Z';

function seal(record: HandoverRecord, at: string): HandoverRecord {
  const result = sealRecord(record, at);
  if (!result.ok) throw new Error(result.problems.join('; '));
  return result.record;
}

/**
 * Two copy files of one made-up rental, each sealed on its own by the real core, the return holding the pickup seal.
 * Nothing is stored. The page checks them like any two files the visitor chose.
 */
export function buildRentalExample(photos: SamplePhotos): File[] {
  const pickup = seal(samplePickup(photos), PICKUP_AT);
  const ret = seal(sampleReturn(pickup, photos), RETURN_AT);
  return [pickup, ret].map((record) => prepareCopy(record).file);
}
