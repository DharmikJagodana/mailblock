/**
 * The mailblocks MCP server. Every design operation from the core registry
 * is a tool that works on a saved draft, plus tools to render, check email
 * client support, read and write content, and manage versioned components,
 * templates and themes in a store.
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
import {
  findComponentUsages,
  findThemeUsages,
  getComponentAt,
  getTemplateAt,
  getThemeAt,
  loadTheme,
  publishTheme,
  saveRowsAsComponent,
  saveTemplate,
  tagComponentVersion,
  tagTemplateVersion,
  tagThemeVersion,
} from '@mailblock/core/library';
import { checkDesign } from '@mailblock/core/quality';
import { renderJson } from '@mailblock/core/render/node';
import { RenderRequestSchema } from '@mailblock/core/render';
import { normalizeDesign, validateDesign, type EmailDesign } from '@mailblock/core/schema';
import { BASE_THEME, ThemeContentSchema } from '@mailblock/core/theme';
import { checkId, type FileLibrary } from './fileStore';
import { GUIDE, PROMPTS } from './prompts';

export const SERVER_NAME = 'mailblocks';
export const SERVER_VERSION = '0.2.0';

interface Tool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean };
  run: (input: any) => Promise<unknown>;
}

const json = (schema: z.ZodType) => z.toJSONSchema(schema, { unrepresentable: 'any' }) as Record<string, unknown>;
const draftIdSchema = z.string().describe('Id of the draft to work on (see list_drafts / create_design)');
const spec = z.union([z.number().int().positive(), z.string()]).describe('"latest", a version number, "v3" or a tag such as "stable"');

/** Summary returned after every change, so the AI sees the new structure without the whole JSON. */
function summary(draftId: string, design: EmailDesign, extra: Record<string, unknown> = {}) {
  return { draftId, ...extra, outline: getOutline(design) };
}

/** Runs one change at a time, so two clients saving the same template can't both get version 3. */
export type WriteLock = <T>(fn: () => Promise<T>) => Promise<T>;

export function createWriteLock(): WriteLock {
  let tail: Promise<unknown> = Promise.resolve();
  return (fn) => {
    const run = tail.then(fn, fn);
    tail = run.catch(() => undefined);
    return run;
  };
}

export interface MailblocksServerOptions {
  /** Share one lock between servers that use the same store (the HTTP mode does). */
  lock?: WriteLock;
}

