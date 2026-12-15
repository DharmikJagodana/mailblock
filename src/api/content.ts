/**
 * Content for AI (and any other writer): the words, links and images of a
 * design, separate from its layout and style. Read them with getContent,
 * describe them with contentSchema (Zod / JSON Schema built from the design,
 * one entry per block, by block type), and write them back with setContent.
 *
 * Layout and theme stay as the designer made them, so generated copy can't
 * break the email.
 */
import { z } from 'zod';
import { safeUrl } from '../data/format';
import { sanitizeRichText } from '../render/sanitize';
import type { Block, BlockType, EmailDesign } from '../schema/types';
import { MailblocksError } from './functions';
import { BLOCK_NAMES, text, type Text } from '../text';

/** One writable piece of content. */
export interface ContentField {
  /** Key in the content object: "email.subject", or "<blockId>.<prop>". */
  key: string;
  blockId?: string;
  blockType?: BlockType;
  prop: string;
  kind: 'text' | 'richText' | 'url' | 'imageUrl' | 'list' | 'table' | 'dateTime' | 'values';
  /** Where it sits, for a writer: "Row 2 (Hero) › column 1 › heading (h1)". */
  where: string;
  /** The same place as a translatable template, for the editor. */
  whereText?: Text;
  /** Suggested limit in characters (plain text). */
  maxLength?: number;
  required?: boolean;
  hint: string;
  value: unknown;
}

const strip = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const RICH = 'Inline HTML: <p>, <strong>, <em>, <a href>, <br>, <ul>/<ol>/<li>, <span>. Merge tags such as {{item.name}} stay as written.';
const URL_HINT = 'https:// URL, mailto:, tel: or a merge tag such as {{item.url}}';

/** Which props of each block type are content, and how to write them. */
const BLOCK_CONTENT: Partial<Record<BlockType, { prop: string; kind: ContentField['kind']; hint: string; maxLength?: number; required?: boolean }[]>> = {
  heading: [{ prop: 'html', kind: 'richText', hint: 'Heading text. Short and specific. Inline tags only: <strong>, <em>, <a>, <br>.', maxLength: 80, required: true }],
  text: [{ prop: 'html', kind: 'richText', hint: `Body copy. ${RICH}`, maxLength: 1200, required: true }],
  button: [
    { prop: 'text', kind: 'text', hint: 'Button label: a verb and what happens ("Review the quote").', maxLength: 30, required: true },
    { prop: 'href', kind: 'url', hint: URL_HINT, required: true },
  ],
  image: [
    { prop: 'src', kind: 'imageUrl', hint: 'https:// image URL (PNG, JPG or GIF; SVG and WebP fail in Gmail or Outlook).' },
    { prop: 'alt', kind: 'text', hint: 'What the image shows, for screen readers and blocked images. Empty only for decoration.', maxLength: 125, required: true },
    { prop: 'href', kind: 'url', hint: `Optional link. ${URL_HINT}` },
  ],
  video: [
    { prop: 'url', kind: 'url', hint: 'YouTube or Vimeo URL; the email shows a linked thumbnail.' },
    { prop: 'alt', kind: 'text', hint: 'What the video is about.', maxLength: 125 },
  ],
  menu: [{ prop: 'items', kind: 'list', hint: 'Links: [{ text, href }]. Keep labels to one or two words.' }],
  social: [{ prop: 'icons', kind: 'list', hint: 'Profiles: [{ network, href }]. network is facebook, x, instagram, linkedin, youtube, tiktok, pinterest, github, whatsapp, web or email.' }],
  table: [
    { prop: 'headers', kind: 'list', hint: 'Column headings, one string per column.' },
    { prop: 'rows', kind: 'table', hint: 'Rows of cells (inline HTML), same number of cells as headings.' },
  ],
  html: [{ prop: 'html', kind: 'richText', hint: 'Raw HTML. Tables and inline styles only; scripts and forms are removed.' }],
  field: [
    { prop: 'label', kind: 'text', hint: 'Label shown before the value.', maxLength: 40 },
    { prop: 'fallback', kind: 'text', hint: 'Shown when the value is empty.', maxLength: 60 },
  ],
  repeater: [
    { prop: 'headers', kind: 'list', hint: 'Column headings of the table layout, one string per column, in order.' },
    { prop: 'emptyText', kind: 'text', hint: 'Shown when there are no items.', maxLength: 80 },
    { prop: 'totalsLabel', kind: 'text', hint: 'Label of the totals row.', maxLength: 30 },
  ],
  timer: [
    { prop: 'endAt', kind: 'dateTime', hint: 'End time: ISO date-time ("2026-12-31T18:00") or a merge tag.' },
    { prop: 'expiredText', kind: 'text', hint: 'Shown once the time has passed.', maxLength: 80 },
    { prop: 'labels', kind: 'values', hint: 'Unit labels: { days, hours, minutes, seconds }. Left at the English defaults, each language version uses its own words.' },
  ],
  custom: [{ prop: 'values', kind: 'values', hint: 'The custom block\'s values object.' }],
};

