import { CHECK_LIB } from './generated/check-script.js';
import { changedLines, readLineMarks, writeLineMarks } from './lines.js';
import { readableDate } from './dates.js';
import { PICKUP_DATE_FIELD, PICKUP_SEAL_FIELD } from './rental.js';
import { sealWords } from './seal.js';
import type { Field, HandoverRecord, Photo, Signature } from './types.js';
import { validateRecord } from './validate.js';

const RECORD_OPEN = '<script id="record" type="application/json">';
const SCRIPT_CLOSE = '</script>';
const MARKS_OPEN = '<main data-lines="';

const TEXT_MATCHES = 'Seal matches this copy';
const TEXT_CHANGED = 'This copy was changed after sealing';
const TEXT_NOT_CHECKED = 'This copy has not been checked. Open it in a browser with scripts on.';

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** JSON for the record element. Every < becomes \u003c, so no text can end the script element. */
const embeddedJson = (record: HandoverRecord): string => JSON.stringify(record).replace(/</g, '\\u003c');

// The part of the check script that reads the record element and writes the stamp text.
// The sha256Hex and canonicalText functions come from CHECK_LIB, built from the sources.
const checkScript = (): string =>
  [
    '(function () {',
    CHECK_LIB,
    'function sealWords(sealHex) {',
    '  if (typeof sealHex !== "string" || !/^[0-9a-f]{64}$/.test(sealHex)) return "";',
    '  var words = [];',
    '  for (var i = 0; i < 4; i++) {',
    '    var byte = parseInt(sealHex.slice(i * 2, i * 2 + 2), 16);',
    '    words.push(WORDS[byte]);',
    '  }',
    '  return words.join("-");',
    '}',
    'function checkVisible(record, main) {',
    '  if (!main) return true;',
    '  try {',
    '    var h1 = main.querySelector("h1");',
    '    if (!h1 || h1.textContent !== record.form.title) return false;',
    '    var meta = main.querySelector("p.meta");',
    '    if (!meta || !meta.textContent.includes(record.sealedAt)) return false;',
    '    var dls = main.querySelectorAll("dl");',
    '    if (dls.length < 2) return false;',
    '    var peopleDts = dls[0].querySelectorAll(":scope > dt");',
    '    var peopleDds = dls[0].querySelectorAll(":scope > dd");',
    '    if (peopleDts.length !== 2 || peopleDds.length !== 2) return false;',
    '    if (peopleDts[0].textContent !== "Giver" || peopleDds[0].textContent !== record.parties.giver) return false;',
    '    if (peopleDts[1].textContent !== "Receiver" || peopleDds[1].textContent !== record.parties.receiver) return false;',
    '    var fieldDts = dls[1].querySelectorAll(":scope > dt");',
    '    var fieldDds = dls[1].querySelectorAll(":scope > dd");',
    '    if (fieldDts.length !== record.fields.length || fieldDds.length !== record.fields.length) return false;',
    '    var shownPhotos = {};',
    '    for (var i = 0; i < record.fields.length; i++) {',
    '      var f = record.fields[i];',
    '      if (fieldDts[i].textContent !== f.label) return false;',
    '      var dd = fieldDds[i];',
    '      if (f.kind === "photo") {',
    '        var photo = null;',
    '        for (var p = 0; p < record.photos.length; p++) {',
    '          if (record.photos[p].digest === f.photoDigest) { photo = record.photos[p]; break; }',
    '        }',
    '        if (!photo) {',
    '          if (dd.textContent !== "No photo") return false;',
    '        } else if (shownPhotos[photo.digest]) {',
    '          if (dd.textContent !== "Same photo as shown above") return false;',
    '        } else {',
    '          shownPhotos[photo.digest] = true;',
    '          var img = dd.querySelector("img");',
    '          var cap = dd.querySelector("figcaption");',
    '          if (!img || !cap || cap.textContent !== f.label) return false;',
    '          if (img.getAttribute("src") !== "data:image/jpeg;base64," + photo.dataBase64) return false;',
    '          if (img.getAttribute("width") !== String(photo.width) || img.getAttribute("height") !== String(photo.height)) return false;',
    '        }',
    '      } else {',
    '        var words = f.id === "pickup-seal" && f.kind === "text" && typeof f.value === "string" && /^[0-9a-f]{64}$/.test(f.value) ? sealWords(f.value) : "";',
    '        var human = f.id === "pickup-date" && f.kind === "text" ? readableDate(f.value) : "";',
    '        if (words !== "") {',
    '          var rw = dd.querySelector(".ref-words");',
    '          var rh = dd.querySelector(".ref-hash");',
    '          if (!rw || !rh || rw.textContent !== words || rh.textContent !== f.value) return false;',
    '          continue;',
    '        }',
    '        if (human !== "") {',
    '          var when = dd.querySelector("time");',
    '          if (!when || when.textContent !== human || when.getAttribute("datetime") !== f.value) return false;',
    '          continue;',
    '        }',
    '        var expectedVal = (f.value === null || f.value === "") ? "Not filled" : (f.value + (f.kind === "number" && f.unit ? " " + f.unit : ""));',
    '        if (dd.textContent !== expectedVal) return false;',
    '      }',
    '    }',
    '    var figures = main.querySelectorAll("figure");',
    '    for (var s = 0; s < record.signatures.length; s++) {',
    '      var sig = record.signatures[s];',
    '      var who = sig.party === "giver" ? "Giver" : "Receiver";',
    '      var label = who + ": " + record.parties[sig.party];',
    '      var found = false;',
    '      for (var fIdx = 0; fIdx < figures.length; fIdx++) {',
    '        var fig = figures[fIdx];',
    '        var capEl = fig.querySelector("figcaption");',
    '        if (capEl && capEl.textContent === label) {',
    '          var svg = fig.querySelector("svg");',
    '          if (svg && svg.getAttribute("aria-label") === "Signature of " + label) {',
    '            found = true;',
    '            break;',
    '          }',
    '        }',
    '      }',
    '      if (!found) return false;',
    '    }',
    '    var wordsEl = main.querySelector(".seal .words");',
    '    var hashEl = main.querySelector(".seal .hash");',
    '    if (!hashEl || hashEl.textContent !== record.seal) return false;',
    '    if (!wordsEl || wordsEl.textContent !== sealWords(record.seal)) return false;',
    '    return true;',
    '  } catch (err) {',
    '    return false;',
    '  }',
    '}',
    "var stamp = document.getElementById('stamp');",
    'var ok = false;',
    'try {',
    "  var record = JSON.parse(document.getElementById('record').textContent);",
    '  var seal = sha256Hex(new TextEncoder().encode(canonicalText(record)));',
    "  ok = typeof record.seal === 'string' && record.seal === seal;",
    "  if (ok && typeof document !== 'undefined') {",
    "    var main = typeof document.querySelector === 'function' ? document.querySelector('main') : null;",
    '    if (main && !checkVisible(record, main)) ok = false;',
    '  }',
    '} catch (e) {',
    '  ok = false;',
    '}',
    `stamp.textContent = ok ? ${JSON.stringify(TEXT_MATCHES)} : ${JSON.stringify(TEXT_CHANGED)};`,
    "stamp.className = ok ? 'ok' : 'bad';",
    '})();',
  ].join('\n');

