// Also turned into the inline check script of a copy file by core/scripts/gen-check.ts: keep it self contained.
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DATE_TEXT = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

/**
 * A date text such as 2026-11-27T09:30:00Z, written as `27 November 2026, 09:30 UTC`.
 * It reads the text, not a Date, so the day and the clock are the ones that were signed and no time zone moves them.
 * A text with an offset keeps its offset. A text with no time is the date alone. An empty string when the text is not a date.
 */
export function readableDate(text: string | null | undefined): string {
  const m = DATE_TEXT.exec(text ?? '');
  const month = m === null ? undefined : MONTH_NAMES[Number(m[2]) - 1];
  if (m === null || month === undefined || Number(m[3]) < 1 || Number(m[3]) > 31) return '';
  const day = `${Number(m[3])} ${month} ${m[1]}`;
  if (m[4] === undefined) return day;
  const zone = m[6] === undefined ? '' : m[6] === 'Z' ? ' UTC' : ` ${m[6]}`;
  return `${day}, ${m[4]}:${m[5]}${zone}`;
}