import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export interface Finding {
  file: string;
  line: number;
  expected: string;
  actual: string;
}

export interface FormGuideReport {
  revision: string;
  formCount: number | null;
  status: 'match' | 'mismatch' | 'unreadable';
  findings: Finding[];
  source?: string;
  reason?: string;
}

export interface CheckInput {
  /** A git commit. Left out: the working files are read. */
  revision?: string;
  /** The repository folder. Default: the current folder. */
  cwd?: string;
}

export const WORKING_FILES = 'working files';
const INDEX_FILE = 'app/src/templates/index.ts';
const PRIVACY_FILE = 'app/src/privacy.ts';
const GUIDES = ['README.md', '.kiro/steering/product.md'];

/** A source that could not be read. The check stops and reports it. */
class Unreadable extends Error {
  constructor(
    readonly source: string,
    readonly reason: string,
  ) {
    super(reason);
  }
}

type Reader = (path: string) => string;

const lf = (text: string): string => text.replace(/\r\n/g, '\n');

const workingReader =
  (cwd: string): Reader =>
  (path) => {
    try {
      return lf(readFileSync(resolve(cwd, path), 'utf8'));
    } catch (error) {
      throw new Unreadable(path, `cannot read the file: ${(error as NodeJS.ErrnoException).code ?? 'unknown error'}`);
    }
  };

/** `--no-lazy-fetch` is a git option: only history already on disk is read, nothing is fetched. */
const git = (cwd: string, args: string[]): string =>
  execFileSync('git', ['--no-lazy-fetch', ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 20 * 1_048_576,
    timeout: 20_000,
  });

const revisionReader = (cwd: string, revision: string): Reader => {
  if (revision === '' || revision.startsWith('-')) {
    throw new Unreadable(`revision ${revision}`, 'not a git commit name');
  }
  try {
    git(cwd, ['rev-parse', '--verify', '--quiet', `${revision}^{commit}`]);
  } catch {
    throw new Unreadable(`revision ${revision}`, 'this commit is not in the history on disk');
  }
  return (path) => {
    try {
      return lf(git(cwd, ['show', `${revision}:${path}`]));
    } catch {
      throw new Unreadable(path, `the file is not in revision ${revision}`);
    }
  };
};

const TITLE = /\btitle:\s*(?:'([^']*)'|"([^"]*)")/;
// The same lookup as core/tests/steering-forms.test.ts.
const TEMPLATES = /\btemplates\b[^=\n]*=\s*\[([^\]]*)\]/;

/** The titles of the templates registered in the templates array, each read from its file. */
const registeredTitles = (read: Reader): string[] => {
  const index = read(INDEX_FILE);
  const names = (TEMPLATES.exec(index)?.[1] ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name.length > 0);
  if (names.length === 0) throw new Unreadable(INDEX_FILE, 'the templates array was not found');
  const files = new Map<string, string>();
  for (const match of index.matchAll(/^import\s*\{\s*(\w+)\s*\}\s*from\s*'\.\/([^']+)\.js';/gm)) {
    files.set(match[1] as string, `app/src/templates/${match[2]}.ts`);
  }
  return names.map((name) => {
    const file = files.get(name);
    if (file === undefined) throw new Unreadable(INDEX_FILE, `no import line for the template ${name}`);
    const match = TITLE.exec(read(file));
    const title = match?.[1] ?? match?.[2];
    if (title === undefined || title === '') throw new Unreadable(file, 'no title found in the template file');
    return title;
  });
};

const normal = (name: string): string =>
  name
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:(?:or|and)\s+)?(?:(?:a|an|the)\s+)?/, '')
    .trim();

const pickerFindings = (file: string, text: string, titles: string[]): Finding[] => {
  const lines = text.split('\n');
  const at = lines.findIndex((line) => /\bpick a form\s*:/i.test(line));
  if (at < 0) throw new Unreadable(file, 'the "Pick a form" step was not found');
  const line = lines[at] as string;
  const after = line.slice(line.search(/\bpick a form\s*:/i)).replace(/^[^:]*:/, '');
  const listed = (after.split(/\.(?:\s|$)/)[0] ?? '').split(',').map((item) => item.trim()).filter((item) => item !== '');
  const wanted = new Set(titles.map(normal));
  const found = new Set(listed.map(normal));
  const findings: Finding[] = [];
  for (const title of titles) {
    if (!found.has(normal(title))) {
      findings.push({
        file,
        line: at + 1,
        expected: `the picker line lists "${title}"`,
        actual: `"${title}" is not on the picker line: ${line.trim()}`,
      });
    }
  }
  for (const item of listed) {
    if (!wanted.has(normal(item))) {
      findings.push({
        file,
        line: at + 1,
        expected: 'the picker line lists only registered forms',
        actual: `the picker line lists "${item.replace(/^(?:or|and)\s+/i, '')}", which is not a registered form`,
      });
    }
  }
  return findings;
};

const NUMBER_WORDS = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty',
];

const countFindings = (text: string, formCount: number): Finding[] => {
  const lines = text.split('\n');
  const at = lines.findIndex((line) => /one of the \w+ forms/i.test(line));
  if (at < 0) throw new Unreadable(PRIVACY_FILE, 'the sentence "one of the ... forms" was not found');
  const word = (/one of the (\w+) forms/i.exec(lines[at] as string)?.[1] ?? '').toLowerCase();
  const stated = /^\d+$/.test(word) ? Number(word) : NUMBER_WORDS.indexOf(word);
  if (stated < 0) throw new Unreadable(PRIVACY_FILE, `"${word}" is not a number word or digits`);
  if (stated === formCount) return [];
  const say = (n: number): string => NUMBER_WORDS[n] ?? String(n);
  return [
    {
      file: PRIVACY_FILE,
      line: at + 1,
      expected: `one of the ${say(formCount)} forms`,
      actual: `one of the ${word} forms`,
    },
  ];
};

export const checkFormGuides = (input: CheckInput = {}): FormGuideReport => {
  const cwd = input.cwd ?? process.cwd();
  const revision = input.revision ?? WORKING_FILES;
  let formCount: number | null = null;
  try {
    const read = input.revision === undefined ? workingReader(cwd) : revisionReader(cwd, input.revision);
    const titles = registeredTitles(read);
    formCount = titles.length;
    const findings = [
      ...GUIDES.flatMap((file) => pickerFindings(file, read(file), titles)),
      ...countFindings(read(PRIVACY_FILE), titles.length),
    ];
    return { revision, formCount, status: findings.length === 0 ? 'match' : 'mismatch', findings };
  } catch (error) {
    if (error instanceof Unreadable) {
      return { revision, formCount, status: 'unreadable', findings: [], source: error.source, reason: error.reason };
    }
    throw error;
  }
};