const CSS = `
* { box-sizing: border-box; }
body { margin: 0; padding: 16px; font-family: system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; line-height: 1.4; }
body.paper-top { background: #ece8df; color: #1c1b19; }
body.paper-carbon { background: #dbe3f2; color: #14213d; }
main { max-width: 640px; margin: 0 auto; padding: 20px; border: 1px solid #8a857a; }
.paper-top main { background: #fffdf8; }
.paper-carbon main { background: #eef2fb; border-color: #5a6b94; }
h1 { margin: 0 0 4px; font-size: 1.4rem; }
h2 { margin: 20px 0 6px; font-size: 1.05rem; }
.meta { margin: 0 0 12px; color: #55524a; }
dl { margin: 0; }
dt { margin-top: 10px; font-weight: 600; }
dd { margin: 2px 0 0; overflow-wrap: anywhere; white-space: pre-wrap; }
.ref-words { font-weight: 700; }
.ref-hash { display: block; font-family: ui-monospace, Consolas, monospace; font-size: 0.75rem; color: #55524a; }
.empty { color: #66625a; }
img { display: block; max-width: 100%; height: auto; border: 1px solid #8a857a; }
figure { margin: 8px 0; }
figcaption { font-size: 0.9rem; color: #55524a; }
svg { display: block; width: 100%; max-width: 320px; height: auto; border-bottom: 1px solid #8a857a; }
.seal { margin-top: 20px; padding: 12px; border: 2px solid currentColor; }
.words { margin: 0; font-size: 1.3rem; font-weight: 700; overflow-wrap: anywhere; }
.hash { margin: 6px 0 0; font-family: ui-monospace, Consolas, monospace; font-size: 0.85rem; overflow-wrap: anywhere; }
#stamp { margin: 10px 0 0; font-weight: 700; }
#stamp.ok { color: #14602e; }
#stamp.bad { color: #9b1c1c; }
`;

