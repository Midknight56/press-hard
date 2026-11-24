import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterAll, describe, expect, it } from 'vitest';

// Requirements of the form-guide-check power. Every fixture is a temporary git repository.
// This repository is only read: the two real revision tests use git show and change nothing.

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const POWER = join(REPO, 'power', 'form-guide-check');
const SERVER = join(REPO, 'mcp', 'dist', 'formguide.js');

interface Finding {
  file: string;
  line: number;
  expected: string;
  actual: string;
}
interface Report {
  revision: string;
  formCount: number | null;
  status: 'match' | 'mismatch' | 'unreadable';
  findings: Finding[];
  source?: string;
  reason?: string;
}
type CheckFormGuides = (input: { revision?: string; cwd?: string }) => Report;

// The module is loaded by a computed path so that a missing module fails the rows that need it
// and not the whole file.
const modulePath = '../src/formguide-check.ts';
const check = async (input: { revision?: string; cwd: string }): Promise<Report> => {
  const mod = (await import(/* @vite-ignore */ modulePath)) as { checkFormGuides: CheckFormGuides };
  return mod.checkFormGuides(input);
};

const temps: string[] = [];
afterAll(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});
const tempDir = (label: string): string => {
  const dir = mkdtempSync(join(tmpdir(), `${label}-`));
  temps.push(dir);
  return dir;
};

const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

const put = (root: string, path: string, text: string): void => {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, text, 'utf8');
};

interface Form {
  name: string;
  file: string;
  title: string;
}
const FIVE: Form[] = [
  { name: 'rentalReturn', file: 'rental-return', title: 'Rental return' },
  { name: 'keyHandover', file: 'key-handover', title: 'Key handover' },
  { name: 'soldAsSeen', file: 'sold-as-seen', title: 'Item sold as seen' },
  { name: 'toolLoan', file: 'tool-loan', title: 'Tool loan' },
  { name: 'blank', file: 'blank', title: 'Blank form' },
];
const SIXTH: Form = { name: 'vehicleCheck', file: 'vehicle-check', title: 'Vehicle check' };

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];

const indexText = (forms: Form[]): string =>
  [
    "import type { HandoverRecord } from 'core';",
    ...forms.map((f) => `import { ${f.name} } from './${f.file}.js';`),
    "import type { Template } from './types.js';",
    '',
    `export const templates: Template[] = [${forms.map((f) => f.name).join(', ')}];`,
    '',
  ].join('\n');

const pickerNames = (forms: Form[], without: string[] = [], extra: string[] = []): string => {
  const names = [...forms.filter((f) => !without.includes(f.title)).map((f) => f.title.toLowerCase()), ...extra];
  const last = names.pop();
  return `${names.join(', ')}, or a ${last}`.replace('a blank form', 'a blank form');
};

const guideText = (title: string, picker: string, forms: Form[]): string =>
  [
    `# ${title}`,
    '',
    'Some words about the flow. The Tool loan form and the others are all described below.',
    `1. Pick a form: ${picker}.`,
    '2. Fill it.',
    `Mentioned again: ${forms.map((f) => f.title).join(', ')}.`,
    '',
  ].join('\n');

const PICKER_LINE = 4;

const privacyText = (word: string): string =>
  [
    "import { BEACON_EVENTS } from './beacon.js';",
    '',
    'export const text = [',
    `  '<p>The template field holds the id of one of the ${word} forms, or other.</p>',`,
    '];',
    '',
  ].join('\n');

interface Options {
  forms?: Form[];
  readme?: string;
  product?: string;
  privacy?: string;
}

const writeFixture = (root: string, options: Options = {}): void => {
  const forms = options.forms ?? FIVE;
  put(root, 'app/src/templates/index.ts', indexText(forms));
  for (const f of forms) put(root, `app/src/templates/${f.file}.ts`, `export const ${f.name} = {\n  id: '${f.file}',\n  title: '${f.title}',\n};\n`);
  put(root, 'README.md', options.readme ?? guideText('Readme', pickerNames(forms), forms));
  put(root, '.kiro/steering/product.md', options.product ?? guideText('Product', pickerNames(forms), forms));
  put(root, 'app/src/privacy.ts', options.privacy ?? privacyText(WORDS[forms.length] ?? String(forms.length)));
};

