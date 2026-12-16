/**
 * Zod schemas for the design format. They mirror ./types.ts and are used to
 * validate designs and operation inputs from any caller (an AI through MCP, a
 * REST API, a script), and to produce JSON Schema for tool definitions.
 */
import { z } from 'zod';

const color = z.string().describe('CSS colour such as #1f2328, or "" for none/inherit');
const padding = z.string().describe('CSS padding such as "10px" or "10px 24px"');
const align = z.enum(['left', 'center', 'right']);
/** A theme token reference such as "{color.primary}" or "{size.lg}". */
export const TokenRefSchema = z.string().regex(/^\{[a-zA-Z][\w-]*\.[\w-]+\}$/, 'Token reference such as {size.lg}').describe('Theme token reference, e.g. "{size.lg}"');
/** A number, or a theme token that stands for one. */
const tok = <T extends z.ZodTypeAny>(s: T) => z.union([s, TokenRefSchema]);
const px = (what: string) => tok(z.number().min(0)).describe(what);

export const DeviceSchema = z.enum(['desktop', 'mobile']);
export const BorderSchema = z.strictObject({ width: tok(z.number().min(0)), style: z.enum(['solid', 'dashed', 'dotted']), color });

export const DataSourceSchema = z
  .discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('children') }),
    z.strictObject({ kind: z.literal('related'), field: z.string() }),
    z.strictObject({ kind: z.literal('list'), field: z.string() }),
    z.strictObject({ kind: z.literal('updates') }),
  ])
  .describe('Where repeated items come from: child items, items linked by a relation field, values of a list field, or updates');

export const ConditionRuleSchema = z.strictObject({
  path: z.string().describe('Data path such as "status", "item.status" or "company.name"'),
  op: z.enum(['eq', 'neq', 'contains', 'notContains', 'empty', 'notEmpty', 'gt', 'gte', 'lt', 'lte', 'isDone', 'isNotDone']),
  value: z.string().optional(),
});
export const ConditionSchema = z
  .strictObject({ match: z.enum(['all', 'any']), rules: z.array(ConditionRuleSchema) })
  .describe('Show the node only when the rules match');

export const SortSchema = z.strictObject({ path: z.string(), dir: z.enum(['asc', 'desc']) });
export const RepeatSpecSchema = z
  .strictObject({
    source: DataSourceSchema,
    filter: ConditionSchema.nullable().optional(),
    sort: SortSchema.nullable().optional(),
    limit: z.number().int().min(0).describe('Max items; 0 = all'),
    moreText: z.string().describe('Shown when items are cut, e.g. "and {{count}} more"'),
  })
  .describe('Repeat once per item of an array');

const visibility = {
  hideOn: DeviceSchema.nullable().optional().describe('Hide on this device'),
  condition: ConditionSchema.nullable().optional(),
};

export const WebFontSchema = z.strictObject({ name: z.string(), url: z.url() });
export const DarkModeSchema = z.strictObject({ backgroundColor: color, contentBackgroundColor: color, textColor: color, linkColor: color });

export const BodyPropsSchema = z.strictObject({
  width: tok(z.number().min(320).max(900)).describe('Content width in px, usually 600'),
  backgroundColor: color,
  contentBackgroundColor: color,
  fontFamily: z.string().describe('CSS font stack'),
  fontSize: tok(z.number().min(8).max(32)),
  textColor: color,
  linkColor: color,
  linkUnderline: z.boolean(),
  preheader: z.string().describe('Inbox preview text; merge tags allowed'),
  direction: z.enum(['ltr', 'rtl']),
  lang: z.string().max(35).optional(),
  formats: z
    .strictObject({
      locale: z.string().max(60).optional().describe('BCP 47 locale for date and number formats, e.g. "en-GB", "ar-AE"'),
      timezone: z.string().max(60).optional().describe('IANA time zone, e.g. "Asia/Dubai"'),
      calendar: z.string().max(30).optional().describe('gregory, islamic-umalqura, persian, hebrew, buddhist, japanese...'),
      numbering: z.string().max(20).optional().describe('Digits: latn, arab, arabext, deva, thai...'),
      dateFormat: z.string().max(80).optional().describe('Default date style or pattern'),
      currency: z.string().max(3).optional().describe('Default currency code, e.g. "USD"'),
    })
    .optional(),
  customCss: z.string(),
  webFonts: z.array(WebFontSchema).optional(),
  darkMode: DarkModeSchema.nullable().optional(),
});

