/**
 * One registry of every operation: its name, what it does, a Zod schema for
 * its input, and the function it runs. MCP tools, REST endpoints, CLI commands
 * and AI function calling are generated from this list, so they all call the
 * same functions and agree on the same inputs.
 */
import { z } from 'zod';
import type { EmailDesign } from '../schema/types';
import {
  BLOCK_TYPES,
  BlockPropsSchemas,
  BodyPropsSchema,
  ColumnPropsSchema,
  ConditionSchema,
  DeviceSchema,
  RepeatSpecSchema,
  RowPropsSchema,
  blockPropsJsonSchema,
  BlockTypeName,
} from '../schema/zod';
import * as fn from './functions';
import * as comp from './components';
import * as th from './theme';
import * as content from './content';
import * as tr from './translations';
import { contractJsonSchema, dataContract, setDataRequirements, validateData } from '../data/contract';
import { validateTheme } from '../theme/zod';
import { VersionSpecSchema } from '../schema/zod';

const id = (what: string) => z.string().min(1).describe(`Id of the ${what}`);
export const PositionSchema = z
  .union([z.number().int().min(0), z.enum(['start', 'end']), z.strictObject({ before: z.string() }), z.strictObject({ after: z.string() })])
  .describe('Where to put it: an index (0 = first), "start", "end" (default), { before: id } or { after: id }');

const vis = {
  condition: ConditionSchema.nullable().optional(),
  hideOn: DeviceSchema.nullable().optional(),
};

export const BlockInputSchema = z
  .strictObject({
    type: z.enum(BLOCK_TYPES as [BlockTypeName, ...BlockTypeName[]]),
    props: z.record(z.string(), z.unknown()).optional().describe('Only the props to change from the defaults; see describe_block for each type'),
    locked: z.boolean().optional(),
    variant: z.string().nullable().optional().describe('Theme variant, e.g. "outline" button, "h2" heading, "lead" text'),
    ...vis,
  })
  .describe('A block: its type and the props that differ from the defaults');

export const RowInputSchema = z
  .strictObject({
    columns: z.union([z.array(z.number().positive()).min(1).max(4), z.number().int().min(1).max(4)]).optional().describe('Column ratios such as [1,1] or [1,2], or a count'),
    blocks: z.array(z.array(BlockInputSchema)).optional().describe('Blocks per column, left to right'),
    props: RowPropsSchema.partial().optional(),
    name: z.string().optional(),
    repeat: RepeatSpecSchema.nullable().optional(),
    locked: z.boolean().optional(),
    variant: z.string().nullable().optional().describe('Theme row variant, e.g. "hero", "padded"'),
    surface: z.string().nullable().optional().describe('Theme surface: "muted", "inverse", "brand"...'),
    ...vis,
  })
  .describe('A row: its columns and their blocks');

export interface Operation<I = any> {
  name: string;
  description: string;
  input: z.ZodType<I>;
  /** True for reads that return data and leave the design alone. */
  readOnly?: boolean;
  /** Needs no design (e.g. creating one, describing a block type). */
  noDesign?: boolean;
  run: (design: EmailDesign, input: I) => unknown;
}

const op = <S extends z.ZodType>(o: { name: string; description: string; input: S; readOnly?: boolean; noDesign?: boolean; run: (d: EmailDesign, i: z.infer<S>) => unknown }): Operation => o as unknown as Operation;

