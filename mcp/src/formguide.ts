import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { checkFormGuides } from './formguide-check.js';

const TOOLS = [
  {
    name: 'check_form_guides',
    description:
      'Check the form list in the "Pick a form" step of README.md and .kiro/steering/product.md, and the form count in app/src/privacy.ts, against the templates registered in app/src/templates/index.ts. Returns the form count, a status (match, mismatch or unreadable) and each finding with file, line, expected and actual. Reads the working files, or one saved git version when revision is given. Changes nothing.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        revision: {
          type: 'string',
          description: 'Optional. A git commit to read. Left out: the working files of the repository are read.',
        },
      },
    },
  },
];

type Reply =
  | { ok: true; value: unknown }
  | { ok: false; error: { code: 'bad_args' | 'unknown_tool' | 'internal_error'; message: string } };

const reply = (result: Reply) =>
  result.ok
    ? { content: [{ type: 'text' as const, text: JSON.stringify(result.value) }] }
    : { isError: true, content: [{ type: 'text' as const, text: JSON.stringify({ error: result.error }) }] };

const server = new Server({ name: 'formguide', version: '0.1.0' }, { capabilities: { tools: {} } });

server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, (request) => {
  const { name, arguments: args } = request.params;
  try {
    if (name !== 'check_form_guides') {
      return reply({ ok: false, error: { code: 'unknown_tool', message: `unknown tool: ${name}` } });
    }
    const input = args ?? {};
    if (typeof input !== 'object' || Array.isArray(input)) {
      return reply({ ok: false, error: { code: 'bad_args', message: 'arguments must be an object' } });
    }
    const revision = (input as Record<string, unknown>).revision;
    if (revision !== undefined && (typeof revision !== 'string' || revision === '')) {
      return reply({ ok: false, error: { code: 'bad_args', message: 'revision must be a non-empty text' } });
    }
    return reply({ ok: true, value: checkFormGuides(revision === undefined ? {} : { revision }) });
  } catch (error) {
    // Standard output carries only MCP messages, so the stack goes to standard error.
    console.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
    return reply({ ok: false, error: { code: 'internal_error', message: 'the tool failed, see standard error' } });
  }
});

await server.connect(new StdioServerTransport());