export const RowPropsSchema = z.strictObject({
  backgroundColor: color.describe('Full-width background behind the row'),
  contentBackgroundColor: color.describe('Background of the content area'),
  backgroundImage: z.string(),
  padding,
  stackOnMobile: z.boolean(),
  fullWidth: z.boolean(),
  borderRadius: px('Corner radius in px'),
});

export const ColumnPropsSchema = z.strictObject({
  backgroundColor: color,
  padding,
  border: BorderSchema.nullable(),
  borderRadius: px('Corner radius in px'),
  verticalAlign: z.enum(['top', 'middle', 'bottom']),
});

const common = { padding, backgroundColor: color };

const FieldRendererSchema = z.enum(['auto', 'text', 'number', 'date', 'dateRange', 'pill', 'chips', 'link', 'rating', 'progress', 'boolean', 'person', 'image', 'address', 'color']);
const FieldFormatSchema = z.strictObject({
  decimals: z.number().int().nullable().optional(),
  thousands: z.boolean().optional(),
  currency: z.string().optional(),
  numberStyle: z.enum(['number', 'currency', 'percent', 'compact', 'unit', 'accounting']).optional(),
  unit: z.string().optional().describe('For numberStyle "unit": kilometer, kilogram, hour, liter...'),
  dateFormat: z.string().optional().describe('A style (short, medium, long, full, relative, time, long-time, month-year...) or a pattern of tokens yyyy MM dd HH mm MMM MMMM EEE'),
  timezone: z.string().optional(),
  pillColor: z.string().optional(),
  linkText: z.string().optional(),
  trueText: z.string().optional(),
  falseText: z.string().optional(),
  maxItems: z.number().int().optional(),
  separator: z.string().optional(),
});
const tableStyle = {
  headerBackground: color,
  headerColor: color,
  headerFontWeight: tok(z.number()),
  borderColor: color,
  borderWidth: tok(z.number().min(0)),
  stripe: z.boolean(),
  stripeColor: color,
  fontSize: tok(z.number()),
  color,
  cellPadding: padding,
};
const textProps = {
  ...common,
  html: z.string().describe('Inline HTML (p, strong, em, a, br, ul, ol, li, span); merge tags as {{item.field}}'),
  fontFamily: z.string().describe('"" = email default'),
  fontSize: tok(z.number()),
  color: color.describe('"" = email text colour'),
  align: z.enum(['left', 'center', 'right', 'justify']),
  lineHeight: tok(z.number()),
  letterSpacing: tok(z.number()),
};

