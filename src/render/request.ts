/**
 * JSON in, HTML out: one request shape for every caller (REST endpoint, queue
 * worker, MCP tool, CLI). The request names a design or a stored template,
 * plain JSON data, optional content changes and theme, and gets back the
 * finished HTML, plain text, subject and a report of versions and client
 * support.
 */
import { z } from 'zod';
import { setContent } from '../api/content';
import { localizeDesign } from '../api/translations';
import { MailblocksError } from '../api/functions';
import { validateData, type DataIssue } from '../data/contract';
import { checkClientSupport, CompatReport } from '../compat';
import { fromPlainData, isRenderData, PlainData } from '../data/plain';
import type { DataSchema, RenderData } from '../data/types';
import { getTemplateAt } from '../library/manage';
import type { ComponentSource, TemplateStore, ThemeSource } from '../library/types';
import { normalizeDesign } from '../schema/normalize';
import type { EmailDesign } from '../schema/types';
import { ThemeRefSchema, VersionSpecSchema } from '../schema/zod';
import { ThemeContentSchema } from '../theme/zod';
import type { ThemeContent } from '../theme/types';
import type { MjmlCompiler, RenderResult } from './render';
import { renderWith } from './render';
import { replaceTokensText, rootScope } from '../data/scope';
import type { CustomBlockRenderer } from './toMjml';

export const RenderRequestSchema = z
  .strictObject({
    design: z.unknown().optional().describe('A design JSON. Give this or template.'),
    template: z.strictObject({ id: z.string().min(1), version: VersionSpecSchema.optional() }).optional().describe('A stored template at "latest", a number, "v3" or a tag'),
    data: z
      .record(z.string(), z.unknown())
      .optional()
      .describe('Plain JSON: { item: { name, ...fields, children: [...] }, globals: { company: {...} }, locale, timezone }. Typed RenderData also works.'),
    dataSchema: z.unknown().optional().describe('Field types for plain data; without it types are guessed'),
    childrenKey: z.string().optional().describe('Field of item that holds child items, e.g. "lines"'),
    content: z.record(z.string(), z.unknown()).optional().describe('Content changes by key (see get_content_fields), applied before rendering'),
    theme: z.union([ThemeRefSchema, ThemeContentSchema]).optional().describe('Use this theme: a stored one ({ themeId, version }) or theme JSON'),
    subject: z.string().optional().describe('Subject line; merge tags allowed. Default: the design\'s subject'),
    lang: z.string().optional().describe('html lang attribute, e.g. "en", "de". Default: the language rendered, then data locale, else "en"'),
    language: z.string().optional().describe('Render this language version of the email (see list_languages), e.g. "de". Default: the main language'),
    checkData: z.enum(['off', 'warn', 'strict']).optional().describe('Check data against what the template needs: "warn" (default when data is given) lists problems in dataIssues; "strict" also fails the render on missing required values'),
    output: z
      .strictObject({
        text: z.boolean().optional().describe('Plain-text part (default true)'),
        mjml: z.boolean().optional().describe('Include the MJML source (default false)'),
        compatibility: z.boolean().optional().describe('Include the client support report (default true)'),
        compact: z.boolean().optional().describe('Strip whitespace (default true)'),
        templateLanguage: z.enum(['liquid', 'handlebars']).optional().describe('Write Liquid or Handlebars tags instead of filling data'),
      })
      .optional(),
  })
  .describe('Render an email');

export type RenderRequest = z.infer<typeof RenderRequestSchema>;

export interface RenderEnv {
  templates?: TemplateStore;
  components?: ComponentSource;
  themes?: ThemeSource;
  customBlocks?: Record<string, CustomBlockRenderer>;
  /** Merge tags your pipeline fills later (e.g. unsubscribe_url) when no data is given. */
  tokenPrefix?: string;
}