const commit = (root: string, message: string): string => {
  git(root, 'add', '-A');
  git(root, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-q', '-m', message);
  return git(root, 'rev-parse', 'HEAD').trim();
};

const makeRepo = (options: Options = {}, label = 'fg-repo'): string => {
  const root = tempDir(label);
  git(root, 'init', '-q');
  writeFixture(root, options);
  commit(root, 'first');
  return root;
};

describe('form-guide-check package', () => {
  const read = (path: string): string => readFileSync(join(POWER, path), 'utf8');

  it('has the plugin.json fields', () => {
    expect(JSON.parse(read('plugin.json'))).toEqual({
      $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
      name: 'form-guide-check',
      version: '0.1.0',
      description:
        'Check the Press Hard guides against the forms people can pick. Give the file and line for a missing form, an extra form, or a wrong count.',
      author: { name: 'Press Hard' },
      keywords: ['form list', 'form guide check', 'missing form', 'privacy form count'],
      license: 'MIT',
    });
  });

  it('has the skill with the exact description line', () => {
    const lines = read('skills/check-form-guides/SKILL.md').replace(/\r\n/g, '\n').split('\n');
    expect(lines[0]).toBe('---');
    expect(lines).toContain('name: check-form-guides');
    expect(lines).toContain(
      'description: Check the form list and privacy count in the current Press Hard files or a saved version. Report each mismatch with its file and line.',
    );
    const body = lines.join('\n');
    expect(body).toContain('check_form_guides');
    expect(body).toContain('{}');
  });

  it('names only the formguide server in mcp.json', () => {
    const config = JSON.parse(read('mcp.json')) as {
      $schema: string;
      mcpServers: Record<string, { type: string; command: string; args: string[]; env: Record<string, string> }>;
    };
    expect(config.$schema).toBe('https://agent-plugins.org/schemas/1.0.0/mcp.schema.json');
    expect(Object.keys(config.mcpServers)).toEqual(['formguide']);
    const server = config.mcpServers.formguide;
    expect(server?.type).toBe('stdio');
    expect(server?.command).toBe('node');
    expect(server?.env).toEqual({ PRESS_HARD_REPO: '${PRESS_HARD_REPO}' });
    const launcher = (server?.args ?? []).join(' ');
    expect(launcher).toContain('PRESS_HARD_REPO');
    expect(launcher).toContain('formguide.js');
    expect(launcher).toContain('process.exit(1)');
  });
});

describe('form-guide-check server process', { timeout: 30000 }, () => {
  it('lists exactly one tool from an unrelated folder', async () => {
    const fixture = makeRepo();
    const elsewhere = tempDir('fg-elsewhere');
    const client = new Client({ name: 'form-guide-test', version: '0.1.0' });
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [SERVER],
        cwd: fixture,
        env: { ...(process.env as Record<string, string>), PRESS_HARD_REPO: fixture },
      }),
    );
    try {
      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name)).toEqual(['check_form_guides']);
      const ok = await client.callTool({ name: 'check_form_guides', arguments: {} });
      const content = ok.content as { type: string; text: string }[];
      const report = JSON.parse(content[0]?.text ?? '{}') as Report;
      expect(report).toMatchObject({ revision: 'working files', formCount: 5, status: 'match', findings: [] });
      const bad = await client.callTool({ name: 'check_form_guides', arguments: { revision: 5 } });
      expect(bad.isError).toBe(true);
      const unknown = await client.callTool({ name: 'verify_copy', arguments: {} });
      expect(unknown.isError).toBe(true);
    } finally {
      await client.close();
    }
    expect(existsSync(elsewhere)).toBe(true);
  });

  it('starts through the launcher of mcp.json from an unrelated folder', async () => {
    const config = JSON.parse(readFileSync(join(POWER, 'mcp.json'), 'utf8')) as {
      mcpServers: { formguide: { args: string[] } };
    };
    const args = config.mcpServers.formguide.args;
    const elsewhere = tempDir('fg-elsewhere');
    const env = { ...(process.env as Record<string, string>) };
    delete env.PRESS_HARD_REPO;
    const unset = (() => {
      try {
        execFileSync(process.execPath, args, { cwd: elsewhere, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
        return { status: 0, stderr: '' };
      } catch (error) {
        const failure = error as { status: number; stderr: string };
        return { status: failure.status, stderr: failure.stderr };
      }
    })();
    expect(unset.status).toBe(1);
    expect(unset.stderr.trim().split('\n')).toHaveLength(1);
    expect(unset.stderr).toContain('PRESS_HARD_REPO');

    const client = new Client({ name: 'form-guide-test', version: '0.1.0' });
    await client.connect(
      new StdioClientTransport({ command: process.execPath, args, cwd: elsewhere, env: { ...env, PRESS_HARD_REPO: REPO } }),
    );
    try {
      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name)).toEqual(['check_form_guides']);
    } finally {
      await client.close();
    }
  });
});