/** Props schema per block type. */
export const BlockPropsSchemas = {
  text: z.strictObject(textProps).describe('Paragraphs of rich text'),
  heading: z.strictObject({ ...textProps, level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]), fontWeight: tok(z.number()) }).describe('A heading (h1-h4)'),
  image: z
    .strictObject({ ...common, src: z.string(), alt: z.string().describe('Required for accessibility unless decorative'), decorative: z.boolean().optional().describe('Decorative image: empty alt, skipped by screen readers'), href: z.string(), width: px('Width in px; 0 = full column'), align, borderRadius: px('px') })
    .describe('An image, optionally linked'),
  button: z
    .strictObject({
      ...common,
      text: z.string(),
      href: z.string(),
      align,
      buttonColor: color,
      textColor: color,
      fontSize: tok(z.number()),
      fontWeight: tok(z.number()),
      innerPadding: padding,
      borderRadius: px('px'),
      fullWidth: z.boolean(),
      border: BorderSchema.nullable(),
    })
    .describe('A call-to-action button'),
  divider: z.strictObject({ ...common, color, thickness: tok(z.number().min(0)), style: z.enum(['solid', 'dashed', 'dotted']), widthPercent: z.number().min(1).max(100), align }).describe('A horizontal line'),
  spacer: z.strictObject({ ...common, height: px('Height in px') }).describe('Empty vertical space'),
  html: z.strictObject({ ...common, html: z.string() }).describe('Raw HTML (sanitised)'),
  social: z
    .strictObject({
      ...common,
      icons: z.array(z.strictObject({ network: z.enum(['facebook', 'x', 'instagram', 'linkedin', 'youtube', 'tiktok', 'pinterest', 'github', 'whatsapp', 'web', 'email']), href: z.string() })),
      iconSize: tok(z.number()),
      spacing: tok(z.number()),
      align,
      shape: z.enum(['circle', 'square', 'rounded']),
    })
    .describe('Social network icons'),
  menu: z
    .strictObject({
      ...common,
      items: z.array(z.strictObject({ text: z.string(), href: z.string() })),
      align,
      fontSize: tok(z.number()),
      color,
      separator: z.string(),
      separatorColor: color.optional(),
      layout: z.enum(['horizontal', 'vertical']),
      itemPadding: padding,
    })
    .describe('A row of links'),
  video: z.strictObject({ ...common, url: z.string(), thumbnail: z.string(), alt: z.string(), width: z.number(), align }).describe('A video thumbnail that links out'),
  table: z
    .strictObject({ ...common, ...tableStyle, showHeader: z.boolean(), headers: z.array(z.string()), rows: z.array(z.array(z.string())).describe('rows[r][c] = inline HTML') })
    .describe('A static table'),
  field: z
    .strictObject({
      ...common,
      path: z.string().describe('Field id, "name", or a global such as "company.name"'),
      renderer: FieldRendererSchema,
      format: FieldFormatSchema,
      label: z.string(),
      labelPosition: z.enum(['none', 'left', 'top']),
      prefix: z.string(),
      suffix: z.string(),
      fallback: z.string().describe('Shown when the value is empty'),
      fontFamily: z.string(),
      fontSize: tok(z.number()),
      color,
      labelColor: color,
      align,
      fontWeight: tok(z.number()),
    })
    .describe('One data field, drawn by its type (status pill, progress bar, date...)'),
  repeater: z
    .strictObject({
      ...common,
      ...tableStyle,
      source: DataSourceSchema,
      filter: ConditionSchema.nullable().optional(),
      sort: SortSchema.nullable().optional(),
      limit: z.number().int().min(0),
      moreText: z.string(),
      layout: z.enum(['table', 'list']),
      columns: z.array(
        z.strictObject({
          id: z.string(),
          header: z.string(),
          path: z.string(),
          renderer: FieldRendererSchema,
          format: FieldFormatSchema,
          align,
          width: z.number().describe('Percent; 0 = auto'),
          aggregate: z.enum(['sum', 'avg', 'min', 'max', 'count']).nullable().optional(),
          hideOnMobile: z.boolean().optional(),
        })
      ),
      showHeader: z.boolean(),
      showTotals: z.boolean(),
      totalsLabel: z.string(),
      emptyText: z.string(),
      listTemplate: z.string(),
      listStyle: z.enum(['bullets', 'numbers', 'plain']),
      align,
    })
    .describe('A table or list repeated over an array (line items, contacts...)'),
  timer: z
    .strictObject({
      ...common,
      endAt: z.string().describe('ISO date-time or a merge tag such as {{item.close_date}}'),
      timezone: z.string(),
      imageUrl: z.string(),
      showDays: z.boolean(),
      showSeconds: z.boolean(),
      labels: z.strictObject({ days: z.string(), hours: z.string(), minutes: z.string(), seconds: z.string() }),
      digitBackground: color,
      digitColor: color,
      labelColor: color,
      fontSize: tok(z.number()),
      align,
      expiredText: z.string(),
      width: z.number(),
    })
    .describe('A countdown to a date'),
  custom: z.strictObject({ ...common, kind: z.string(), values: z.record(z.string(), z.unknown()) }).describe('A block type registered by the host app'),
} as const;

export type BlockTypeName = keyof typeof BlockPropsSchemas;
export const BLOCK_TYPES = Object.keys(BlockPropsSchemas) as BlockTypeName[];

const variant = z.string().nullable().optional().describe('Theme variant, e.g. "outline" for a button, "h2" for a heading, "hero" for a row');
const surface = z.string().nullable().optional().describe('Theme surface: "default", "muted", "inverse", "brand" or one the theme adds');
const blockBase = { id: z.string(), locked: z.boolean().optional(), variant, ...visibility };
export const BlockSchema = z.discriminatedUnion(
  'type',
  BLOCK_TYPES.map((t) => z.strictObject({ ...blockBase, type: z.literal(t), props: BlockPropsSchemas[t] })) as unknown as [
    z.ZodObject<any>,
    ...z.ZodObject<any>[],
  ]
);

