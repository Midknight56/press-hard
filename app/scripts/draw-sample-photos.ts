// Draws the two sample photos of the prefilled rental return and writes them into app/src/templates/sample.ts.
//   front: a side view of a small cargo trailer
//   back:  a close up of a scratch on its left panel
// Both are drawn in code on a canvas in a headless browser. No stock photo and no outside image is used.
// Run from the repository root after `npm run build --workspace core`: node app/scripts/draw-sample-photos.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { sha256Hex } from 'core';

const WIDTH = 480;
const HEIGHT = 360;
const MAX_BYTES = 40 * 1024;
const target = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'templates', 'sample.ts');
const START = '// photos:start (written by app/scripts/draw-sample-photos.ts)';
const END = '// photos:end';

/** Runs in the page. Draws one picture and returns it as base64 JPEG text, at the best quality that fits the size limit. */
function draw(args: { which: 'trailer' | 'scratch'; width: number; height: number; maxBytes: number }): { base64: string } {
  const { which, width, height, maxBytes } = args;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  let seed = which === 'trailer' ? 7 : 19;
  const random = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  if (which === 'trailer') {
    const sky = g.createLinearGradient(0, 0, 0, 250);
    sky.addColorStop(0, '#9cc3e0');
    sky.addColorStop(1, '#dbe9f2');
    g.fillStyle = sky;
    g.fillRect(0, 0, width, height);
    // Far hedge and the yard.
    g.fillStyle = '#6f8f5a';
    g.fillRect(0, 205, width, 40);
    g.fillStyle = '#5c7a49';
    for (let x = 0; x < width; x += 24) g.fillRect(x, 195 + random() * 10, 26, 30);
    g.fillStyle = '#b9b2a4';
    g.fillRect(0, 245, width, height - 245);
    // Shadow under the trailer.
    g.fillStyle = 'rgba(40,40,40,0.35)';
    g.beginPath();
    g.ellipse(250, 290, 190, 14, 0, 0, Math.PI * 2);
    g.fill();
    // Drawbar and hitch.
    g.fillStyle = '#3b3f44';
    g.fillRect(28, 262, 80, 8);
    g.beginPath();
    g.moveTo(28, 262);
    g.lineTo(14, 282);
    g.lineTo(34, 282);
    g.closePath();
    g.fill();
    g.fillRect(22, 282, 8, 16);
    // Body.
    const body = g.createLinearGradient(0, 120, 0, 270);
    body.addColorStop(0, '#5f87b0');
    body.addColorStop(1, '#3f6389');
    g.fillStyle = body;
    g.fillRect(96, 130, 310, 140);
    // Top rail and bottom rail.
    g.fillStyle = '#c9d1d8';
    g.fillRect(92, 122, 318, 10);
    g.fillRect(92, 264, 318, 10);
    // Ribs on the panel.
    g.fillStyle = 'rgba(255,255,255,0.18)';
    for (let x = 130; x < 400; x += 44) g.fillRect(x, 134, 4, 128);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    for (let x = 134; x < 400; x += 44) g.fillRect(x, 134, 2, 128);
    // Left panel: a lighter patch with the scratch mark.
    g.strokeStyle = '#e8eef3';
    g.lineWidth = 3;
    g.strokeRect(112, 146, 90, 104);
    g.strokeStyle = '#f2d34a';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(130, 232);
    g.lineTo(150, 214);
    g.lineTo(166, 190);
    g.lineTo(190, 176);
    g.stroke();
    // Tail light and plate.
    g.fillStyle = '#b22222';
    g.fillRect(398, 150, 12, 30);
    g.fillStyle = '#e9e9e9';
    g.fillRect(384, 232, 22, 12);
    // Wheel and mudguard.
    g.fillStyle = '#2d3136';
    g.beginPath();
    g.arc(286, 276, 44, Math.PI, 0);
    g.fill();
    g.fillStyle = '#1b1b1b';
    g.beginPath();
    g.arc(286, 282, 36, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#9aa3ab';
    g.beginPath();
    g.arc(286, 282, 19, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#5b636a';
    for (let a = 0; a < 5; a++) {
      g.beginPath();
      g.arc(286 + Math.cos((a * Math.PI * 2) / 5) * 10, 282 + Math.sin((a * Math.PI * 2) / 5) * 10, 3, 0, Math.PI * 2);
      g.fill();
    }
    // Support leg.
    g.fillStyle = '#3b3f44';
    g.fillRect(118, 270, 6, 24);
    g.fillRect(110, 294, 22, 5);
  } else {
    // A close up of the left panel: blue paint, a panel edge, rivets and a long scratch to bare metal.
    const paint = g.createLinearGradient(0, 0, width, height);
    paint.addColorStop(0, '#4f7aa6');
    paint.addColorStop(0.5, '#456e98');
    paint.addColorStop(1, '#3a5f86');
    g.fillStyle = paint;
    g.fillRect(0, 0, width, height);
    // Soft sheen.
    const sheen = g.createLinearGradient(0, 0, width, 0);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.35, 'rgba(255,255,255,0.14)');
    sheen.addColorStop(0.55, 'rgba(255,255,255,0)');
    g.fillStyle = sheen;
    g.fillRect(0, 0, width, height);
    // Rib of the panel.
    g.fillStyle = 'rgba(255,255,255,0.22)';
    g.fillRect(40, 0, 10, height);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(50, 0, 6, height);
    // Rivets.
    for (const y of [40, 180, 320]) {
      g.fillStyle = '#9aa3ab';
      g.beginPath();
      g.arc(95, y, 9, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.6)';
      g.beginPath();
      g.arc(92, y - 3, 3, 0, Math.PI * 2);
      g.fill();
    }
    // Fine grain.
    for (let i = 0; i < 1800; i++) {
      g.fillStyle = random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
      g.fillRect(random() * width, random() * height, 2, 2);
    }
    // The scratch: a jagged line from lower left to upper right, bare metal inside, paint chips at the edges.
    const points: Array<[number, number]> = [];
    for (let i = 0; i <= 12; i++) {
      points.push([110 + i * 29, 290 - i * 17 + (random() - 0.5) * 18]);
    }
    const trace = (): void => {
      g.beginPath();
      g.moveTo(points[0]![0], points[0]![1]);
      for (const [x, y] of points.slice(1)) g.lineTo(x, y);
    };
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(20,35,55,0.55)';
    g.lineWidth = 14;
    trace();
    g.stroke();
    g.strokeStyle = '#c8ced4';
    g.lineWidth = 7;
    trace();
    g.stroke();
    g.strokeStyle = '#f4f6f8';
    g.lineWidth = 2;
    trace();
    g.stroke();
    // Paint chips.
    for (const [x, y] of points) {
      if (random() < 0.6) {
        g.fillStyle = '#d7dce0';
        g.beginPath();
        g.arc(x + (random() - 0.5) * 18, y + (random() - 0.5) * 18, 2 + random() * 4, 0, Math.PI * 2);
        g.fill();
      }
    }
    // Rust at the deepest point.
    g.fillStyle = 'rgba(150,80,40,0.55)';
    g.beginPath();
    g.ellipse(points[6]![0] + 6, points[6]![1] + 4, 14, 6, -0.5, 0, Math.PI * 2);
    g.fill();
  }

  let best = '';
  for (const quality of [0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.5, 0.4]) {
    const base64 = canvas.toDataURL('image/jpeg', quality).split(',')[1] as string;
    best = base64;
    if ((base64.length * 3) / 4 <= maxBytes) break;
  }
  return { base64: best };
}

async function main(): Promise<void> {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const photos: Record<string, { digest: string; width: number; height: number; dataBase64: string }> = {};
    for (const which of ['trailer', 'scratch'] as const) {
      const { base64 } = await page.evaluate(draw, { which, width: WIDTH, height: HEIGHT, maxBytes: MAX_BYTES });
      const bytes = Uint8Array.from(Buffer.from(base64, 'base64'));
      if (bytes.length > MAX_BYTES) throw new Error(`draw-sample-photos: ${which} is ${bytes.length} bytes, over ${MAX_BYTES}`);
      photos[which] = { digest: sha256Hex(bytes), width: WIDTH, height: HEIGHT, dataBase64: base64 };
      console.log(`${which}: ${bytes.length} bytes, digest ${photos[which]?.digest}`);
    }
    const block = (name: string, note: string, p: { digest: string; width: number; height: number; dataBase64: string }): string =>
      `/** ${note} */\nconst ${name} = {\n  digest: '${p.digest}',\n  mime: 'image/jpeg',\n  width: ${p.width},\n  height: ${p.height},\n  dataBase64:\n    '${p.dataBase64}',\n} as const;\n`;
    const text = [
      START,
      `// Two ${WIDTH} by ${HEIGHT} JPEG pictures drawn in code for this repository, no stock photo and no outside image:`,
      '// the front is a side view of a small cargo trailer, the back is a close up of a scratch on its left panel.',
      block('PHOTO_FRONT', 'Side view of a small cargo trailer, with the scratch marked in yellow on the left panel.', photos.trailer as never),
      block('PHOTO_BACK', 'Close up of the scratch on the left panel of the trailer.', photos.scratch as never),
      END,
    ].join('\n');
    const source = readFileSync(target, 'utf8');
    const from = source.indexOf(START);
    const to = source.indexOf(END);
    if (from < 0 || to < from) throw new Error('draw-sample-photos: the markers are missing in sample.ts');
    writeFileSync(target, source.slice(0, from) + text + source.slice(to + END.length), 'utf8');
    console.log(`wrote ${target}`);
  } finally {
    await browser.close();
  }
}

await main();
