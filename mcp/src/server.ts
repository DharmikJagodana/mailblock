/**
 * The mailblocks MCP server. Stateless: it stores nothing. Every design
 * operation from the core registry is a tool that takes the design JSON and
 * returns the changed design, plus tools to render, check email client
 * support, and read and write content. Saving designs, templates, versions,
 * components and themes is up to the app or assistant that calls it.
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { applyOperations, contentFields, getOutline, MailblocksError, OPERATIONS, OPERATIONS_BY_NAME, runOperation } from '@mailblock/core/api';
import { checkClientSupport } from '@mailblock/core/compat';
import { checkDesign } from '@mailblock/core/quality';
import { renderJson } from '@mailblock/core/render/node';
import { RenderRequestSchema } from '@mailblock/core/render';
import { normalizeDesign, validateDesign, type EmailDesign } from '@mailblock/core/schema';
import { BASE_THEME } from '@mailblock/core/theme';
import { GUIDE, PROMPTS } from './prompts';

export const SERVER_NAME = 'mailblocks';
export const SERVER_VERSION = '0.2.1';

interface Tool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean };
  run: (input: any) => Promise<unknown>;
}

const json = (schema: z.ZodType) => z.toJSONSchema(schema, { unrepresentable: 'any' }) as Record<string, unknown>;
const designProp = { type: 'object', description: 'The design JSON to work on (from create_design or a previous tool result)' };
const designSchema = z.record(z.string(), z.unknown()).describe('The design JSON to work on');

/** The design as given, checked and brought to the current schema version. */
function readDesign(design: unknown): EmailDesign {
  if (!design || typeof design !== 'object') throw new MailblocksError('invalid_input', 'Give the design JSON.');
  const v = validateDesign(design);
  if (!v.ok) throw new MailblocksError('invalid_input', v.issues.map((i) => `${i.path}: ${i.message}`).join('; '));
  return normalizeDesign(design).design;
}

/** What every change returns: the new design, to pass to the next call, and its outline with ids. */
function result(design: EmailDesign, extra: Record<string, unknown> = {}) {
  return { ...extra, outline: getOutline(design), design };
}