export const OPERATIONS: Operation[] = [
  // design
  op({
    name: 'create_design',
    description: 'Start a new, empty email design, optionally with body settings and rows.',
    input: z.strictObject({ body: BodyPropsSchema.partial().optional(), rows: z.array(RowInputSchema).optional() }),
    noDesign: true,
    run: (_d, i) => fn.createDesign(i as never),
  }),
  op({ name: 'get_outline', description: 'A compact tree of the design: row, column and block ids, types and one-line summaries.', input: z.strictObject({}), readOnly: true, run: (d) => fn.getOutline(d) }),
  op({ name: 'update_body', description: 'Change email-wide settings: width, colours, font, preheader, dark mode, web fonts.', input: z.strictObject({ props: BodyPropsSchema.partial() }), run: (d, i) => fn.updateBody(d, i as never) }),
  op({
    name: 'list_block_types',
    description: 'All block types with a one-line description of each.',
    input: z.strictObject({}),
    readOnly: true,
    noDesign: true,
    run: () => BLOCK_TYPES.map((t) => ({ type: t, description: BlockPropsSchemas[t].description ?? '' })),
  }),
  op({
    name: 'describe_block',
    description: 'The props a block type accepts (JSON Schema) and its defaults.',
    input: z.strictObject({ type: z.enum(BLOCK_TYPES as [BlockTypeName, ...BlockTypeName[]]) }),
    readOnly: true,
    noDesign: true,
    run: (_d, i) => ({ type: i.type, props: blockPropsJsonSchema(i.type), defaults: fn.blockDefaults({ type: i.type as never }) }),
  }),

  // rows
  op({ name: 'get_row', description: 'One row in full.', input: z.strictObject({ rowId: id('row') }), readOnly: true, run: (d, i) => fn.getRow(d, i) }),
  op({ name: 'add_row', description: 'Add a row with its columns and blocks.', input: z.strictObject({ row: RowInputSchema.optional(), position: PositionSchema.optional() }), run: (d, i) => fn.addRow(d, i as never) }),
  op({ name: 'remove_row', description: 'Delete a row and everything in it.', input: z.strictObject({ rowId: id('row') }), run: (d, i) => fn.removeRow(d, i) }),
  op({ name: 'replace_row', description: 'Replace a row\'s columns and blocks; it keeps its id, place and group.', input: z.strictObject({ rowId: id('row'), row: RowInputSchema }), run: (d, i) => fn.replaceRow(d, i as never) }),
  op({
    name: 'update_row',
    description: 'Change a row\'s style, name, lock, repeat or visibility. Only the keys given change.',
    input: z.strictObject({ rowId: id('row'), props: RowPropsSchema.partial().optional(), name: z.string().optional(), repeat: RepeatSpecSchema.nullable().optional(), locked: z.boolean().optional(), ...vis }),
    run: (d, i) => fn.updateRow(d, i as never),
  }),
  op({ name: 'move_row', description: 'Move a row to another position.', input: z.strictObject({ rowId: id('row'), position: PositionSchema }), run: (d, i) => fn.moveRow(d, i) }),
  op({ name: 'duplicate_row', description: 'Copy a row with new ids, right after it unless a position is given.', input: z.strictObject({ rowId: id('row'), position: PositionSchema.optional() }), run: (d, i) => fn.duplicateRow(d, i) }),

  // columns
  op({ name: 'get_column', description: 'One column in full, with its row id and width.', input: z.strictObject({ columnId: id('column') }), readOnly: true, run: (d, i) => fn.getColumn(d, i) }),
  op({
    name: 'add_column',
    description: 'Add a column to a row (4 at most). width is its ratio against the other columns.',
    input: z.strictObject({ rowId: id('row'), width: z.number().positive().optional(), position: PositionSchema.optional(), props: ColumnPropsSchema.partial().optional(), blocks: z.array(BlockInputSchema).optional() }),
    run: (d, i) => fn.addColumn(d, i as never),
  }),
  op({ name: 'remove_column', description: 'Remove a column. keepBlocks moves its blocks into the neighbouring column.', input: z.strictObject({ columnId: id('column'), keepBlocks: z.boolean().optional() }), run: (d, i) => fn.removeColumn(d, i) }),
  op({
    name: 'update_column',
    description: 'Change a column\'s style and/or its width ratio.',
    input: z.strictObject({ columnId: id('column'), props: ColumnPropsSchema.partial().optional(), width: z.number().positive().optional() }),
    run: (d, i) => fn.updateColumn(d, i as never),
  }),
  op({ name: 'replace_column', description: 'Replace a column\'s blocks and style; it keeps its id and width.', input: z.strictObject({ columnId: id('column'), blocks: z.array(BlockInputSchema), props: ColumnPropsSchema.partial().optional() }), run: (d, i) => fn.replaceColumn(d, i as never) }),
  op({ name: 'set_column_widths', description: 'Set every column width of a row at once, e.g. [1,2].', input: z.strictObject({ rowId: id('row'), widths: z.array(z.number().positive()).min(1).max(4) }), run: (d, i) => fn.setColumnWidths(d, i) }),
  op({ name: 'move_column', description: 'Move a column within its row or into another row.', input: z.strictObject({ columnId: id('column'), rowId: z.string().optional(), position: PositionSchema }), run: (d, i) => fn.moveColumn(d, i) }),

  // blocks
  op({ name: 'get_block', description: 'One block in full, with its row and column ids.', input: z.strictObject({ blockId: id('block') }), readOnly: true, run: (d, i) => fn.getBlock(d, i) }),
  op({ name: 'list_blocks', description: 'Every block, optionally of one type, with where it sits.', input: z.strictObject({ type: z.enum(BLOCK_TYPES as [BlockTypeName, ...BlockTypeName[]]).optional() }), readOnly: true, run: (d, i) => fn.listBlocks(d, i as never) }),
  op({ name: 'add_block', description: 'Add a block to a column.', input: z.strictObject({ columnId: id('column'), block: BlockInputSchema, position: PositionSchema.optional() }), run: (d, i) => fn.addBlock(d, i as never) }),
  op({ name: 'remove_block', description: 'Delete a block.', input: z.strictObject({ blockId: id('block') }), run: (d, i) => fn.removeBlock(d, i) }),
  op({ name: 'replace_block', description: 'Swap a block for a new one of any type; it keeps its id and place.', input: z.strictObject({ blockId: id('block'), block: BlockInputSchema }), run: (d, i) => fn.replaceBlock(d, i as never) }),
  op({
    name: 'update_block',
    description: 'Change a block\'s props (merged with the current ones), visibility or lock.',
    input: z.strictObject({ blockId: id('block'), props: z.record(z.string(), z.unknown()).optional(), locked: z.boolean().optional(), ...vis }),
    run: (d, i) => fn.updateBlock(d, i as never),
  }),
  op({ name: 'move_block', description: 'Move a block within its column or into another column.', input: z.strictObject({ blockId: id('block'), columnId: z.string().optional(), position: PositionSchema }), run: (d, i) => fn.moveBlock(d, i) }),
  op({ name: 'duplicate_block', description: 'Copy a block with a new id.', input: z.strictObject({ blockId: id('block'), position: PositionSchema.optional() }), run: (d, i) => fn.duplicateBlock(d, i) }),

  // groups
  op({
    name: 'create_group',
    description: 'Group rows that sit next to each other so they repeat together, e.g. three rows per product.',
    input: z.strictObject({ rowIds: z.array(z.string()).min(1), name: z.string().optional(), repeat: RepeatSpecSchema.nullable().optional(), gap: z.number().min(0).optional(), ...vis }),
    run: (d, i) => fn.createGroup(d, i as never),
  }),
  op({
    name: 'update_group',
    description: 'Change a group\'s name, repeat, gap or visibility.',
    input: z.strictObject({ groupId: id('group'), name: z.string().optional(), repeat: RepeatSpecSchema.nullable().optional(), gap: z.number().min(0).optional(), ...vis }),
    run: (d, i) => fn.updateGroup(d, i as never),
  }),
  op({ name: 'ungroup', description: 'Dissolve a group; its rows stay.', input: z.strictObject({ groupId: id('group') }), run: (d, i) => fn.ungroup(d, i) }),
  op({ name: 'remove_group', description: 'Delete a group and all its rows.', input: z.strictObject({ groupId: id('group') }), run: (d, i) => fn.removeGroup(d, i) }),
  op({ name: 'set_row_group', description: 'Add a neighbouring row to a group, or take an end row out (groupId null).', input: z.strictObject({ rowId: id('row'), groupId: z.string().nullable() }), run: (d, i) => fn.setRowGroup(d, i) }),

  // linked components (loading and saving versions goes through your store)
  op({
    name: 'insert_component',
    description: 'Add a linked central component as a row. version: "latest" (default), a number, "v3" or a tag such as "stable".',
    input: z.strictObject({ componentId: z.string().min(1), version: VersionSpecSchema.optional(), overrides: z.record(z.string(), z.unknown()).optional(), position: PositionSchema.optional() }),
    run: (d, i) => comp.insertComponent(d, i as never),
  }),
  op({ name: 'set_component_version', description: 'Choose the version one linked row uses: "latest", a number, "v3" or a tag.', input: z.strictObject({ rowId: id('linked row'), version: VersionSpecSchema }), run: (d, i) => comp.setComponentVersion(d, i) }),
  op({
    name: 'set_component_version_everywhere',
    description: 'Choose the version for every linked row of one component in this template.',
    input: z.strictObject({ componentId: z.string().min(1), version: VersionSpecSchema }),
    run: (d, i) => comp.setComponentVersionEverywhere(d, i),
  }),
  op({
    name: 'set_component_overrides',
    description: 'Set slot values (headline, image, link...) on a linked row. Merged unless replace is true; null clears a slot.',
    input: z.strictObject({ rowId: id('linked row'), overrides: z.record(z.string(), z.unknown()), replace: z.boolean().optional() }),
    run: (d, i) => comp.setComponentOverrides(d, i),
  }),
  op({ name: 'list_component_refs', description: 'Every linked component in the template with the version it asks for.', input: z.strictObject({}), readOnly: true, run: (d) => comp.listComponentRefs(d) }),
  op({
    name: 'component_from_rows',
    description: 'Read rows (next to each other) as component content, ready to save as a component version.',
    input: z.strictObject({ rowIds: z.array(z.string()).min(1), slots: z.array(z.strictObject({ id: z.string(), label: z.string(), blockId: z.string(), prop: z.string() })).optional() }),
    readOnly: true,
    run: (d, i) => comp.componentFromRows(d, i),
  }),
  // Themes
  op({
    name: 'set_theme',
    description: 'Make the design follow a theme at a version ("latest", 3, "v3" or a tag such as "stable"). Pass themeId null to remove the theme.',
    input: z.strictObject({ themeId: z.string().min(1).nullable(), version: VersionSpecSchema.optional(), overrides: z.record(z.string(), z.record(z.string(), z.union([z.string(), z.number()]))).optional() }),
    run: (d, i) => th.setTheme(d, i.themeId ? { themeId: i.themeId, version: i.version, overrides: i.overrides } : null),
  }),
  op({
    name: 'set_theme_overrides',
    description: 'Change theme token values for this design only, e.g. { color: { primary: "#0f766e" } }. null removes a token or a group.',
    input: z.strictObject({ overrides: z.record(z.string(), z.record(z.string(), z.union([z.string(), z.number(), z.null()])).nullable()) }),
    run: (d, i) => th.setThemeOverrides(d, i),
  }),
  op({
    name: 'set_variant',
    description: 'Give a row ("hero", "muted", "padded"), column ("card"), group ("cards", "stack") or block ("outline" button, "h2" heading, "lead" text) a theme variant, or null to remove it. reset: true hands its style back to the theme.',
    input: z.strictObject({ id: z.string().min(1), variant: z.string().nullable(), reset: z.boolean().optional() }),
    run: (d, i) => th.setVariant(d, i),
  }),
  op({
    name: 'set_surface',
    description: 'Put a row, column or group on a theme surface ("default", "muted", "inverse", "brand" or one the theme adds); blocks inside take its colours. null removes it.',
    input: z.strictObject({ id: z.string().min(1), surface: z.string().nullable() }),
    run: (d, i) => th.setSurface(d, i),
  }),
  op({
    name: 'reset_style',
    description: 'Hand a node\'s style back to the theme (all style props, or only the keys given). Content is kept. Use id "body" for email-wide settings.',
    input: z.strictObject({ id: z.string().min(1), keys: z.array(z.string()).optional() }),
    run: (d, i) => th.resetStyle(d, i),
  }),
  op({
    name: 'validate_theme',
    description: 'Check theme JSON (tokens, surfaces, elements) before saving it. Returns { ok, issues }.',
    input: z.strictObject({ theme: z.unknown() }),
    readOnly: true,
    noDesign: true,
    run: (_d, i) => validateTheme(i.theme),
  }),
  // Content (for AI writers)
  op({
    name: 'get_content_fields',
    description: 'List every writable piece of content (subject, preheader, headings, text, button labels and links, image URLs and alt text...) with its key, where it sits, a writing hint, a length limit and the current value.',
    input: z.strictObject({}),
    readOnly: true,
    run: (d) => content.contentFields(d),
  }),
  op({
    name: 'get_content_schema',
    description: 'JSON Schema of this design\'s content, for structured output: one optional key per field ("email.subject", "<blockId>.html"...).',
    input: z.strictObject({}),
    readOnly: true,
    run: (d) => content.contentJsonSchema(d),
  }),
  op({
    name: 'set_content',
    description: 'Write content by key (see get_content_fields). Only words, links and images change; layout and style stay. Rich text is sanitised and links checked.',
    input: z.strictObject({ content: z.record(z.string(), z.unknown()) }),
    run: (d, i) => content.setContent(d, i),
  }),
  // Languages
  op({ name: 'list_languages', description: 'The email\'s languages: the main one (body.lang) and each translation, with how many fields are done, missing or outdated.', input: z.strictObject({}), readOnly: true, run: (d) => tr.listLanguages(d) }),
  op({
    name: 'add_language',
    description: 'Add a language version (e.g. "de", "ar-AE"). Layout and style stay shared; the new version starts with no translations, so it shows the main language until translated.',
    input: z.strictObject({ language: z.string(), name: z.string().optional().describe('Display name, e.g. "Deutsch"'), direction: z.enum(['ltr', 'rtl']).optional().describe('Default: right to left for Arabic, Hebrew, Persian, Urdu...') }),
    run: (d, i) => tr.addLanguage(d, i),
  }),
  op({ name: 'remove_language', description: 'Remove a language version and its translations.', input: z.strictObject({ language: z.string() }), run: (d, i) => tr.removeLanguage(d, i) }),
  op({
    name: 'get_translation_status',
    description: 'Every translatable field of one language: key, where it sits, the main-language source, the translation and its state (missing, outdated, done).',
    input: z.strictObject({ language: z.string() }),
    readOnly: true,
    run: (d, i) => tr.translationStatus(d, i.language),
  }),
  op({
    name: 'set_translation',
    description: 'Write translations by content key (keys as in get_translation_status). Null or "" removes one. Keep merge tags such as {{item.name}} exactly as in the source.',
    input: z.strictObject({ language: z.string(), content: z.record(z.string(), z.unknown()) }),
    run: (d, i) => tr.setTranslation(d, i),
  }),
  op({
    name: 'confirm_translations',
    description: 'Mark translations as up to date with the current main-language text, without changing them (after a source edit that needs no new translation). Without keys, confirms all.',
    input: z.strictObject({ language: z.string(), keys: z.array(z.string()).optional() }),
    run: (d, i) => tr.confirmTranslations(d, i),
  }),
  // Data contract
  op({
    name: 'get_data_contract',
    description: 'The data this email needs, worked out from its merge tags, field and repeater blocks, repeated rows and conditions: each path ("item.status", "company.name", "item.children[].qty"), its type, whether it is required and where it is used.',
    input: z.strictObject({ tokenPrefix: z.string().optional(), knownTags: z.array(z.string()).optional() }),
    readOnly: true,
    run: (d, i) => dataContract(d, i),
  }),
  op({
    name: 'get_data_json_schema',
    description: 'JSON Schema of the data to send with this email, in the plain shape render_email takes ({ item: {...}, globals: {...} }).',
    input: z.strictObject({ tokenPrefix: z.string().optional(), knownTags: z.array(z.string()).optional() }),
    readOnly: true,
    run: (d, i) => contractJsonSchema(dataContract(d, i)),
  }),
  op({
    name: 'set_data_requirements',
    description: 'Author notes on the data contract by path: mark a value optional or required, describe it, give an example. null removes the note.',
    input: z.strictObject({ fields: z.record(z.string(), z.strictObject({ required: z.boolean().optional(), description: z.string().optional(), example: z.string().optional(), type: z.string().optional() }).nullable()) }),
    run: (d, i) => setDataRequirements(d, i),
  }),
  op({
    name: 'validate_data',
    description: 'Check data against what this email needs before sending: missing or empty required values (errors) and values of the wrong kind (warnings). Data is plain JSON as render_email takes it.',
    input: z.strictObject({ data: z.record(z.string(), z.unknown()), tokenPrefix: z.string().optional(), knownTags: z.array(z.string()).optional() }),
    readOnly: true,
    run: (d, i) => {
      const r = validateData(d, i.data as never, { tokenPrefix: i.tokenPrefix, knownTags: i.knownTags });
      return { ok: r.ok, issues: r.issues };
    },
  }),
];