export function createMailblocksServer(store: FileLibrary, options: MailblocksServerOptions = {}): Server {
  const lock = options.lock ?? createWriteLock();
  const loadDraft = async (id: string) => {
    const d = await store.getDraft(checkId(id, 'draftId'));
    if (!d) throw new MailblocksError('not_found', `No draft "${id}". Use list_drafts, create_design or open_template.`);
    return d;
  };

  const tools: Tool[] = [];

  // ---- every registry operation, on a draft ----
  for (const op of OPERATIONS) {
    const base = json(op.input);
    if (op.name === 'create_design') {
      tools.push({
        name: 'create_design',
        description: 'Start a new email design and save it as a draft. Returns the draftId to use with every other design tool.',
        inputSchema: {
          ...base,
          properties: { draftId: { type: 'string', description: 'Id for the new draft (letters, digits, - _ .)' }, name: { type: 'string', description: 'A name for the draft' }, ...((base.properties as object) ?? {}) },
          required: ['draftId'],
        },
        run: async ({ draftId, name, ...input }) => {
          checkId(draftId, 'draftId');
          if (await store.getDraft(draftId)) throw new MailblocksError('invalid_input', `Draft "${draftId}" already exists.`);
          const r = runOperation('create_design', null, input);
          if (!r.ok) throw new MailblocksError(r.error.code as never, r.error.message);
          const design = (r.result as { design: EmailDesign }).design;
          await store.saveDraft(draftId, design, name);
          return summary(draftId, design);
        },
      });
      continue;
    }
    if (op.noDesign) {
      tools.push({ name: op.name, description: op.description, inputSchema: base, annotations: { readOnlyHint: !!op.readOnly }, run: async (input) => unwrap(runOperation(op.name, null, input)) });
      continue;
    }
    tools.push({
      name: op.name,
      description: `${op.description}${op.readOnly ? '' : ' Saves the draft.'}`,
      inputSchema: { ...base, properties: { draftId: { type: 'string', description: 'Id of the draft' }, ...((base.properties as object) ?? {}) }, required: ['draftId', ...((base.required as string[]) ?? [])] },
      annotations: { readOnlyHint: !!op.readOnly },
      run: async ({ draftId, ...input }) => {
        const d = await loadDraft(draftId);
        const result = unwrap(runOperation(op.name, d.design, input));
        if (op.readOnly) return result;
        const r = result as { design: EmailDesign; id?: string; warnings?: unknown };
        await store.saveDraft(draftId, r.design);
        return summary(draftId, r.design, { ...(r.id ? { id: r.id } : {}), ...(r.warnings ? { warnings: r.warnings } : {}) });
      },
    });
  }

  // ---- drafts ----
  tools.push(
    {
      name: 'list_drafts',
      description: 'List saved drafts (designs being worked on).',
      inputSchema: json(z.strictObject({})),
      annotations: { readOnlyHint: true },
      run: () => store.listDrafts(),
    },
    {
      name: 'get_design',
      description: 'The full design JSON of a draft (large; prefer get_outline for structure).',
      inputSchema: json(z.strictObject({ draftId: draftIdSchema })),
      annotations: { readOnlyHint: true },
      run: async ({ draftId }) => (await loadDraft(draftId)).design,
    },
    {
      name: 'import_design',
      description: 'Save a design JSON (e.g. exported from the editor) as a draft, after checking it.',
      inputSchema: json(z.strictObject({ draftId: draftIdSchema, name: z.string().optional(), design: z.record(z.string(), z.unknown()) })),
      run: async ({ draftId, name, design }) => {
        const v = validateDesign(design);
        if (!v.ok) throw new MailblocksError('invalid_input', v.issues.map((i) => `${i.path}: ${i.message}`).join('; '));
        const d = normalizeDesign(design).design;
        await store.saveDraft(checkId(draftId, 'draftId'), d, name);
        return summary(draftId, d);
      },
    },
    {
      name: 'apply_operations',
      description: 'Run several design operations on a draft in order, all or nothing. Steps are { op, input }; "$1", "$2" in an input stand for ids created by earlier steps.',
      inputSchema: json(z.strictObject({ draftId: draftIdSchema, steps: z.array(z.strictObject({ op: z.string(), input: z.record(z.string(), z.unknown()).optional() })).min(1) })),
      run: async ({ draftId, steps }) => {
        const d = await loadDraft(draftId);
        const r = applyOperations(d.design, steps);
        if (!r.ok) throw new MailblocksError(r.error.code as never, `Step ${r.step} (${steps[r.step - 1].op}): ${r.error.message}`);
        await store.saveDraft(draftId, r.design);
        return summary(draftId, r.design, { ids: r.ids });
      },
    }
  );

  // ---- render and checks ----
  tools.push(
    {
      name: 'render_email',
      description:
        'Render a draft or a stored template to email HTML with plain JSON data. Pass recipient { locale, languages, timezone, currency } to render for one person (languages: their list best first, or an Accept-Language header): their language version and their date, number and currency formats. Returns language and locale used, subject, preheader, size, versions used, client support summary, warnings and (unless includeHtml is false) the HTML and plain text.',
      inputSchema: json(
        RenderRequestSchema.omit({ design: true }).extend({
          draftId: z.string().optional().describe('Render this draft; or give template'),
          includeHtml: z.boolean().optional().describe('Return the HTML (default true)'),
        })
      ),
      annotations: { readOnlyHint: true },
      run: async ({ draftId, includeHtml = true, ...req }) => {
        const request = draftId ? { ...req, design: (await loadDraft(draftId)).design } : req;
        const r = await renderJson(request, { templates: store, components: store, themes: store });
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
      description: 'Check a draft before sending: accessibility and quality (alt text, contrast, links, heading order, merge tags, size) and what Outlook, Gmail, Apple Mail, Yahoo and Samsung Email would drop or change.',
      inputSchema: json(z.strictObject({ draftId: draftIdSchema, data: z.record(z.string(), z.unknown()).optional().describe('Plain JSON data to render with') })),
      annotations: { readOnlyHint: true },
      run: async ({ draftId, data }) => {
        const d = await loadDraft(draftId);
        const r = await renderJson({ design: d.design, data, output: { text: false } }, { templates: store, components: store, themes: store });
        return { quality: checkDesign(d.design, { html: r.html }), clients: checkClientSupport(r.html, d.design), sizeKb: r.sizeKb, warnings: r.warnings };
      },
    }
  );

  // ---- components ----
  tools.push(
    { name: 'list_components', description: 'List central components with their latest version and tags.', inputSchema: json(z.strictObject({})), annotations: { readOnlyHint: true }, run: () => store.listComponents() },
    {
      name: 'get_component',
      description: 'A component\'s versions and tags, and its content (rows and slots) at a version.',
      inputSchema: json(z.strictObject({ componentId: z.string(), version: spec.optional() })),
      annotations: { readOnlyHint: true },
      run: async ({ componentId, version }) => ({ info: await store.getComponent(componentId), versions: await store.listComponentVersions(componentId), content: await getComponentAt(store, componentId, version ?? 'latest') }),
    },
    {
      name: 'save_rows_as_component',
      description: 'Save rows of a draft (next to each other) as a new component or a new version of one. slots mark what templates may change ({ id, label, blockId, prop }). With link, the rows become a linked component row in the draft.',
      inputSchema: json(
        z.strictObject({
          draftId: draftIdSchema,
          rowIds: z.array(z.string()).min(1),
          componentId: z.string(),
          name: z.string().optional().describe('Required for a new component'),
          note: z.string().optional(),
          slots: z.array(z.strictObject({ id: z.string(), label: z.string(), blockId: z.string(), prop: z.string() })).optional(),
          link: z.boolean().optional(),
          linkVersion: spec.optional(),
        })
      ),
      run: async ({ draftId, componentId, ...input }) => {
        const d = await loadDraft(draftId);
        const r = await saveRowsAsComponent(store, d.design, { ...input, componentId: checkId(componentId, 'componentId') });
        if (input.link) await store.saveDraft(draftId, r.design);
        return { componentId, version: r.version.version, ...(r.rowId ? { linkedRowId: r.rowId } : {}) };
      },
    },
    {
      name: 'tag_component',
      description: 'Point a tag ("stable", "black-friday") at a component version, or remove it with version null. Templates that follow the tag change with it.',
      inputSchema: json(z.strictObject({ componentId: z.string(), tag: z.string(), version: spec.nullable() })),
      run: async ({ componentId, tag, version }) => ({ componentId, tag, version: await tagComponentVersion(store, componentId, tag, version) }),
    },
    {
      name: 'find_component_usages',
      description: 'Which templates use a component, and which version each one gets.',
      inputSchema: json(z.strictObject({ componentId: z.string(), allVersions: z.boolean().optional() })),
      annotations: { readOnlyHint: true },
      run: ({ componentId, allVersions }) => findComponentUsages(store, store, componentId, { allVersions }),
    }
  );

  // ---- templates ----
  tools.push(
    { name: 'list_templates', description: 'List saved templates with their latest version and tags.', inputSchema: json(z.strictObject({})), annotations: { readOnlyHint: true }, run: () => store.listTemplates() },
    {
      name: 'list_template_versions',
      description: 'Versions of a template, newest first, with notes and tags.',
      inputSchema: json(z.strictObject({ templateId: z.string() })),
      annotations: { readOnlyHint: true },
      run: ({ templateId }) => store.listTemplateVersions(templateId),
    },
    {
      name: 'save_template',
      description: 'Save a draft as the next version of a template (a new template needs a name).',
      inputSchema: json(z.strictObject({ draftId: draftIdSchema, templateId: z.string(), name: z.string().optional(), note: z.string().optional() })),
      run: async ({ draftId, templateId, name, note }) => {
        const d = await loadDraft(draftId);
        const v = await saveTemplate(store, checkId(templateId, 'templateId'), d.design, { name, note });
        return { templateId, version: v.version };
      },
    },
    {
      name: 'open_template',
      description: 'Copy a template at a version into a draft to edit it.',
      inputSchema: json(z.strictObject({ templateId: z.string(), version: spec.optional(), draftId: z.string().optional().describe('Default: the template id') })),
      run: async ({ templateId, version, draftId }) => {
        const tv = await getTemplateAt(store, templateId, version ?? 'latest');
        const id = checkId(draftId ?? templateId, 'draftId');
        await store.saveDraft(id, tv.design, `${templateId} v${tv.version}`);
        return summary(id, tv.design, { templateVersion: tv.version });
      },
    },
    {
      name: 'tag_template',
      description: 'Point a tag at a template version ("live", "approved"), or remove it with version null.',
      inputSchema: json(z.strictObject({ templateId: z.string(), tag: z.string(), version: spec.nullable() })),
      run: async ({ templateId, tag, version }) => ({ templateId, tag, version: await tagTemplateVersion(store, templateId, tag, version) }),
    }
  );

  // ---- themes ----
  tools.push(
    { name: 'list_themes', description: 'List themes with their latest version and tags.', inputSchema: json(z.strictObject({})), annotations: { readOnlyHint: true }, run: () => store.listThemes() },
    {
      name: 'get_theme',
      description: 'A theme as stored at a version, plus the resolved result (all tokens, surfaces and variants after extends and the base theme). Use themeId "base" for the built-in base theme.',
      inputSchema: json(z.strictObject({ themeId: z.string(), version: spec.optional() })),
      annotations: { readOnlyHint: true },
      run: async ({ themeId, version }) => {
        if (themeId === 'base') return { stored: BASE_THEME };
        const v = await getThemeAt(store, themeId, version ?? 'latest');
        const resolved = await loadTheme(store, { themeId, version: version ?? 'latest' });
        return { version: v.version, stored: v.theme, resolved: { tokens: resolved.tokens, surfaces: resolved.surfaces, variants: Object.fromEntries(Object.entries(resolved.elements).map(([k, v]) => [k, Object.keys(v)])), dark: resolved.dark, sources: resolved.sources } };
      },
    },
    {
      name: 'publish_theme',
      description: 'Save theme JSON as a new version (a new theme needs a name). Only give what differs from the base theme or the theme it extends.',
      inputSchema: json(z.strictObject({ themeId: z.string(), theme: ThemeContentSchema, name: z.string().optional(), note: z.string().optional() })),
      run: async ({ themeId, theme, name, note }) => {
        const v = await publishTheme(store, checkId(themeId, 'themeId'), theme, { name, note });
        return { themeId, version: v.version };
      },
    },
    {
      name: 'tag_theme',
      description: 'Point a tag ("stable") at a theme version, or remove it with version null. Templates that follow the tag restyle with it.',
      inputSchema: json(z.strictObject({ themeId: z.string(), tag: z.string(), version: spec.nullable() })),
      run: async ({ themeId, tag, version }) => ({ themeId, tag, version: await tagThemeVersion(store, themeId, tag, version) }),
    },
    {
      name: 'find_theme_usages',
      description: 'Which templates use a theme and which version each gets.',
      inputSchema: json(z.strictObject({ themeId: z.string(), allVersions: z.boolean().optional() })),
      annotations: { readOnlyHint: true },
      run: ({ themeId, allVersions }) => findThemeUsages(store, store, themeId, { allVersions }),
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
      const args = req.params.arguments ?? {};
      const result = t.annotations?.readOnlyHint ? await t.run(args) : await lock(() => t.run(args));
      return { content: [{ type: 'text', text: typeof result === 'string' ? result : JSON.stringify(result, null, 2) }], ...(result && typeof result === 'object' && !Array.isArray(result) ? { structuredContent: result as Record<string, unknown> } : {}) };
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
    resources: [{ uri: 'mailblocks://guide', name: 'mailblocks guide', description: 'How designs, blocks, themes, components and content work, for an AI designing emails.', mimeType: 'text/markdown' }],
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
