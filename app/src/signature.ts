/** Most points one signature may hold. Matches the limit of `validateRecord`. */
export const MAX_SIGNATURE_POINTS = 4000;

/** Ink needed for a box to count as signed: 8 percent of the box width, in box units (the box is 1000 wide). */
export const MIN_INK = 80;

/** The length of one stroke in box units. A stroke of one point has length 0. */
function strokeLength(stroke: number[]): number {
  let total = 0;
  for (let i = 2; i + 1 < stroke.length; i += 2) {
    total += Math.hypot((stroke[i] as number) - (stroke[i - 2] as number), (stroke[i + 1] as number) - (stroke[i - 1] as number));
  }
  return total;
}

/** The strokes that make a mark: strokes of zero length are dropped. */
export function realStrokes(strokes: number[][]): number[][] {
  return strokes.filter((s) => strokeLength(s) > 0).map((s) => [...s]);
}

/** The total ink length of the strokes that make a mark. */
export const inkLength = (strokes: number[][]): number => realStrokes(strokes).reduce((sum, s) => sum + strokeLength(s), 0);

/** True when the strokes make a real mark: at least MIN_INK of ink. A tap or a tiny move does not count. */
export const isSigned = (strokes: number[][] | undefined): boolean => inkLength(strokes ?? []) >= MIN_INK;

export interface SignatureBox {
  /** Each stroke is x0,y0,x1,y1,... with integers 0 to 1000. A copy. */
  strokes(): number[][];
  /** Width of the box over its height, times 1000, a whole number from 100 to 20000, measured when a stroke ended. Undefined when the box has no size. */
  aspect(): number | undefined;
  clear(): void;
  isEmpty(): boolean;
  destroy(): void;
}

const clamp = (n: number) => Math.min(1000, Math.max(0, n));

let boxCount = 0;

const SVG_NS = 'http://www.w3.org/2000/svg';

export interface SignatureOptions {
  /** Called once when the 4000 point limit is reached. */
  onLimit?: () => void;
  /** Called when a stroke ends and when the box is cleared. */
  onChange?: () => void;
  /** Strokes already signed, kept and added to. */
  initial?: number[][];
  /** The aspect the strokes were signed with. Kept until a new stroke is measured. */
  initialAspect?: number;
}

