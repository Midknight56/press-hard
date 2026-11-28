// The link of a rental return to its pickup. It uses an ordinary text field of format 1, so the seal of the
// return covers it like every other line. A record without that field is an ordinary record, as before.

/** The template id of a rental pickup. */
export const RENTAL_PICKUP_TEMPLATE = 'rental-pickup';
/** The template id of a rental return, linked or not. */
export const RENTAL_RETURN_TEMPLATE = 'rental-return';
/** The id of the text field that holds the seal of the pickup. Reserved: only a rental return may have it. */
export const PICKUP_SEAL_FIELD = 'pickup-seal';

/** The id of the text field that holds the sealed-at text of the pickup. Only a new linked return has it. An old one does not. */
export const PICKUP_DATE_FIELD = 'pickup-date';

const HEX64 = /^[0-9a-f]{64}$/;

/**
 * Problems with the reserved pickup seal field of a record, in the style of validateRecord. Takes the
 * parsed object and does not assume that it is valid.
 */
export function pickupReferenceProblems(value: unknown): string[] {
  if (typeof value !== 'object' || value === null) return [];
  const record = value as { form?: { templateId?: unknown }; fields?: unknown; seal?: unknown };
  if (!Array.isArray(record.fields)) return [];
  const problems: string[] = [];
  record.fields.forEach((field: unknown, i: number) => {
    if (typeof field !== 'object' || field === null) return;
    const f = field as { id?: unknown; kind?: unknown; value?: unknown };
    if (f.id !== PICKUP_SEAL_FIELD) return;
    const path = `fields[${i}]`;
    if (f.kind !== 'text') problems.push(`${path}.kind: the pickup seal line must be a text line`);
    if (typeof f.value !== 'string' || !HEX64.test(f.value)) {
      problems.push(`${path}.value: the pickup seal must be 64 lower case hex characters`);
    } else if (record.seal === f.value) {
      problems.push(`${path}.value: a return cannot refer to its own seal`);
    }
    if (record.form?.templateId !== RENTAL_RETURN_TEMPLATE) {
      problems.push(`${path}.id: only a ${RENTAL_RETURN_TEMPLATE} form can refer to a pickup`);
    }
  });
  return problems;
}

/** The pickup seal that a rental return refers to, or null for any other record. Takes a record that passed validateRecord. */
export function pickupReference(record: {
  form: { templateId: string };
  fields: Array<{ id: string; value: string | null }>;
}): string | null {
  if (record.form.templateId !== RENTAL_RETURN_TEMPLATE) return null;
  const field = record.fields.find((f) => f.id === PICKUP_SEAL_FIELD);
  return field !== undefined && typeof field.value === 'string' && HEX64.test(field.value) ? field.value : null;
}
