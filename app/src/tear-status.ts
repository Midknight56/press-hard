import type { TearOffResult } from './share.js';

export const KEEP_LINE = 'Keep this file. It is not kept on this phone.';

/** The lines to show after Tear off. The share menu reports only its own result, so a share never claims the other person got the file. */
export function tearOffLines(result: TearOffResult, fileName: string, persistent: boolean): string[] {
  const lines =
    result === 'shared'
      ? ['Shared through the share menu.']
      : result === 'downloaded'
        ? [`Saved as ${fileName}.`, 'Give this file to the other person.']
        : ['Share cancelled.'];
  if (!persistent) lines.push(KEEP_LINE);
  return lines;
}

export interface TearStatusInfo {
  fileName: string;
  /** False when the record cannot be kept in this browser. */
  persistent(): boolean;
  /** Called after each attempt that finished, with its result. */
  onDone?(result: TearOffResult): void;
}

/**
 * Runs one tear off and writes what happened into the status element. A cancelled share gets a Try again
 * control in the same place. Each try builds the copy file again from the same record, so the bytes are the same.
 */
export async function runTearOff(status: HTMLElement, attempt: () => Promise<TearOffResult>, info: TearStatusInfo): Promise<void> {
  status.replaceChildren();
  try {
    const result = await attempt();
    info.onDone?.(result);
    const lines = tearOffLines(result, info.fileName, info.persistent());
    lines.forEach((line, i) => {
      if (i > 0) status.append(' ');
      const span = document.createElement('span');
      span.className = 'tear-line';
      span.textContent = line;
      status.append(span);
    });
    if (result === 'cancelled') {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = 'Try again';
      retry.setAttribute('data-control', 'tear-off-retry');
      retry.addEventListener('click', () => void runTearOff(status, attempt, info));
      status.append(retry);
    }
  } catch {
    status.textContent = 'The copy could not be saved.';
  }
}