export const ColumnSchema = z.strictObject({ id: z.string(), props: ColumnPropsSchema, blocks: z.array(BlockSchema), variant, surface });

export const VersionSpecSchema = z
  .union([z.number().int().positive(), z.string().min(1)])
  .describe('"latest", a version number, "v3", or a tag such as "stable"');

export const ComponentRefSchema = z
  .strictObject({
    componentId: z.string().min(1),
    version: VersionSpecSchema,
    overrides: z.record(z.string(), z.unknown()).optional().describe('Slot values by slot id'),
  })
  .describe('Link to a central component');

export const RowSchema = z.strictObject({
  id: z.string(),
  cells: z.array(z.number().positive()).min(1).max(4).describe('Column ratios: [1] one column, [1,1] halves, [1,2] a third and two thirds'),
  columns: z.array(ColumnSchema),
  props: RowPropsSchema,
  repeat: RepeatSpecSchema.nullable().optional(),
  name: z.string().optional(),
  group: z.string().nullable().optional(),
  locked: z.boolean().optional(),
  component: ComponentRefSchema.nullable().optional(),
  variant,
  surface,
  ...visibility,
});

export const RowGroupSchema = z.strictObject({
  id: z.string(),
  name: z.string().optional(),
  repeat: RepeatSpecSchema.nullable(),
  gap: tok(z.number().min(0)),
  variant,
  surface,
  ...visibility,
});

export const ThemeRefSchema = z
  .strictObject({
    themeId: z.string().min(1),
    version: VersionSpecSchema,
    overrides: z.record(z.string(), z.record(z.string(), z.union([z.string(), z.number()]))).optional().describe('Token values for this template only, e.g. { color: { primary: "#0f766e" } }'),
  })
  .describe('The theme a template follows');

export const DesignSchema = z
  .object({
    schemaVersion: z.literal(1),
    body: BodyPropsSchema,
    rows: z.array(RowSchema),
    groups: z.record(z.string(), RowGroupSchema).optional(),
    theme: ThemeRefSchema.nullable().optional(),
    meta: z.record(z.string(), z.unknown()).optional(),
    translations: z
      .record(
        z.string(),
        z.object({
          name: z.string().optional(),
          direction: z.enum(['ltr', 'rtl']).optional(),
          content: z.record(z.string(), z.object({ text: z.unknown(), source: z.unknown() })),
        })
      )
      .optional(),
    contract: z
      .object({
        fields: z.record(z.string(), z.object({ required: z.boolean().optional(), description: z.string().optional(), example: z.string().optional(), type: z.string().optional() })).optional(),
      })
      .optional(),
  })
  .superRefine((d, ctx) => {
    d.rows.forEach((r, i) => {
      if (r.columns.length !== r.cells.length)
        ctx.addIssue({ code: 'custom', path: ['rows', i, 'columns'], message: `Row has ${r.cells.length} cells but ${r.columns.length} columns` });
      if (r.group && !d.groups?.[r.group]) ctx.addIssue({ code: 'custom', path: ['rows', i, 'group'], message: `Unknown group "${r.group}"` });
    });
    const seen = new Set<string>();
    const ids = (id: string, path: (string | number)[]) => {
      if (seen.has(id)) ctx.addIssue({ code: 'custom', path, message: `Duplicate id "${id}"` });
      seen.add(id);
    };
    d.rows.forEach((r, i) => {
      ids(r.id, ['rows', i, 'id']);
      r.columns.forEach((c, j) => {
        ids(c.id, ['rows', i, 'columns', j, 'id']);
        c.blocks.forEach((b, k) => ids((b as { id: string }).id, ['rows', i, 'columns', j, 'blocks', k, 'id']));
      });
    });
  });

export interface ValidationIssue {
  path: string;
  message: string;
}

/** Check a design against the format. Returns readable issues ("rows.0.columns.1.blocks.0.props.align: ..."). */
export function validateDesign(design: unknown): { ok: boolean; issues: ValidationIssue[] } {
  const r = DesignSchema.safeParse(design);
  if (r.success) return { ok: true, issues: [] };
  return { ok: false, issues: r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) };
}

/** JSON Schema for a block type's props (for tool definitions and docs). */
export function blockPropsJsonSchema(type: BlockTypeName): Record<string, unknown> {
  return z.toJSONSchema(BlockPropsSchemas[type]) as Record<string, unknown>;
}