/** Content that lives inside other props: a repeater's column headings sit in its columns. */
const VIRTUAL: Partial<Record<BlockType, Record<string, { get: (p: Record<string, unknown>) => unknown; set: (p: Record<string, unknown>, v: unknown) => Record<string, unknown> }>>> = {
  repeater: {
    headers: {
      get: (p) => ((p.columns as { header?: string }[] | undefined) ?? []).map((c) => c.header ?? ''),
      set: (p, v) => ({ columns: ((p.columns as { header?: string }[] | undefined) ?? []).map((c, i) => (Array.isArray(v) && typeof v[i] === 'string' ? { ...c, header: v[i] } : c)) }),
    },
  },
};

const KIND_SCHEMA: Record<ContentField['kind'], () => z.ZodTypeAny> = {
  text: () => z.string(),
  richText: () => z.string(),
  url: () => z.string(),
  imageUrl: () => z.string(),
  dateTime: () => z.string(),
  list: () => z.array(z.record(z.string(), z.string()).or(z.string())),
  table: () => z.array(z.array(z.string())),
  values: () => z.record(z.string(), z.unknown()),
};

function blockText(b: Block): Text {
  if (b.type === 'heading') return text('Heading (H{level})', { level: b.props.level });
  if (b.type === 'custom') return text('Custom block "{kind}"', { kind: b.props.kind });
  return text(BLOCK_NAMES[b.type] ?? b.type);
}

function blockLabel(b: Block): string {
  if (b.type === 'heading') return `heading (h${b.props.level})`;
  if (b.type === 'custom') return `custom block "${b.props.kind}"`;
  return b.type;
}

/** Every writable piece of content in the design, in reading order. */
export function contentFields(design: EmailDesign): ContentField[] {
  const out: ContentField[] = [
    { key: 'email.subject', prop: 'subject', kind: 'text', where: 'Email', whereText: text('Subject'), maxLength: 60, required: true, hint: 'Subject line. Under 60 characters; the main benefit first.', value: (design.meta?.subject as string) ?? '' },
    { key: 'email.preheader', prop: 'preheader', kind: 'text', where: 'Email', whereText: text('Preheader'), maxLength: 100, hint: 'Inbox preview text after the subject. Adds to it; does not repeat it.', value: design.body.preheader },
  ];
  design.rows.forEach((row, ri) => {
    if (row.component) return; // Linked components are written through their slots (setComponentOverrides).
    const groupName = row.group ? (design.groups?.[row.group]?.name ?? row.group) : '';
    let rowText = row.name ? text('Row {n} ({name})', { n: ri + 1, name: row.name }) : text('Row {n}', { n: ri + 1 });
    if (row.group) rowText = text('{row} in group "{group}"', { row: rowText, group: groupName });
    if (row.repeat) rowText = text('{row}, repeats per item', { row: rowText });
    const rowName = `Row ${ri + 1}${row.name ? ` (${row.name})` : ''}${row.group ? ` in group "${design.groups?.[row.group]?.name ?? row.group}"` : ''}${row.repeat ? ', repeats per item' : ''}`;
    row.columns.forEach((col, ci) => {
      col.blocks.forEach((b) => {
        if (b.locked || row.locked) return;
        for (const c of BLOCK_CONTENT[b.type] ?? []) {
          const props = b.props as unknown as Record<string, unknown>;
          const virtual = VIRTUAL[b.type]?.[c.prop];
          const value = virtual ? virtual.get(props) : props[c.prop];
          out.push({
            key: `${b.id}.${c.prop}`,
            blockId: b.id,
            blockType: b.type,
            prop: c.prop,
            kind: c.kind,
            where: `${rowName} › column ${ci + 1} › ${blockLabel(b)}`,
            whereText: text('{row} › column {column} › {block}', { row: rowText, column: ci + 1, block: blockText(b) }),
            ...(c.maxLength ? { maxLength: c.maxLength } : {}),
            ...(c.required ? { required: true } : {}),
            hint: c.hint,
            value,
          });
        }
      });
    });
  });
  return out;
}

/** The current content as one flat object: { "email.subject": "...", "b_x1.html": "<p>...</p>" }. */
export function getContent(design: EmailDesign): Record<string, unknown> {
  return Object.fromEntries(contentFields(design).map((f) => [f.key, f.value]));
}