export function createSignatureBox(element: HTMLElement, options: SignatureOptions = {}): SignatureBox {
  let strokes: number[][] = (options.initial ?? []).map((s) => [...s]);
  let points = strokes.reduce((sum, s) => sum + Math.floor(s.length / 2), 0);
  let current: number[] | null = null;
  let currentLine: SVGPolylineElement | null = null;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 1000 1000');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('class', 'signature');
  svg.setAttribute('aria-hidden', 'true');
  element.append(svg);

  const pointsText = (stroke: number[]) => {
    const list: string[] = [];
    for (let i = 0; i + 1 < stroke.length; i += 2) list.push(`${stroke[i]},${stroke[i + 1]}`);
    return list.join(' ');
  };
  const newLine = (stroke: number[]) => {
    const line = document.createElementNS(SVG_NS, 'polyline');
    line.setAttribute('points', pointsText(stroke));
    svg.append(line);
    return line;
  };
  for (const stroke of strokes) newLine(stroke);
  let limitSaid = false;
  let destroyed = false;

  element.style.touchAction = 'none';

  // Keyboard drawing. The pen keeps its own place. The same stroke data is made as with a pointer.
  const uid = ++boxCount;
  // The hint is drawn by CSS from this attribute, as the caption of the box is, so that no text node lies in the box.
  element.setAttribute('data-hint', 'Space and arrows draw');
  const help = document.createElement('span');
  help.id = `signature-keys-${uid}`;
  help.className = 'sr-only';
  help.textContent =
    'Press Space or Enter to put the pen down or lift it. The arrow keys move the pen. Shift with an arrow moves it further.';
  const live = document.createElement('span');
  live.className = 'sr-only';
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  const dot = document.createElement('span');
  dot.className = 'pen-dot';
  dot.setAttribute('data-role', 'pen-dot');
  dot.setAttribute('data-pen', 'up');
  dot.setAttribute('aria-hidden', 'true');
  dot.hidden = true;
  element.append(dot);
  // The description and the status sit beside the box, not in it.
  element.after(help, live);
  element.setAttribute('aria-describedby', help.id);
  let penX = 500;
  let penY = 500;
  let penDown = false;
  const placeDot = () => {
    dot.style.left = `${penX / 10}%`;
    dot.style.top = `${penY / 10}%`;
  };
  placeDot();

  function scaled(event: MouseEvent): [number, number] {
    const box = element.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return [0, 0];
    return [
      clamp(Math.round(((event.clientX - box.left) * 1000) / box.width)),
      clamp(Math.round(((event.clientY - box.top) * 1000) / box.height)),
    ];
  }

  function full(): boolean {
    if (points < MAX_SIGNATURE_POINTS) return false;
    if (!limitSaid) {
      limitSaid = true;
      options.onLimit?.();
    }
    return true;
  }

  function add(event: MouseEvent, stroke: number[]): void {
    const [x, y] = scaled(event);
    stroke.push(x, y);
    points += 1;
    currentLine?.setAttribute('points', pointsText(stroke));
  }

  const down = (event: Event) => {
    const e = event as PointerEvent;
    if (penDown) liftPen(false);
    if (full()) return;
    current = [];
    strokes.push(current);
    currentLine = newLine(current);
    add(e, current);
    [penX, penY] = [current[current.length - 2] as number, current[current.length - 1] as number];
    placeDot();
    const id = e.pointerId;
    if (typeof id === 'number' && typeof element.setPointerCapture === 'function') {
      try {
        element.setPointerCapture(id);
      } catch {
        // A pointer that is already gone cannot be captured. Drawing still works.
      }
    }
  };
  const move = (event: Event) => {
    if (current === null || full()) return;
    add(event as PointerEvent, current);
  };
  let aspectNow: number | undefined = options.initialAspect;
  const measure = () => {
    const box = element.getBoundingClientRect();
    if (box.width > 0 && box.height > 0) aspectNow = Math.min(20000, Math.max(100, Math.round((box.width * 1000) / box.height)));
  };
  const markSigned = () => element.setAttribute('data-signed', String(isSigned(strokes)));
  markSigned();
  const end = () => {
    if (current === null) return;
    current = null;
    currentLine = null;
    measure();
    markSigned();
    options.onChange?.();
  };

  function liftPen(say = true): void {
    if (!penDown) return;
    penDown = false;
    dot.setAttribute('data-pen', 'up');
    if (say) live.textContent = 'Pen up';
    end();
  }
  function dropPen(): void {
    if (full()) return;
    penDown = true;
    dot.setAttribute('data-pen', 'down');
    live.textContent = 'Pen down';
    current = [penX, penY];
    strokes.push(current);
    points += 1;
    currentLine = newLine(current);
  }
  const STEP = 20;
  const BIG_STEP = 100;
  const key = (event: Event) => {
    const e = event as KeyboardEvent;
    const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    const dy = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (e.repeat) return;
      if (penDown) liftPen();
      else dropPen();
      return;
    }
    if (dx === 0 && dy === 0) return;
    e.preventDefault();
    const step = e.shiftKey ? BIG_STEP : STEP;
    penX = clamp(penX + dx * step);
    penY = clamp(penY + dy * step);
    placeDot();
    if (penDown && current !== null && !full()) {
      current.push(penX, penY);
      points += 1;
      currentLine?.setAttribute('points', pointsText(current));
    }
  };
  const focused = () => {
    dot.hidden = false;
  };
  const blurred = () => {
    dot.hidden = true;
    liftPen();
  };

  const handlers: [string, (e: Event) => void][] = [
    ['pointerdown', down],
    ['pointermove', move],
    ['pointerup', end],
    ['pointercancel', end],
    ['keydown', key],
    ['focus', focused],
    ['blur', blurred],
    ['pointerleave', end],
  ];
  for (const [type, handler] of handlers) element.addEventListener(type, handler);

  return {
    strokes: () => strokes.map((s) => [...s]),
    aspect: () => aspectNow,
    clear() {
      strokes = [];
      points = 0;
      current = null;
      currentLine = null;
      limitSaid = false;
      penDown = false;
      dot.setAttribute('data-pen', 'up');
      [penX, penY] = [500, 500];
      placeDot();
      svg.replaceChildren();
      markSigned();
      options.onChange?.();
    },
    isEmpty: () => points === 0,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      help.remove();
      live.remove();
      for (const [type, handler] of handlers) element.removeEventListener(type, handler);
      current = null;
      currentLine = null;
    },
  };
}