export function createMailblocksServer(): Server {
  const tools: Tool[] = [];

  // ---- every registry operation, on the design passed in ----
  for (const op of OPERATIONS) {
    const base = json(op.input);
    if (op.name === 'create_design' || op.noDesign) {
      tools.push({
        name: op.name,
        description: op.name === 'create_design' ? `${op.description} Returns the design JSON to pass to every other design tool.` : op.description,
        inputSchema: base,
        annotations: { readOnlyHint: !!op.readOnly || op.name === 'create_design' },
        run: async (input) => {
          const r = unwrap(runOperation(op.name, null, input));
          return op.name === 'create_design' ? result((r as { design: EmailDesign }).design) : r;
        },
      });
      continue;
    }
    tools.push({
      name: op.name,
      description: `${op.description}${op.readOnly ? '' : ' Returns the changed design.'}`,
      inputSchema: { ...base, properties: { design: designProp, ...((base.properties as object) ?? {}) }, required: ['design', ...((base.required as string[]) ?? [])] },
      annotations: { readOnlyHint: true },
      run: async ({ design, ...input }) => {
        const out = unwrap(runOperation(op.name, readDesign(design), input));
        if (op.readOnly) return out;
        const r = out as { design: EmailDesign; id?: string; warnings?: unknown };
        return result(r.design, { ...(r.id ? { id: r.id } : {}), ...(r.warnings ? { warnings: r.warnings } : {}) });
      },
    });
  }

  tools.push(
    {
      name: 'import_design',
      description: 'Check a design JSON (e.g. exported from the editor) and bring it to the current schema version.',
      inputSchema: json(z.strictObject({ design: designSchema })),
      annotations: { readOnlyHint: true },
      run: async ({ design }) => result(readDesign(design)),
    },
    {
      name: 'apply_operations',
      description: 'Run several design operations on a design in order, all or nothing. Steps are { op, input }; "$1", "$2" in an input stand for ids created by earlier steps. Returns the changed design.',
      inputSchema: json(z.strictObject({ design: designSchema, steps: z.array(z.strictObject({ op: z.string(), input: z.record(z.string(), z.unknown()).optional() })).min(1) })),
      annotations: { readOnlyHint: true },
      run: async ({ design, steps }) => {
        const r = applyOperations(readDesign(design), steps);
        if (!r.ok) throw new MailblocksError(r.error.code as never, `Step ${r.step} (${steps[r.step - 1].op}): ${r.error.message}`);
        return result(r.design, { ids: r.ids });
      },
    },
    {
      name: 'render_email',
      description:
        'Render a design to email HTML with plain JSON data. Pass theme as theme JSON to style it. Pass recipient { locale, languages, timezone, currency } to render for one person (languages: their list best first, or an Accept-Language header): their language version and their date, number and currency formats. Returns language and locale used, subject, preheader, size, client support summary, warnings and (unless includeHtml is false) the HTML and plain text.',
      inputSchema: json(RenderRequestSchema.extend({ includeHtml: z.boolean().optional().describe('Return the HTML (default true)') })),
      annotations: { readOnlyHint: true },
      run: async ({ includeHtml = true, design, ...req }) => {
        const r = await renderJson({ ...req, design: readDesign(design) });
        const { html, text, compatibility, ...rest } = r;
        return {
          ...rest,
          clientIssues: compatibility?.issues.map((i) => `${i.level}: ${i.feature} — ${i.message} (${i.clients.join(', ')})`) ?? [],
          ...(includeHtml ? { html, text } : {}),
        };
      },
    },
    {
      name: 'check_email',
      description: 'Check a design before sending: accessibility and quality (alt text, contrast, links, heading order, merge tags, size) and what Outlook, Gmail, Apple Mail, Yahoo and Samsung Email would drop or change.',
      inputSchema: json(z.strictObject({ design: designSchema, data: z.record(z.string(), z.unknown()).optional().describe('Plain JSON data to render with') })),
      annotations: { readOnlyHint: true },
      run: async ({ design, data }) => {
        const d = readDesign(design);
        const r = await renderJson({ design: d, data, output: { text: false } });
        return { quality: checkDesign(d, { html: r.html }), clients: checkClientSupport(r.html, d), sizeKb: r.sizeKb, warnings: r.warnings };
      },
    },
    {
      name: 'get_base_theme',
      description: 'The built-in base theme: every token, surface and variant a theme can change.',
      inputSchema: json(z.strictObject({})),
      annotations: { readOnlyHint: true },
      run: async () => ({ theme: BASE_THEME }),
    }
  );

  const byName = new Map(tools.map((t) => [t.name, t]));

  const server = new Server({ name: SERVER_NAME, version: SERVER_VERSION }, { capabilities: { tools: {}, prompts: {}, resources: {} }, instructions: GUIDE.split('\n\n')[0] });

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: { type: 'object', ...t.inputSchema }, ...(t.annotations ? { annotations: t.annotations } : {}) })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const t = byName.get(req.params.name);
    if (!t) return { isError: true, content: [{ type: 'text', text: `Unknown tool "${req.params.name}".` }] };
    try {
      const out = await t.run(req.params.arguments ?? {});
      return { content: [{ type: 'text', text: typeof out === 'string' ? out : JSON.stringify(out, null, 2) }], ...(out && typeof out === 'object' && !Array.isArray(out) ? { structuredContent: out as Record<string, unknown> } : {}) };
    } catch (e) {
      const code = e instanceof MailblocksError ? e.code : e instanceof z.ZodError ? 'invalid_input' : 'error';
      const message = e instanceof z.ZodError ? e.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ') : e instanceof Error ? e.message : String(e);
      return { isError: true, content: [{ type: 'text', text: `${code}: ${message}` }] };
    }
  });

  server.setRequestHandler(ListPromptsRequestSchema, async () => ({
    prompts: PROMPTS.map((p) => ({ name: p.name, description: p.description, arguments: p.arguments })),
  }));
  server.setRequestHandler(GetPromptRequestSchema, async (req) => {
    const p = PROMPTS.find((x) => x.name === req.params.name);
    if (!p) throw new Error(`Unknown prompt "${req.params.name}".`);
    for (const a of p.arguments) if (a.required && !req.params.arguments?.[a.name]) throw new Error(`Prompt ${p.name} needs "${a.name}".`);
    return { description: p.description, messages: [{ role: 'user', content: { type: 'text', text: p.build(req.params.arguments ?? {}) } }] };
  });

  server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: [{ uri: 'mailblocks://guide', name: 'mailblocks guide', description: 'How designs, blocks, themes and content work, for an AI designing emails.', mimeType: 'text/markdown' }],
  }));
  server.setRequestHandler(ReadResourceRequestSchema, async (req) => {
    if (req.params.uri !== 'mailblocks://guide') throw new Error(`Unknown resource ${req.params.uri}`);
    return { contents: [{ uri: req.params.uri, mimeType: 'text/markdown', text: GUIDE }] };
  });

  return server;
}

function unwrap(r: ReturnType<typeof runOperation>): unknown {
  if (!r.ok) throw new MailblocksError(r.error.code as never, r.error.message);
  return r.result;
}

/** Names of all tools, for docs and tests. */
export const TOOL_GROUPS = { operations: OPERATIONS.map((o) => o.name), byName: OPERATIONS_BY_NAME, contentFields };