export interface RenderResponse {
  ok: boolean;
  subject: string;
  preheader: string;
  html: string;
  text?: string;
  mjml?: string;
  sizeKb: number;
  /** What went in: template version, component versions, theme versions. */
  versions: {
    template?: { id: string; version: number };
    components: RenderResult['components'];
    theme: RenderResult['theme'];
  };
  compatibility?: CompatReport;
  /** Content fields that were written, with any warnings about them. */
  contentWarnings: { key: string; message: string }[];
  /** Data checked against what the template needs (missing required values, wrong kinds of value). */
  dataIssues?: DataIssue[];
  warnings: string[];
  errors: string[];
}

/** Render a request with the given MJML compiler. Throws MailblocksError / ZodError on a bad request. */
export async function renderRequestWith(compile: MjmlCompiler, input: unknown, env: RenderEnv = {}): Promise<RenderResponse> {
  const req = RenderRequestSchema.parse(input);
  let design: EmailDesign;
  let template: RenderResponse['versions']['template'];
  if (req.design) design = normalizeDesign(req.design).design;
  else if (req.template) {
    if (!env.templates) throw new Error('A template was requested but no template store is configured.');
    const tv = await getTemplateAt(env.templates, req.template.id, req.template.version ?? 'latest');
    design = normalizeDesign(tv.design).design;
    template = { id: tv.templateId, version: tv.version };
  } else throw new Error('Give a design or a template.');

  if (req.language) {
    if (!design.translations?.[req.language] && req.language !== (design.body.lang || 'en')) throw new MailblocksError('not_found', `This email has no "${req.language}" version.`);
    design = localizeDesign(design, req.language);
  }
  let contentWarnings: RenderResponse['contentWarnings'] = [];
  if (req.content) {
    const r = setContent(design, { content: req.content });
    design = r.design;
    contentWarnings = r.warnings;
  }

  let theme: ThemeContent | undefined;
  if (req.theme && 'themeId' in req.theme) design = { ...design, theme: { ...req.theme, version: req.theme.version ?? 'latest' } };
  else if (req.theme) theme = req.theme as ThemeContent;

  let data: RenderData | null = null;
  if (req.data) data = isRenderData(req.data) ? (req.data as unknown as RenderData) : fromPlainData(req.data as unknown as PlainData, { schema: (req.dataSchema as DataSchema) ?? null, childrenKey: req.childrenKey });

  const checkMode = req.checkData ?? (data ? 'warn' : 'off');
  const dataIssues = checkMode !== 'off' && data ? validateData(design, data, { schema: (req.dataSchema as DataSchema) ?? null, tokenPrefix: env.tokenPrefix }).issues : undefined;
  const dataErrors = checkMode === 'strict' ? (dataIssues ?? []).filter((i) => i.level === 'error').map((i) => i.message) : [];
  const out = req.output ?? {};
  const result = await renderWith(compile, design, {
    data,
    lang: req.lang,
    subject: subjectOf(req.subject ?? (design.meta?.subject as string) ?? '', data),
    components: env.components,
    themes: env.themes,
    ...(theme ? { theme } : {}),
    customBlocks: env.customBlocks,
    tokenPrefix: env.tokenPrefix,
    compact: out.compact,
    templateLanguage: out.templateLanguage,
  });
  const subject = subjectOf(req.subject ?? (design.meta?.subject as string) ?? '', data);
  return {
    ok: result.errors.length === 0 && dataErrors.length === 0,
    subject,
    preheader: data ? replaceTokensText(design.body.preheader ?? '', rootScope(data)) : design.body.preheader ?? '',
    html: result.html,
    ...(out.text === false ? {} : { text: result.text }),
    ...(out.mjml ? { mjml: result.mjml } : {}),
    sizeKb: result.sizeKb,
    versions: { ...(template ? { template } : {}), components: result.components, theme: result.theme },
    ...(out.compatibility === false ? {} : { compatibility: checkClientSupport(result.html, design) }),
    contentWarnings,
    ...(dataIssues ? { dataIssues } : {}),
    warnings: result.warnings,
    errors: [...dataErrors, ...result.errors],
  };
}

function subjectOf(s: string, data: RenderData | null): string {
  return data ? replaceTokensText(s, rootScope(data)) : s;
}