describe('form guide check', { timeout: 30000 }, () => {
  it('matches six forms when all three sources are updated, and ignores an unregistered file', async () => {
    const six = [...FIVE, SIXTH];
    const root = makeRepo({ forms: six });
    const report = await check({ cwd: root });
    expect(report).toEqual({ revision: 'working files', formCount: 6, status: 'match', findings: [] });

    const five = makeRepo();
    put(five, 'app/src/templates/vehicle-check.ts', "export const vehicleCheck = {\n  title: 'Vehicle check',\n};\n");
    expect(await check({ cwd: five })).toEqual({ revision: 'working files', formCount: 5, status: 'match', findings: [] });
  });

  for (const file of ['README.md', '.kiro/steering/product.md']) {
    it(`names ${file}, its picker line and the missing title`, async () => {
      const without = guideText('Guide', pickerNames(FIVE, ['Tool loan']), FIVE);
      const root = makeRepo(file === 'README.md' ? { readme: without } : { product: without });
      const report = await check({ cwd: root });
      expect(report.status).toBe('mismatch');
      expect(report.formCount).toBe(5);
      expect(report.findings).toHaveLength(1);
      const finding = report.findings[0] as Finding;
      expect(finding.file).toBe(file);
      expect(finding.line).toBe(PICKER_LINE);
      expect(finding.expected).toContain('Tool loan');
      expect(finding.actual).toContain('Tool loan');
    });

    it(`names an extra title on the picker line of ${file}`, async () => {
      const extra = guideText('Guide', pickerNames(FIVE, [], ['pawn ticket']), FIVE);
      const root = makeRepo(file === 'README.md' ? { readme: extra } : { product: extra });
      const report = await check({ cwd: root });
      expect(report.status).toBe('mismatch');
      expect(report.findings).toHaveLength(1);
      const finding = report.findings[0] as Finding;
      expect(finding.file).toBe(file);
      expect(finding.line).toBe(PICKER_LINE);
      expect(finding.actual).toContain('pawn ticket');
    });
  }

  it('allows the wording "or a blank form" and any letter case', async () => {
    const shouting = guideText('Guide', pickerNames(FIVE).toUpperCase(), FIVE);
    const root = makeRepo({ readme: shouting });
    expect((await check({ cwd: root })).status).toBe('match');
  });

  it('reports a privacy count of five when six forms are registered', async () => {
    const root = makeRepo({ forms: [...FIVE, SIXTH], privacy: privacyText('five') });
    const report = await check({ cwd: root });
    expect(report.status).toBe('mismatch');
    expect(report.formCount).toBe(6);
    expect(report.findings).toHaveLength(1);
    const finding = report.findings[0] as Finding;
    expect(finding.file).toBe('app/src/privacy.ts');
    expect(finding.line).toBe(4);
    expect(finding.expected).toContain('six');
    expect(finding.actual).toContain('five');
  });

  it('reads a count written in digits', async () => {
    const root = makeRepo({ privacy: privacyText('5') });
    expect((await check({ cwd: root })).status).toBe('match');
    const wrong = makeRepo({ privacy: privacyText('4') });
    expect((await check({ cwd: wrong })).findings[0]?.file).toBe('app/src/privacy.ts');
  });

  it('gives each saved version its own result and sees an uncommitted edit', async () => {
    const root = makeRepo();
    const first = git(root, 'rev-parse', 'HEAD').trim();
    writeFixture(root, { forms: [...FIVE, SIXTH] });
    const second = commit(root, 'second');
    expect(await check({ cwd: root, revision: first })).toEqual({ revision: first, formCount: 5, status: 'match', findings: [] });
    expect(await check({ cwd: root, revision: second })).toEqual({ revision: second, formCount: 6, status: 'match', findings: [] });

    put(root, '.kiro/steering/product.md', guideText('Product', pickerNames([...FIVE, SIXTH], ['Tool loan']), [...FIVE, SIXTH]));
    const working = await check({ cwd: root });
    expect(working.revision).toBe('working files');
    expect(working.status).toBe('mismatch');
    expect(working.findings.map((f) => f.file)).toEqual(['.kiro/steering/product.md']);
    expect((await check({ cwd: root, revision: second })).status).toBe('match');
    expect((await check({ cwd: root, revision: 'HEAD' })).status).toBe('match');
  });

  it('is unreadable when the picker sentence is missing', async () => {
    const root = makeRepo({ readme: '# Readme\n\nNothing about picking here.\n' });
    const report = await check({ cwd: root });
    expect(report.status).toBe('unreadable');
    expect(report.findings).toEqual([]);
    expect(report.source).toBe('README.md');
    expect(report.reason).toBeTruthy();
  });

  it('is unreadable when the count sentence or a source file is missing', async () => {
    const noCount = makeRepo({ privacy: "export const text = 'nothing here';\n" });
    const a = await check({ cwd: noCount });
    expect(a.status).toBe('unreadable');
    expect(a.source).toBe('app/src/privacy.ts');

    const noFile = makeRepo();
    rmSync(join(noFile, '.kiro/steering/product.md'));
    const b = await check({ cwd: noFile });
    expect(b.status).toBe('unreadable');
    expect(b.source).toBe('.kiro/steering/product.md');
    expect(b.findings).toEqual([]);

    const noTemplate = makeRepo();
    rmSync(join(noTemplate, 'app/src/templates/tool-loan.ts'));
    const c = await check({ cwd: noTemplate });
    expect(c.status).toBe('unreadable');
    expect(c.source).toBe('app/src/templates/tool-loan.ts');
  });

  it('is unreadable when a revision does not exist or lacks a source', async () => {
    const root = makeRepo();
    const missing = await check({ cwd: root, revision: 'deadbeefdeadbeefdeadbeef' });
    expect(missing.status).toBe('unreadable');
    expect(missing.revision).toBe('deadbeefdeadbeefdeadbeef');
    expect(missing.source).toContain('deadbeefdeadbeefdeadbeef');
    expect(missing.findings).toEqual([]);

    const option = await check({ cwd: root, revision: '--output=oops' });
    expect(option.status).toBe('unreadable');
    expect(existsSync(join(root, 'oops'))).toBe(false);

    const early = tempDir('fg-early');
    git(early, 'init', '-q');
    put(early, 'notes.txt', 'nothing\n');
    const base = commit(early, 'base');
    const lacking = await check({ cwd: early, revision: base });
    expect(lacking.status).toBe('unreadable');
    expect(lacking.source).toBe('app/src/templates/index.ts');
  });
});

describe('form guide check on this repository', { timeout: 30000 }, () => {
  const has = (revision: string): boolean => {
    try {
      git(REPO, '--no-lazy-fetch', 'cat-file', '-e', `${revision}^{commit}`);
      return true;
    } catch {
      return false;
    }
  };

  const tooLoan = has('c31dbf5');
  it.skipIf(!tooLoan)('finds Tool loan missing from product.md line 13 at c31dbf5', async () => {
    const report = await check({ cwd: REPO, revision: 'c31dbf5' });
    expect(report.formCount).toBe(5);
    expect(report.status).toBe('mismatch');
    expect(
      report.findings.some((f) => f.file === '.kiro/steering/product.md' && f.line === 13 && f.expected.includes('Tool loan')),
    ).toBe(true);
  });

  const good = has('c5daa57');
  it.skipIf(!good)('matches at c5daa57', async () => {
    const report = await check({ cwd: REPO, revision: 'c5daa57' });
    expect(report.formCount).toBe(5);
    expect(report.status).toBe('match');
    expect(report.findings).toEqual([]);
  });
});
