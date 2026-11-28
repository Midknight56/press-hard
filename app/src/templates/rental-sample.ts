import { PICKUP_DATE_FIELD, PICKUP_SEAL_FIELD, type HandoverRecord, type Photo } from 'core';
import { photoFromResult } from '../photo.js';
import { startReturn } from '../rental.js';
import { sampleRecord, SAMPLE_TRAILER } from './sample.js';

// The sample of one rental: a cargo trailer with one scratch at pickup and a new dent at return. The pictures are the
// two trailer pictures of the prefilled rental return, with a label and, for the return, the dent drawn on them
// in the browser. Nothing here is a stock photo and nothing is stored in the source as a second set of pictures.

export interface SamplePhotos {
  pickupFront: Photo;
  pickupBack: Photo;
  returnFront: Photo;
  returnBack: Photo;
}

type Source = { dataBase64: string; width: number; height: number };

function banner(g: CanvasRenderingContext2D, width: number, text: string): void {
  g.fillStyle = 'rgba(20, 20, 20, 0.82)';
  g.fillRect(0, 0, width, 30);
  g.fillStyle = '#ffffff';
  g.font = 'bold 16px sans-serif';
  g.fillText(text, 10, 21);
}

/** A new dent: dark crumple, a light edge, and a red ring that marks it, the way the yellow line marks the scratch. */
function dent(g: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const shade = g.createRadialGradient(x, y, 1, x, y, size);
  shade.addColorStop(0, 'rgba(10, 20, 40, 0.85)');
  shade.addColorStop(0.6, 'rgba(10, 20, 40, 0.45)');
  shade.addColorStop(1, 'rgba(10, 20, 40, 0)');
  g.fillStyle = shade;
  g.beginPath();
  g.ellipse(x, y, size, size * 0.8, -0.4, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  g.lineWidth = Math.max(2, size / 10);
  g.beginPath();
  g.arc(x - size * 0.2, y - size * 0.2, size * 0.5, Math.PI, Math.PI * 1.6);
  g.stroke();
  g.strokeStyle = '#d62828';
  g.lineWidth = Math.max(3, size / 8);
  g.beginPath();
  g.ellipse(x, y, size * 1.1, size * 0.9, -0.4, 0, Math.PI * 2);
  g.stroke();
}

async function paint(source: Source | null, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): Promise<Photo> {
  const width = source?.width ?? 480;
  const height = source?.height ?? 360;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  if (source !== null) {
    const image = new Image();
    image.src = `data:image/jpeg;base64,${source.dataBase64}`;
    await image.decode();
    g.drawImage(image, 0, 0, width, height);
  } else {
    const paintGradient = g.createLinearGradient(0, 0, width, height);
    paintGradient.addColorStop(0, '#4f7aa6');
    paintGradient.addColorStop(1, '#3a5f86');
    g.fillStyle = paintGradient;
    g.fillRect(0, 0, width, height);
    g.fillStyle = 'rgba(255, 255, 255, 0.22)';
    g.fillRect(40, 0, 10, height);
    g.fillStyle = '#9aa3ab';
    for (const y of [60, 200, 330]) {
      g.beginPath();
      g.arc(95, y, 9, 0, Math.PI * 2);
      g.fill();
    }
  }
  draw(g, width, height);
  const url = canvas.toDataURL('image/jpeg', 0.85);
  return photoFromResult({ dataBase64: url.slice(url.indexOf(',') + 1), width, height });
}

let cached: Promise<SamplePhotos> | null = null;

/** Draws the four sample pictures once for this visit. It needs a real browser canvas. */
export function drawSamplePhotos(): Promise<SamplePhotos> {
  cached ??= (async () => ({
    pickupFront: await paint(SAMPLE_TRAILER.front, (g, w) => banner(g, w, 'PICKUP: one scratch, left panel')),
    pickupBack: await paint(SAMPLE_TRAILER.back, (g, w) => banner(g, w, 'PICKUP: the scratch, close up')),
    returnFront: await paint(SAMPLE_TRAILER.front, (g, w) => {
      dent(g, 362, 205, 26);
      banner(g, w, 'RETURN: same scratch, new dent at rear');
    }),
    returnBack: await paint(null, (g, w, h) => {
      dent(g, w * 0.55, h * 0.55, 70);
      banner(g, w, 'RETURN: the new dent, close up');
    }),
  }))();
  return cached;
}

const PICKUP_SIGNATURES = sampleRecord.signatures;
const RETURN_SIGNATURES = [
  { party: 'giver' as const, strokes: [[120, 650, 220, 250, 300, 600, 400, 300, 520, 640], [140, 800, 560, 780]] },
  { party: 'receiver' as const, strokes: [[200, 520, 300, 280, 420, 560, 560, 260, 700, 560, 820, 320], [220, 820, 780, 800]] },
];

/** The prefilled pickup of the sample, with made up names and sample signatures. */
export function samplePickup(photos: SamplePhotos): HandoverRecord {
  return {
    format: 1,
    form: { templateId: 'rental-pickup', title: 'Rental pickup' },
    sealedAt: null,
    parties: { giver: 'Mara Oduya', receiver: 'Tobin Larch' },
    fields: [
      { id: 'item', label: 'Item', kind: 'text', value: 'Cargo trailer, 2 m' },
      { id: 'condition', label: 'Condition', kind: 'choice', value: 'worn', options: ['good', 'worn', 'damaged'] },
      { id: 'mileage', label: 'Mileage', kind: 'number', value: '12040', unit: 'km' },
      { id: 'fuel', label: 'Fuel', kind: 'choice', value: null, options: ['full', 'half', 'empty'] },
      { id: 'damage', label: 'Damage notes', kind: 'text', value: 'One scratch on the left panel' },
      { id: 'photo-front', label: 'Photo, front', kind: 'photo', value: null, photoDigest: photos.pickupFront.digest },
      { id: 'photo-back', label: 'Photo, back', kind: 'photo', value: null, photoDigest: photos.pickupBack.digest },
    ],
    photos: [{ ...photos.pickupFront }, { ...photos.pickupBack }],
    signatures: structuredClone(PICKUP_SIGNATURES),
  };
}

/**
 * The prefilled return of the sample, started from a sealed sample pickup. Its signatures are sample signatures
 * for the demo, drawn again for this event, and the screen says so. A return of a real pickup never gets them.
 */
export function sampleReturn(pickup: HandoverRecord, photos: SamplePhotos): HandoverRecord {
  const base = startReturn(pickup);
  const reference = base.fields.find((f) => f.id === PICKUP_SEAL_FIELD);
  const date = base.fields.find((f) => f.id === PICKUP_DATE_FIELD);
  return {
    ...base,
    fields: [
      { id: 'item', label: 'Item', kind: 'text', value: base.fields.find((f) => f.id === 'item')?.value ?? null },
      { id: 'condition', label: 'Condition', kind: 'choice', value: 'worn', options: ['good', 'worn', 'damaged'] },
      { id: 'mileage', label: 'Mileage', kind: 'number', value: '12352', unit: 'km' },
      { id: 'fuel', label: 'Fuel', kind: 'choice', value: null, options: ['full', 'half', 'empty'] },
      { id: 'damage', label: 'Damage notes', kind: 'text', value: 'Same scratch on the left panel. New dent at the rear corner' },
      { id: 'photo-front', label: 'Photo, front', kind: 'photo', value: null, photoDigest: photos.returnFront.digest },
      { id: 'photo-back', label: 'Photo, back', kind: 'photo', value: null, photoDigest: photos.returnBack.digest },
      ...(reference === undefined ? [] : [reference]),
      ...(date === undefined ? [] : [date]),
    ],
    photos: [{ ...photos.returnFront }, { ...photos.returnBack }],
    signatures: structuredClone(RETURN_SIGNATURES),
  };
}