export const OPERATIONS_BY_NAME: Record<string, Operation> = Object.fromEntries(OPERATIONS.map((o) => [o.name, o]));

export type OpOutcome = { ok: true; result: unknown } | { ok: false; error: { code: string; message: string } };

/** Run one operation by name with untrusted input. Never throws. */
export function runOperation(name: string, design: EmailDesign | null, input: unknown): OpOutcome {
  const o = OPERATIONS_BY_NAME[name];
  if (!o) return { ok: false, error: { code: 'unknown_operation', message: `Unknown operation "${name}".` } };
  if (!design && !o.noDesign) return { ok: false, error: { code: 'invalid_input', message: `${name} needs a design.` } };
  const parsed = o.input.safeParse(input ?? {});
  if (!parsed.success) {
    return { ok: false, error: { code: 'invalid_input', message: parsed.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ') } };
  }
  try {
    return { ok: true, result: o.run(design as EmailDesign, parsed.data) };
  } catch (e) {
    if (e instanceof fn.MailblocksError) return { ok: false, error: { code: e.code, message: e.message } };
    return { ok: false, error: { code: 'internal', message: e instanceof Error ? e.message : String(e) } };
  }
}

export interface BatchStep {
  op: string;
  input?: unknown;
}

/**
 * Apply several change operations in order, all or nothing. Ids created by
 * earlier steps can be used in later ones as "$1", "$2"... (the step number).
 */
export function applyOperations(
  design: EmailDesign,
  steps: BatchStep[]
): { ok: true; design: EmailDesign; ids: (string | null)[] } | { ok: false; step: number; error: { code: string; message: string } } {
  let d = design;
  const ids: (string | null)[] = [];
  for (let s = 0; s < steps.length; s++) {
    const o = OPERATIONS_BY_NAME[steps[s].op];
    if (o?.readOnly) return { ok: false, step: s + 1, error: { code: 'invalid_input', message: `${steps[s].op} only reads; leave it out of a batch.` } };
    const input = JSON.parse(JSON.stringify(steps[s].input ?? {}), (_k, v) => (typeof v === 'string' && /^\$\d+$/.test(v) ? ids[Number(v.slice(1)) - 1] ?? v : v));
    const out = runOperation(steps[s].op, d, input);
    if (!out.ok) return { ok: false, step: s + 1, error: out.error };
    const r = out.result as { design: EmailDesign; id?: string };
    d = r.design;
    ids.push(r.id ?? null);
  }
  return { ok: true, design: d, ids };
}

/** Tool definitions (name, description, JSON Schema input) for MCP or function-calling APIs. */
export function operationToolDefs(): { name: string; description: string; inputSchema: Record<string, unknown>; readOnly: boolean; needsDesign: boolean }[] {
  return OPERATIONS.map((o) => ({
    name: o.name,
    description: o.description,
    inputSchema: z.toJSONSchema(o.input, { unrepresentable: 'any' }) as Record<string, unknown>,
    readOnly: !!o.readOnly,
    needsDesign: !o.noDesign,
  }));
}