/**
 * A Zod schema for this design's content. Every key is optional, so a writer
 * can fill some fields only. Descriptions tell an AI where each field sits,
 * what it's for and how long it may be. Use z.toJSONSchema() or
 * contentJsonSchema() for tool definitions and structured output.
 */
export function contentSchema(design: EmailDesign) {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const f of contentFields(design)) {
    const desc = `${f.where}. ${f.hint}${f.maxLength ? ` About ${f.maxLength} characters at most.` : ''}`;
    shape[f.key] = KIND_SCHEMA[f.kind]().optional().describe(desc);
  }
  return z.strictObject(shape).describe('Content of the email, by field key. Leave out what should not change.');
}

export function contentJsonSchema(design: EmailDesign): Record<string, unknown> {
  return z.toJSONSchema(contentSchema(design), { unrepresentable: 'any' }) as Record<string, unknown>;
}

export interface ContentWarning {
  key: string;
  message: string;
}

const isTokenOnly = (s: string) => /^\s*\{\{[^}]+\}\}\s*$/.test(s);

/**
 * Write content into the design. Rich text is sanitised, URLs are checked
 * (merge tags are allowed), unknown keys are refused. Returns warnings for
 * text over its suggested length and missing alt text.
 */
function findBlock(design: EmailDesign, id: string): Block | undefined {
  for (const r of design.rows) for (const c of r.columns) for (const b of c.blocks) if (b.id === id) return b;
  return undefined;
}

export function setContent(design: EmailDesign, input: { content: Record<string, unknown> }): { design: EmailDesign; warnings: ContentWarning[] } {
  const fields = new Map(contentFields(design).map((f) => [f.key, f]));
  const parsed = contentSchema(design).safeParse(input.content);
  if (!parsed.success) {
    throw new MailblocksError('invalid_input', parsed.error.issues.map((i) => `${i.path.join('.') || 'content'}: ${i.message}`).join('; '), parsed.error.issues);
  }
  const warnings: ContentWarning[] = [];
  const byBlock = new Map<string, Record<string, unknown>>();
  let next: EmailDesign = { ...design };
  for (const [key, raw] of Object.entries(parsed.data)) {
    if (raw === undefined) continue;
    const f = fields.get(key)!;
    let v: unknown = raw;
    if (f.kind === 'richText') v = f.blockType === 'html' ? String(raw) : sanitizeRichText(String(raw));
    if ((f.kind === 'url' || f.kind === 'imageUrl') && v) {
      const s = String(v);
      if (!isTokenOnly(s) && !safeUrl(s)) throw new MailblocksError('invalid_input', `${key}: "${s}" is not a safe link. ${URL_HINT}.`);
      if (f.kind === 'imageUrl' && /\.(svg|webp)(\?|$)/i.test(s)) warnings.push({ key, message: 'SVG and WebP images do not show in Gmail or Outlook on Windows; use PNG or JPG.' });
    }
    if (f.maxLength && typeof v === 'string' && strip(v).length > f.maxLength) warnings.push({ key, message: `${strip(v).length} characters; about ${f.maxLength} reads best here.` });
    if (f.prop === 'alt' && !String(v).trim()) warnings.push({ key, message: 'Empty alt text: fine for decoration, otherwise describe the image.' });
    if (key === 'email.subject') next = { ...next, meta: { ...(next.meta ?? {}), subject: String(v) } };
    else if (key === 'email.preheader') next = { ...next, body: { ...next.body, preheader: String(v) } };
    else byBlock.set(f.blockId!, { ...(byBlock.get(f.blockId!) ?? {}), [f.prop]: v });
  }
  // Virtual props become the real props they live in.
  for (const [id, changes] of byBlock) {
    const block = findBlock(next, id);
    const virtual = block ? VIRTUAL[block.type] : undefined;
    if (!block || !virtual) continue;
    let props: Record<string, unknown> = { ...(block.props as unknown as Record<string, unknown>), ...changes };
    for (const [prop, v] of Object.entries(changes)) {
      if (!virtual[prop]) continue;
      props = { ...props, ...virtual[prop].set(props, v) };
      delete props[prop];
    }
    byBlock.set(id, props);
  }
  if (byBlock.size) {
    next = {
      ...next,
      rows: next.rows.map((r) => ({
        ...r,
        columns: r.columns.map((c) => ({
          ...c,
          blocks: c.blocks.map((b) => (byBlock.has(b.id) ? ({ ...b, props: { ...b.props, ...byBlock.get(b.id) } } as Block) : b)),
        })),
      })),
    };
  }
  return { design: next, warnings };
}