function renderPhoto(photo: Photo, alt: string): string {
  return (
    `<figure><img src="data:image/jpeg;base64,${photo.dataBase64}" alt="${escapeHtml(alt)}"` +
    ` width="${photo.width}" height="${photo.height}"><figcaption>${escapeHtml(alt)}</figcaption></figure>`
  );
}

function renderSignature(signature: Signature, name: string): string {
  // A signature with an aspect is drawn in a view box of the same shape as the box it was signed in.
  // One without (a copy made before) is drawn in a square, as it always was.
  const height = signature.aspect === undefined ? 1000 : Math.round(1000000 / signature.aspect);
  const y = (n: number): number => (signature.aspect === undefined ? n : Math.round((n * height) / 1000));
  const shapes = signature.strokes
    .map((stroke) => {
      if (stroke.length === 2) {
        return `<circle cx="${stroke[0]}" cy="${y(stroke[1] as number)}" r="4" fill="currentColor"/>`;
      }
      const points: string[] = [];
      for (let i = 0; i + 1 < stroke.length; i += 2) points.push(`${stroke[i]},${y(stroke[i + 1] as number)}`);
      return `<polyline points="${points.join(' ')}" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;
    })
    .join('');
  const who = signature.party === 'giver' ? 'Giver' : 'Receiver';
  const label = `${who}: ${name}`;
  return (
    `<figure><svg viewBox="0 0 1000 ${height}" role="img" aria-label="${escapeHtml('Signature of ' + label)}">${shapes}</svg>` +
    `<figcaption>${escapeHtml(label)}</figcaption></figure>`
  );
}

function renderField(field: Field, photos: Photo[], shown: Set<string>): string {
  const label = `<dt>${escapeHtml(field.label)}</dt>`;
  if (field.kind === 'photo') {
    const photo = photos.find((p) => p.digest === field.photoDigest);
    if (photo === undefined) return `${label}<dd class="empty">No photo</dd>`;
    if (shown.has(photo.digest)) return `${label}<dd>Same photo as shown above</dd>`;
    shown.add(photo.digest);
    return `${label}<dd>${renderPhoto(photo, field.label)}</dd>`;
  }
  if (field.value === null || field.value === '') return `${label}<dd class="empty">Not filled</dd>`;
  // The pickup a return refers to: its four seal words lead, the full seal follows in small type.
  if (field.id === PICKUP_SEAL_FIELD && field.kind === 'text' && /^[0-9a-f]{64}$/.test(field.value)) {
    return `${label}<dd><span class="ref-words">${escapeHtml(sealWords(field.value))}</span> <span class="ref-hash">${escapeHtml(field.value)}</span></dd>`;
  }
  if (field.id === PICKUP_DATE_FIELD && field.kind === 'text' && readableDate(field.value) !== '') {
    return `${label}<dd><time datetime="${escapeHtml(field.value)}">${escapeHtml(readableDate(field.value))}</time></dd>`;
  }
  const unit = field.kind === 'number' && field.unit ? ` ${field.unit}` : '';
  return `${label}<dd>${escapeHtml(field.value + unit)}</dd>`;
}

/** Builds the text of one HTML file. Takes a sealed, valid record. Throws for anything else, which is a mistake of the caller. */
export function buildCopyFile(record: HandoverRecord, options: { title: string; paper: 'top' | 'carbon' }): string {
  const problems = validateRecord(record);
  if (problems.length > 0) throw new TypeError(`buildCopyFile: the record is not valid: ${problems.join('; ')}`);
  if (record.seal === undefined || record.sealedAt === null) {
    throw new TypeError('buildCopyFile: the record is not sealed');
  }

  const shown = new Set<string>();
  const fields = record.fields.map((field) => renderField(field, record.photos, shown)).join('\n');
  const otherPhotos = record.photos
    .filter((photo) => !shown.has(photo.digest))
    .map((photo, i) => renderPhoto(photo, `Photo ${i + 1}`))
    .join('\n');
  const signatures = record.signatures
    .map((signature) => renderSignature(signature, record.parties[signature.party]))
    .join('\n');

  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(options.title)}</title>`,
    `<style>${CSS}</style>`,
    '</head>',
    `<body class="paper-${options.paper}">`,
    `${MARKS_OPEN}${writeLineMarks(record)}">`,
    `<h1>${escapeHtml(record.form.title)}</h1>`,
    `<p class="meta">${options.paper === 'top' ? 'Top copy' : 'Carbon copy'}. Sealed at ${escapeHtml(record.sealedAt)}.</p>`,
    '<h2>People</h2>',
    `<dl><dt>Giver</dt><dd>${escapeHtml(record.parties.giver)}</dd><dt>Receiver</dt><dd>${escapeHtml(record.parties.receiver)}</dd></dl>`,
    '<h2>Form</h2>',
    `<dl>${fields}</dl>`,
    otherPhotos === '' ? '' : `<h2>Photos</h2>\n${otherPhotos}`,
    '<h2>Signatures</h2>',
    signatures,
    '<div class="seal">',
    '<h2>Seal</h2>',
    `<p class="words">${escapeHtml(sealWords(record.seal))}</p>`,
    `<p class="hash">${escapeHtml(record.seal)}</p>`,
    `<p id="stamp">${escapeHtml(TEXT_NOT_CHECKED)}</p>`,
    '</div>',
    '</main>',
    `${RECORD_OPEN}${embeddedJson(record)}${SCRIPT_CLOSE}`,
    `<script>${checkScript()}${SCRIPT_CLOSE}`,
    '</body>',
    '</html>',
    '',
  ]
    .filter((line, i, all) => line !== '' || i === all.length - 1)
    .join('\n');
}

export function parseCopyFile(
  text: string,
): { ok: true; record: HandoverRecord } | { ok: false; error: 'no_record' | 'bad_json' | 'bad_record'; problems?: string[] } {
  if (typeof text !== 'string') return { ok: false, error: 'no_record' };
  const open = text.indexOf(RECORD_OPEN);
  if (open < 0) return { ok: false, error: 'no_record' };
  const start = open + RECORD_OPEN.length;
  const end = text.indexOf(SCRIPT_CLOSE, start);
  if (end < 0) return { ok: false, error: 'no_record' };
  let value: unknown;
  try {
    value = JSON.parse(text.slice(start, end));
  } catch {
    return { ok: false, error: 'bad_json' };
  }
  const problems = validateRecord(value);
  if (problems.length > 0) return { ok: false, error: 'bad_record', problems };
  return { ok: true, record: value as HandoverRecord };
}

/** Copies made before the seal words existed show the pickup seal as its full 64-character hash in plain text. Only a return without the signed pickup date can have that shape. The visible hash must still equal the signed one. */
function isLegacyPickupSealShown(field: Field, record: HandoverRecord, visible: string): boolean {
  if (field.id !== PICKUP_SEAL_FIELD || field.kind !== 'text' || field.value === null || !/^[0-9a-f]{64}$/.test(field.value)) return false;
  if (record.fields.some((f) => f.id === PICKUP_DATE_FIELD)) return false;
  return visible.includes(`<dt>${escapeHtml(field.label)}</dt><dd>${escapeHtml(field.value)}</dd>`);
}

function findVisibleChangedLines(text: string, record: HandoverRecord): string[] {
  const changed: string[] = [];
  const open = text.indexOf(RECORD_OPEN);
  const visible = open < 0 ? text : text.slice(0, open);

  if (!visible.includes(`<h1>${escapeHtml(record.form.title)}</h1>`)) {
    changed.push('form.title');
  }

  if (record.sealedAt && !visible.includes(`Sealed at ${escapeHtml(record.sealedAt)}.`)) {
    changed.push('sealedAt');
  }

  if (!visible.includes(`<dt>Giver</dt><dd>${escapeHtml(record.parties.giver)}</dd>`)) {
    changed.push('parties.giver');
  }

  if (!visible.includes(`<dt>Receiver</dt><dd>${escapeHtml(record.parties.receiver)}</dd>`)) {
    changed.push('parties.receiver');
  }

  const shown = new Set<string>();
  for (const field of record.fields) {
    const rendered = renderField(field, record.photos, shown);
    if (!visible.includes(rendered) && !isLegacyPickupSealShown(field, record, visible)) {
      changed.push(`fields.${field.id}`);
    }
  }

  for (const photo of record.photos) {
    if (!visible.includes(`data:image/jpeg;base64,${photo.dataBase64}`)) {
      changed.push(`photos.${photo.digest}`);
    }
  }

  for (const signature of record.signatures) {
    const rendered = renderSignature(signature, record.parties[signature.party]);
    if (!visible.includes(rendered)) {
      changed.push(`signatures.${signature.party}`);
    }
  }

  if (record.seal) {
    if (!visible.includes(`<p class="words">${escapeHtml(sealWords(record.seal))}</p>`)) {
      changed.push('seal.words');
    }
    if (!visible.includes(`<p class="hash">${escapeHtml(record.seal)}</p>`)) {
      changed.push('seal.hash');
    }
  }

  return changed;
}

/**
 * The lines of a copy file that no longer match its line marks or visible values, in form order, then removed lines.
 * Takes the text of the file and the record that parseCopyFile read from it. Gives an empty list
 * when every line matches, and null when the file has no readable marks (a copy made before them).
 */
export function findChangedLines(text: string, record: HandoverRecord): string[] | null {
  if (typeof text !== 'string') return null;
  const visibleChanged = findVisibleChangedLines(text, record);
  const open = text.indexOf(RECORD_OPEN);
  const marksAt = open < 0 ? -1 : text.lastIndexOf(MARKS_OPEN, open);
  if (marksAt < 0) {
    return visibleChanged.length > 0 ? visibleChanged : null;
  }
  const from = marksAt + MARKS_OPEN.length;
  const marksEnd = text.indexOf('"', from);
  const marks = marksEnd < 0 ? null : readLineMarks(text.slice(from, marksEnd));
  const recordChanged = marks === null ? [] : changedLines(record, marks);
  return [...new Set([...recordChanged, ...visibleChanged])];
}
