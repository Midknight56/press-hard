import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FIRST_ACTION, FIRST_CONTEXT, FIRST_PROBLEM, FIRST_ROUTE } from '../src/first-screen.js';
import { RENTAL_EXAMPLE_HASH } from '../src/verify/example.js';

const html = readFileSync(join(process.cwd(), '..', 'site', 'index.html'), 'utf8');

describe('first screen words', () => {
  it('the landing page uses the shared words and route', () => {
    expect(html).toContain(`>${FIRST_PROBLEM}</h1>`);
    expect(html).toContain(`>${FIRST_CONTEXT}</p>`);
    expect(html).toContain(`href="verify/${RENTAL_EXAMPLE_HASH}">${FIRST_ACTION}</a>`);
    expect(FIRST_ROUTE).toBe(`../verify/${RENTAL_EXAMPLE_HASH}`);
  });

  it('has one primary link on the landing page', () => {
    expect(html.match(/class="nav-link primary"/g)).toHaveLength(1);
  });
});