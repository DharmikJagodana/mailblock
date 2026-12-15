/**
 * Quality and accessibility checks for a design (and, optionally, its
 * rendered HTML): alt text, links, colour contrast, image-to-text balance,
 * Gmail clipping, unknown merge tags.
 */
import type { DataSchema } from '../data/types';
import { GMAIL_CLIP_KB } from '../render/render';
import type { Block, EmailDesign, Row } from '../schema/types';

export type IssueLevel = 'error' | 'warning' | 'info';

export interface Issue {
  level: IssueLevel;
  code:
    | 'image-alt'
    | 'image-src'
    | 'link-empty'
    | 'link-invalid'
    | 'contrast'
    | 'image-ratio'
    | 'size'
    | 'preheader'
    | 'merge-tag'
    | 'heading-order'
    | 'timer-end'
    | 'empty-row';
  message: string;
  /** The row or block the issue is about, for click-to-select. */
  nodeId?: string;
  nodeKind?: 'row' | 'block' | 'body';
}

export interface CheckOptions {
  /** Rendered HTML; enables the size check. */
  html?: string;
  /** Data schema; enables the unknown merge tag check. */
  schema?: DataSchema | null;
  /** Merge tag prefix for item fields. Default "item". */
  tokenPrefix?: string;
  /** Tags your send pipeline fills, e.g. ["unsubscribe_url"]. */
  knownTags?: string[];
}

// ---- colour maths (WCAG 2.1) ----

