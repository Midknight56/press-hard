// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { createVerifyPage } from '../src/verify/page.js';

describe('round 3 blind test fixes', () => {
  it('verify page hint specifies that copy files are .html files', () => {
    // Gem3 reported: "gave no hint as to what kind of file it expects (JSON, PNG, or text)".
    // The file hint must explicitly indicate the .html format of copy files.
    const verify = createVerifyPage();
    const hint = verify.element.querySelector('#verify-file-hint');
    expect(hint?.textContent).toMatch(/copy file \(\.html\)/i);
  });

  it('explains before typing that seal words need a copy file first', () => {
    const verify = createVerifyPage();
    const hint = verify.element.querySelector('#verify-typed-hint');
    expect(hint?.textContent).toMatch(/choose a copy file first/i);
  });
});