function parseColor(c: string | undefined | null): [number, number, number] | null {
  const s = String(c ?? '').trim().toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(s);
  if (m) return [0, 1, 2].map((i) => parseInt(m![1][i] + m![1][i], 16)) as [number, number, number];
  m = /^#([0-9a-f]{6})/.exec(s);
  if (m) return [0, 2, 4].map((i) => parseInt(m![1].slice(i, i + 2), 16)) as [number, number, number];
  m = /^rgba?\((\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(s);
  if (m) return [+m[1], +m[2], +m[3]];
  if (s === 'white') return [255, 255, 255];
  if (s === 'black') return [0, 0, 0];
  return null;
}

function luminance([r, g, b]: [number, number, number]): number {
  const f = (v: number) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** Contrast ratio between two colours, 1 to 21. Null when either can't be read. */
export function contrastRatio(a: string, b: string): number | null {
  const ca = parseColor(a);
  const cb = parseColor(b);
  if (!ca || !cb) return null;
  const [l1, l2] = [luminance(ca), luminance(cb)].sort((x, y) => y - x);
  return Math.round(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100;
}

// ---- helpers ----

const stripTags = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
const isToken = (u: string) => /^\{\{[^}]+\}\}$/.test(u.trim());

function linkProblem(href: string): 'empty' | 'invalid' | null {
  const u = String(href ?? '').trim();
  if (!u || u === '#' || u === 'https://' || u === 'http://') return 'empty';
  if (/\{\{/.test(u)) return null;
  if (/^(https?:\/\/[^\s/$.?#].[^\s]*|mailto:[^\s@]+@[^\s@]+|tel:[+\d\s()-]+)$/i.test(u)) return null;
  return 'invalid';
}

function blockLabel(b: Block): string {
  return b.type.charAt(0).toUpperCase() + b.type.slice(1);
}

export function checkDesign(design: EmailDesign, opts: CheckOptions = {}): Issue[] {
  const issues: Issue[] = [];
  const body = design.body;
  const seen = new Set<string>();
  const push = (i: Issue) => {
    // The same message on the same node once is enough.
    const k = `${i.code}|${i.nodeId ?? ''}|${i.message}`;
    if (!seen.has(k)) (seen.add(k), issues.push(i));
  };
  let textChars = 0;
  let images = 0;
  let lastHeading = 0;

  if (!body.preheader?.trim()) push({ level: 'info', code: 'preheader', message: 'No preheader. Inboxes will show the first words of the email instead.', nodeKind: 'body' });

  const known = new Set(opts.knownTags ?? []);
  const prefix = opts.tokenPrefix || 'item';
  const fieldIds = new Set(['name', 'id', 'url', 'group', 'created_at', 'updated_at', ...(opts.schema?.fields ?? []).map((f) => f.id)]);
  const childIds = new Set(['name', 'id', 'url', 'index', ...(opts.schema?.childFields ?? []).map((f) => f.id), ...Object.values(opts.schema?.relations ?? {}).flatMap((r) => r.fields.map((f) => f.id)), 'email', 'title', 'photo', 'image', 'color', 'value', 'author', 'body', 'kind']);
  const globals = new Set((opts.schema?.globals ?? []).map((g) => g.namespace));
  const checkTags = (text: string, nested: boolean, nodeId: string, kind: 'row' | 'block') => {
    if (!opts.schema) return;
    for (const m of String(text ?? '').matchAll(/\{\{\s*([a-zA-Z0-9_.\-]+)\s*\}\}/g)) {
      const path = m[1];
      if (known.has(path) || ['index', 'count', 'total'].includes(path)) continue;
      const [ns, key] = [path.split('.')[0], path.split('.').slice(1).join('.')];
      if (ns === prefix) {
        if (!(nested ? childIds.has(key) || fieldIds.has(key) : fieldIds.has(key)))
          push({ level: 'warning', code: 'merge-tag', message: `Merge tag {{${path}}} doesn't match a field, so it will be empty.`, nodeId, nodeKind: kind });
      } else if (ns === 'parent') {
        if (!fieldIds.has(key)) push({ level: 'warning', code: 'merge-tag', message: `Merge tag {{${path}}} doesn't match a field.`, nodeId, nodeKind: kind });
      } else if (!globals.has(ns) && path.includes('.')) {
        push({ level: 'info', code: 'merge-tag', message: `Merge tag {{${path}}} isn't one of the editor's tags; make sure your send pipeline fills it.`, nodeId, nodeKind: kind });
      }
    }
  };

  const bgOf = (row: Row, colBg: string, blockBg: string) => blockBg || colBg || row.props.contentBackgroundColor || body.contentBackgroundColor || row.props.backgroundColor || body.backgroundColor || '#ffffff';

  design.rows.forEach((row) => {
    const nested = !!row.repeat || !!(row.group && design.groups?.[row.group]?.repeat);
    const blocks = row.columns.flatMap((c) => c.blocks);
    if (!blocks.length) push({ level: 'info', code: 'empty-row', message: 'Empty row: it adds space but no content.', nodeId: row.id, nodeKind: 'row' });
    row.columns.forEach((col) =>
      col.blocks.forEach((b) => {
        const bg = bgOf(row, col.props.backgroundColor, (b.props as { backgroundColor?: string }).backgroundColor ?? '');
        const id = b.id;
        switch (b.type) {
          case 'image': {
            images++;
            if (!b.props.src) push({ level: 'error', code: 'image-src', message: 'Image has no source.', nodeId: id, nodeKind: 'block' });
            if (!b.props.alt.trim()) push({ level: 'warning', code: 'image-alt', message: 'Image has no alt text. Screen readers, and readers with images off, get nothing.', nodeId: id, nodeKind: 'block' });
            if (b.props.href) {
              const p = linkProblem(b.props.href);
              if (p === 'invalid') push({ level: 'error', code: 'link-invalid', message: `Image link "${b.props.href}" is not a valid URL.`, nodeId: id, nodeKind: 'block' });
            }
            checkTags(b.props.src + b.props.href + b.props.alt, nested, id, 'block');
            break;
          }
          case 'video':
            images++;
            if (!b.props.url) push({ level: 'error', code: 'link-empty', message: 'Video has no URL.', nodeId: id, nodeKind: 'block' });
            break;
          case 'button': {
            textChars += b.props.text.length;
            const p = linkProblem(b.props.href);
            if (p) push({ level: 'error', code: p === 'empty' ? 'link-empty' : 'link-invalid', message: p === 'empty' ? `Button "${b.props.text}" has no link.` : `Button link "${b.props.href}" is not a valid URL.`, nodeId: id, nodeKind: 'block' });
            const r = contrastRatio(b.props.textColor, b.props.buttonColor);
            if (r !== null && r < 4.5) push({ level: 'warning', code: 'contrast', message: `Button text contrast is ${r}:1; aim for at least 4.5:1.`, nodeId: id, nodeKind: 'block' });
            checkTags(b.props.text + b.props.href, nested, id, 'block');
            break;
          }
          case 'text':
          case 'heading': {
            const t = stripTags(b.props.html);
            textChars += t.length;
            const color = b.props.color || body.textColor;
            const r = contrastRatio(color, bg);
            const large = b.type === 'heading' || b.props.fontSize >= 18;
            if (r !== null && r < (large ? 3 : 4.5)) push({ level: 'warning', code: 'contrast', message: `${blockLabel(b)} contrast is ${r}:1 against its background; aim for at least ${large ? 3 : 4.5}:1.`, nodeId: id, nodeKind: 'block' });
            for (const m of b.props.html.matchAll(/href="([^"]*)"/g)) {
              const p = linkProblem(m[1]);
              if (p) push({ level: 'error', code: p === 'empty' ? 'link-empty' : 'link-invalid', message: p === 'empty' ? 'A link in this text has no address.' : `Link "${m[1]}" is not a valid URL.`, nodeId: id, nodeKind: 'block' });
            }
            if (b.type === 'heading') {
              if (lastHeading && b.props.level > lastHeading + 1) push({ level: 'info', code: 'heading-order', message: `Heading jumps from H${lastHeading} to H${b.props.level}.`, nodeId: id, nodeKind: 'block' });
              lastHeading = b.props.level;
            }
            checkTags(b.props.html, nested, id, 'block');
            break;
          }
          case 'menu':
            b.props.items.forEach((it) => {
              textChars += it.text.length;
              const p = linkProblem(it.href);
              if (p) push({ level: 'error', code: p === 'empty' ? 'link-empty' : 'link-invalid', message: `Menu item "${it.text}" ${p === 'empty' ? 'has no link' : 'has an invalid link'}.`, nodeId: id, nodeKind: 'block' });
            });
            break;
          case 'social':
            b.props.icons.forEach((ic) => {
              if (ic.network === 'email') return;
              const p = linkProblem(ic.href);
              const bare = /^https?:\/\/[^/]+\/?$/.test(ic.href.trim());
              if (p || bare) push({ level: p === 'invalid' ? 'error' : 'warning', code: p === 'invalid' ? 'link-invalid' : 'link-empty', message: `The ${ic.network} icon links to ${ic.href || 'nothing'}, not a profile.`, nodeId: id, nodeKind: 'block' });
            });
            break;
          case 'field':
          case 'repeater':
          case 'table':
            textChars += 80;
            if (b.type === 'field') checkTags(`{{${b.props.path.includes('.') ? b.props.path : `${prefix}.${b.props.path}`}}}`, nested, id, 'block');
            break;
          case 'timer':
            if (!b.props.endAt) push({ level: 'error', code: 'timer-end', message: 'Countdown timer has no end time.', nodeId: id, nodeKind: 'block' });
            break;
          case 'html':
            textChars += stripTags(b.props.html).length;
            images += (b.props.html.match(/<img\b/gi) ?? []).length;
            break;
        }
      })
    );
  });

  if (images > 0 && textChars / images < 120) {
    push({ level: 'warning', code: 'image-ratio', message: `${images} image${images > 1 ? 's' : ''} and little text (${textChars} characters). Image-heavy emails are more likely to land in spam; aim for at least 60% text.`, nodeKind: 'body' });
  }

  if (opts.html) {
    const kb = Math.round((new TextEncoder().encode(opts.html).length / 1024) * 10) / 10;
    if (kb > GMAIL_CLIP_KB) push({ level: 'error', code: 'size', message: `The email is ${kb} KB. Gmail cuts off anything over ${GMAIL_CLIP_KB} KB and hides the rest behind a link.`, nodeKind: 'body' });
    else if (kb > GMAIL_CLIP_KB * 0.8) push({ level: 'warning', code: 'size', message: `The email is ${kb} KB, close to Gmail's ${GMAIL_CLIP_KB} KB cutoff.`, nodeKind: 'body' });
  }

  const order: Record<IssueLevel, number> = { error: 0, warning: 1, info: 2 };
  return issues.sort((a, b) => order[a.level] - order[b.level]);
}
