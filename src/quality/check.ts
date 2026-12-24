/**
 * Quality and accessibility checks for a design (and, optionally, its
 * rendered HTML): alt text, links, colour contrast, image-to-text balance,
 * Gmail clipping, unknown merge tags.
 */
import type { Rgba, FoundIssue } from "../types/internal";
import type { NodeKind } from "../types/enums";
import type { DataSchema } from "../types/data";
import type { Block, EmailDesign, Row } from "../types/design";
import type { CheckOptions, Issue, IssueFix } from "../types/quality";
import type { Text } from "../types/text";
import { isImageData } from '../data/format';
import { GMAIL_CLIP_KB } from '../render/render';
import { translationStatus } from '../api/translations';
import { FILTER_NAMES, isFormatFilter, mergeTagRe, parseFilters } from '../data/filters';
import { BLOCK_NAMES, english, text as tx } from '../text';
import { BlockType, Direction, IssueCode, IssueLevel, KnownFieldType, RepeaterLayout, SocialNetwork, LinkProblem } from "../types/enums";

const validTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};
const validCurrency = (c: string) => {
  if (!/^[a-z]{3}$/i.test(c)) return false;
  try {
    new Intl.NumberFormat('en', { style: 'currency', currency: c });
    return true;
  } catch {
    return false;
  }
};
const validUnit = (u: string) => {
  try {
    new Intl.NumberFormat('en', { style: 'unit', unit: u });
    return true;
  } catch {
    return false;
  }
};
/** Text smaller than this is hard to read on phones (iOS enlarges anything under 13px). */
export const MIN_TEXT_PX = 14;
/** Buttons shorter than this are hard to tap (Apple and Android guidance); under 24px fails WCAG 2.5.8. */
export const MIN_TAP_PX = 44;

/** Top and bottom of a CSS padding shorthand, in px ("12px 24px" -> [12, 12]). */
export function paddingY(p: string | undefined | null): [number, number] {
  const v = String(p ?? '').trim().split(/\s+/).map((x) => parseFloat(x) || 0);
  if (!v.length) return [0, 0];
  return [v[0], v.length >= 3 ? v[2] : v[0]];
}

/** Rendered height of a button: line height (MJML's 120%) plus vertical padding. */
export function buttonHeight(fontSize: number, innerPadding: string): number {
  const [t, b] = paddingY(innerPadding);
  return Math.round(fontSize * 1.2 + t + b);
}

/** A padding shorthand whose top and bottom are raised so the button reaches `target` px. */
function tallerPadding(fontSize: number, innerPadding: string, target: number): string {
  const v = String(innerPadding ?? '').trim().split(/\s+/).map((x) => parseFloat(x) || 0);
  const [t, b] = paddingY(innerPadding);
  const extra = Math.ceil((target - buttonHeight(fontSize, innerPadding)) / 2);
  const top = t + extra;
  const bottom = b + extra;
  const right = v.length >= 2 ? v[1] : v[0] ?? 0;
  const left = v.length >= 4 ? v[3] : right;
  return `${top}px ${right}px ${bottom}px ${left}px`;
}

// ---- colour maths (WCAG 2.1) ----

function parseColorA(c: string | undefined | null): Rgba | null {
  const s = String(c ?? '').trim().toLowerCase();
  let m = /^#([0-9a-f]{3,4})$/.exec(s);
  if (m) {
    const h = m[1];
    return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16), h[3] ? parseInt(h[3] + h[3], 16) / 255 : 1];
  }
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(s);
  if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16), m[2] ? parseInt(m[2], 16) / 255 : 1];
  m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+%?)\s*)?\)/.exec(s);
  if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4]];
  if (s === 'white') return [255, 255, 255, 1];
  if (s === 'black') return [0, 0, 0, 1];
  if (s === 'transparent') return [0, 0, 0, 0];
  return null;
}

function parseColor(c: string | undefined | null): [number, number, number] | null {
  const v = parseColorA(c);
  return v ? [v[0], v[1], v[2]] : null;
}

/** A semi-transparent colour as it looks over its background. */
function blend(fg: string, bg: string): string {
  const f = parseColorA(fg);
  const b = parseColor(bg);
  if (!f || !b || f[3] >= 1) return fg;
  const mix = (i: number) => Math.round(f[i] * f[3] + b[i] * (1 - f[3]));
  return `rgb(${mix(0)}, ${mix(1)}, ${mix(2)})`;
}

/**
 * WCAG "large text": at least 24px, or at least 18.66px (14pt) when bold.
 * Large text needs 3:1; everything else needs 4.5:1.
 */
export function isLargeText(fontSize: number, fontWeight = 400): boolean {
  return fontSize >= 24 || (fontWeight >= 700 && fontSize >= 18.66);
}

const VAGUE_LINK = /^(click here|here|read more|learn more|more|this link|link|go|details)$/i;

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
  const fa = parseColorA(a);
  if (fa && fa[3] < 1) return contrastRatio(blend(a, b), b);
  const [l1, l2] = [luminance(ca), luminance(cb)].sort((x, y) => y - x);
  return Math.round(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100;
}

// ---- helpers ----

/** Levenshtein distance, for merge tag typo suggestions. */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return prev[b.length];
}

const stripTags = (h: string) => h.replace(/<[^<>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
const isToken = (u: string) => /^\{\{[^}]+\}\}$/.test(u.trim());

function linkProblem(href: string): LinkProblem | null {
  const u = String(href ?? '').trim();
  if (!u || u === '#' || u === 'https://' || u === 'http://') return LinkProblem.Empty;
  if (/\{\{/.test(u)) return null;
  if (/^(https?:\/\/[^\s/$.?#].[^\s]*|mailto:[^\s@]+@[^\s@]+|tel:[+\d\s()-]+)$/i.test(u)) return null;
  return LinkProblem.Invalid;
}

function blockLabel(b: Block): Text {
  return tx(BLOCK_NAMES[b.type] ?? b.type.charAt(0).toUpperCase() + b.type.slice(1));
}

export function checkDesign(design: EmailDesign, opts: CheckOptions = {}): Issue[] {
  const issues: Issue[] = [];
  const body = design.body;
  const seen = new Set<string>();
  const push = (f: FoundIssue) => {
    const { fix, ...rest } = f;
    const i: Issue = { ...rest, message: english(f.text), ...(fix ? { fix: { ...fix, label: english(fix.label), labelText: fix.label } } : {}) };
    // The same message on the same node once is enough.
    const k = `${i.code}|${i.nodeId ?? ''}|${i.message}`;
    if (!seen.has(k)) (seen.add(k), issues.push(i));
  };
  let textChars = 0;
  let images = 0;
  let lastHeading = 0;

  if (body.lang?.trim() && !/^[a-zA-Z]{2,3}([-_][a-zA-Z0-9]{2,8})*$/.test(body.lang.trim()))
    push({ level: IssueLevel.Warning, code: IssueCode.Lang, text: tx('Language "{lang}" isn\'t a language code such as en, de or pt-BR, so the email will be marked as English.', { lang: body.lang }), nodeKind: 'body' });
  else if (!body.lang?.trim() && !opts.lang?.trim())
    push({ level: IssueLevel.Info, code: IssueCode.Lang, text: tx('No language set. Screen readers may read the email with the wrong voice and pronunciation.'), nodeKind: 'body', fix: { label: tx('Set to English'), patch: { lang: 'en' } } });
  const base = (body.lang ?? opts.lang ?? '').trim().toLowerCase().split(/[-_]/)[0];
  if (['ar', 'he', 'fa', 'ur', 'yi', 'ps', 'ckb', 'dv'].includes(base) && body.direction !== Direction.Rtl)
    push({ level: IssueLevel.Warning, code: IssueCode.Lang, text: tx('This language is written right to left, but the email is set to left to right.'), nodeKind: 'body', fix: { label: tx('Switch to right to left'), patch: { direction: 'rtl' } } });
  if (body.fontSize && body.fontSize < MIN_TEXT_PX)
    push({ level: body.fontSize < 12 ? IssueLevel.Warning : IssueLevel.Info, code: IssueCode.SmallText, text: tx('Default text size is {size}px; aim for at least {min}px so it reads well on phones.', { size: body.fontSize, min: MIN_TEXT_PX }), nodeKind: 'body', fix: { label: tx('Make it {size}px', { size: MIN_TEXT_PX }), patch: { fontSize: MIN_TEXT_PX } } });
  if (!body.preheader?.trim()) push({ level: IssueLevel.Info, code: IssueCode.Preheader, text: tx('No preheader. Inboxes will show the first words of the email instead.'), nodeKind: 'body' });

  const known = new Set(opts.knownTags ?? []);
  const prefix = opts.tokenPrefix || 'item';
  const fieldIds = new Set(['name', 'id', 'url', 'group', 'created_at', 'updated_at', ...(opts.schema?.fields ?? []).map((f) => f.id)]);
  const childIds = new Set(['name', 'id', 'url', 'index', ...(opts.schema?.childFields ?? []).map((f) => f.id), ...Object.values(opts.schema?.relations ?? {}).flatMap((r) => r.fields.map((f) => f.id)), 'email', 'title', 'photo', 'image', 'color', 'value', 'author', 'body', 'kind']);
  const globals = new Set((opts.schema?.globals ?? []).map((g) => g.namespace));
  // Every tag the data can fill, for "did you mean" suggestions.
  const globalKeys = (opts.schema?.globals ?? []).flatMap((g) => g.keys.map((k) => `${g.namespace}.${k.key}`));
  const candidates = (nested: boolean) => [
    ...[...fieldIds].map((f) => `${prefix}.${f}`),
    ...(nested ? [...childIds].map((f) => `${prefix}.${f}`) : []),
    ...[...fieldIds].map((f) => `parent.${f}`).filter(() => nested),
    ...globalKeys,
    ...known,
  ];
  const suggest = (path: string, nested: boolean): string | null => {
    const lower = path.toLowerCase();
    let best: string | null = null;
    let bestD = 3;
    for (const c of new Set(candidates(nested))) {
      if (c === path) return null;
      const d = c.toLowerCase() === lower ? 0 : editDistance(lower, c.toLowerCase());
      if (d < bestD || (d === bestD && best && c.length < best.length)) (best = c), (bestD = d);
    }
    // Short names need a closer match to count as a typo.
    return best && (bestD === 0 || bestD <= Math.min(2, Math.floor(path.length / 4))) ? best : null;
  };
  /** Formats on a merge tag: known filter names, a real time zone and currency code. */
  const checkFilters = (path: string, part: string, nodeId: string, kind: typeof NodeKind.Row | typeof NodeKind.Block) => {
    for (const f of parseFilters(part)) {
      if (!(FILTER_NAMES as readonly string[]).includes(f.name)) {
        push({ level: IssueLevel.Warning, code: IssueCode.MergeTag, text: tx('{tag} uses an unknown format "{format}", so it is ignored. Formats: {formats}.', { tag: `{{${path}}}`, format: f.name, formats: FILTER_NAMES.join(', ') }), nodeId, nodeKind: kind });
        continue;
      }
      if (f.name === 'date' && f.args[1] && !validTimeZone(f.args[1]))
        push({ level: IssueLevel.Warning, code: IssueCode.MergeTag, text: tx('{tag} names the time zone "{zone}", which doesn\'t exist. Use an IANA name such as "Europe/London".', { tag: `{{${path}}}`, zone: f.args[1] }), nodeId, nodeKind: kind });
      if ((f.name === 'currency' || f.name === 'accounting') && f.args[0] && !/^\d+$/.test(f.args[0]) && !validCurrency(f.args[0]))
        push({ level: IssueLevel.Warning, code: IssueCode.MergeTag, text: tx('{tag} names the currency "{currency}", which isn\'t a currency code. Use a code such as "USD" or "EUR".', { tag: `{{${path}}}`, currency: f.args[0] }), nodeId, nodeKind: kind });
      if (f.name === 'unit' && (!f.args[0] || !validUnit(f.args[0])))
        push({ level: IssueLevel.Warning, code: IssueCode.MergeTag, text: tx('{tag} needs a unit such as "kilometer", "kilogram" or "hour".', { tag: `{{${path}}}` }), nodeId, nodeKind: kind });
      if (opts.schema && isFormatFilter(f)) {
        const key = path.split('.').slice(1).join('.');
        const type = opts.schema.fields.find((x) => x.id === key)?.type ?? opts.schema.childFields?.find((x) => x.id === key)?.type;
        const dateish = type === KnownFieldType.Date || type === KnownFieldType.Datetime || type === KnownFieldType.DateRange || type === KnownFieldType.Audit;
        const numberish = type === KnownFieldType.Number || type === KnownFieldType.Rating || type === KnownFieldType.Progress || type === 'formula';
        if (type && f.name === 'date' && !dateish && type !== KnownFieldType.Text && type !== 'formula')
          push({ level: IssueLevel.Warning, code: IssueCode.MergeTag, text: tx('{tag} has a date format, but the field isn\'t a date, so it shows as it is.', { tag: `{{${path}}}` }), nodeId, nodeKind: kind });
        if (type && f.name !== 'date' && !numberish && type !== KnownFieldType.Text)
          push({ level: IssueLevel.Warning, code: IssueCode.MergeTag, text: tx('{tag} has a number format, but the field isn\'t a number, so it shows as it is.', { tag: `{{${path}}}` }), nodeId, nodeKind: kind });
      }
    }
  };

  /** Merge tag checks on some props of a node; fixes rewrite the prop they were found in. */
  const checkTags = (props: Record<string, string | undefined>, nested: boolean, nodeId: string, kind: typeof NodeKind.Row | typeof NodeKind.Block) => {
    for (const [prop, raw] of Object.entries(props)) {
      const text = String(raw ?? '');
      if (!text.includes('{')) continue;
      const fixWith = (from: string, to: string) => (kind === 'block' && prop !== '_path' ? { label: tx('Use {tag}', { tag: to }), patch: { [prop]: text.split(from).join(to) } } : undefined);
      // Broken braces: these show up in the email as written.
      const plain = text.replace(/<[^>]+>/g, ' ');
      if (/\{\{(?![^{}]*\}\})/.test(plain)) push({ level: IssueLevel.Warning, code: IssueCode.MergeTag, text: tx('A merge tag opens with {{ but never closes with }}, so it will show as written.'), nodeId, nodeKind: kind });
      for (const m of plain.matchAll(/(?<!\{)\{(?!\{)\s*([a-zA-Z_][\w.\-]*)\s*\}\}/g)) push({ level: IssueLevel.Warning, code: IssueCode.MergeTag, text: tx('"{tag}" is missing a {{ at the start, so it will show as written.', { tag: m[0] }), nodeId, nodeKind: kind, fix: fixWith(m[0], `{{${m[1]}}}`) });
      for (const m of plain.matchAll(/\{\{\s*([a-zA-Z_][\w.\-]*)\s*\}(?!\})/g)) push({ level: IssueLevel.Warning, code: IssueCode.MergeTag, text: tx('"{tag}" is missing a }} at the end, so it will show as written.', { tag: m[0] }), nodeId, nodeKind: kind, fix: fixWith(m[0], `{{${m[1]}}}`) });
      for (const m of plain.matchAll(/\{\{([^{}]*)\}\}/g)) {
        const whole = m[1].trim();
        const bar = whole.indexOf('|');
        const inner = (bar >= 0 ? whole.slice(0, bar) : whole).trim();
        if (bar >= 0 && /^[a-zA-Z_][\w.\-]*$/.test(inner)) checkFilters(inner, whole.slice(bar).replace(/&quot;/g, '"').replace(/&#39;/g, "'"), nodeId, kind);
        if (!whole) push({ level: IssueLevel.Warning, code: IssueCode.MergeTag, text: tx('An empty merge tag {{ }} will show as written.'), nodeId, nodeKind: kind });
        else if (!/^[a-zA-Z_][\w.\-]*$/.test(inner) && !/^[#/^>!]/.test(inner) && !/^(else|this)\b/.test(inner))
          push({ level: IssueLevel.Warning, code: IssueCode.MergeTag, text: /\s/.test(inner) ? tx('Merge tag {tag} has a space, which a tag can\'t hold, so it won\'t be filled.', { tag: `{{${inner}}}` }) : tx('Merge tag {tag} has characters a tag can\'t hold, so it won\'t be filled.', { tag: `{{${inner}}}` }), nodeId, nodeKind: kind });
        else if (/\.\.|\.$/.test(inner)) push({ level: IssueLevel.Warning, code: IssueCode.MergeTag, text: tx('Merge tag {tag} has an empty part, so it won\'t be filled.', { tag: `{{${inner}}}` }), nodeId, nodeKind: kind });
      }
      for (const m of text.matchAll(mergeTagRe())) {
        const path = m[1];
        // Fixes keep the tag's formats: {{Item.due | date: "long"}} → {{item.due | date: "long"}}.
        const tagOf = (p: string) => `{{${p}${m[2]?.trim() ? ` ${m[2].trim()}` : ''}}}`;
        if (!/^[a-zA-Z_]/.test(path)) continue;
        if (known.has(path) || ['index', 'count', 'total'].includes(path)) continue;
        const parts = path.split('.');
        const [ns, key] = [parts[0], parts.slice(1).join('.')];
        // Tags are case-sensitive: {{Item.Name}} is not {{item.name}}.
        if (ns !== prefix && ns.toLowerCase() === prefix.toLowerCase()) {
          const to = `${prefix}.${key}`;
          push({ level: IssueLevel.Warning, code: IssueCode.MergeTag, text: tx('Merge tags are case-sensitive: {tag} won\'t be filled. Did you mean {suggestion}?', { tag: `{{${path}}}`, suggestion: `{{${to}}}` }), nodeId, nodeKind: kind, fix: fixWith(m[0], tagOf(to)) });
          continue;
        }
        if (!opts.schema) {
          if (!path.includes('.')) push({ level: IssueLevel.Info, code: IssueCode.MergeTag, text: tx('{tag} has no namespace such as {prefix}. Make sure your send pipeline fills it, or add it to the known tags.', { tag: `{{${path}}}`, prefix }), nodeId, nodeKind: kind });
          continue;
        }
        let ok = true;
        if (!path.includes('.')) ok = false;
        else if (ns === prefix) ok = nested ? childIds.has(key) || fieldIds.has(key) : fieldIds.has(key);
        else if (ns === 'parent') ok = fieldIds.has(key);
        else if (globals.has(ns)) ok = !globalKeys.length || globalKeys.includes(path) || !(opts.schema?.globals ?? []).find((g) => g.namespace === ns)?.keys.length;
        else {
          const s = suggest(path, nested);
          push({ level: s ? IssueLevel.Warning : IssueLevel.Info, code: IssueCode.MergeTag, text: s ? tx('Merge tag {tag} isn\'t one of the data\'s tags. Did you mean {suggestion}?', { tag: `{{${path}}}`, suggestion: `{{${s}}}` }) : tx('Merge tag {tag} isn\'t one of the editor\'s tags; make sure your send pipeline fills it.', { tag: `{{${path}}}` }), nodeId, nodeKind: kind, ...(s ? { fix: fixWith(m[0], tagOf(s)) } : {}) });
          continue;
        }
        if (ok) continue;
        const s = !path.includes('.') && fieldIds.has(path) ? `${prefix}.${path}` : suggest(path, nested);
        push({
          level: IssueLevel.Warning,
          code: IssueCode.MergeTag,
          text: !path.includes('.')
            ? s ? tx('Merge tag {tag} doesn\'t match a tag, so it will be empty. Did you mean {suggestion}?', { tag: `{{${path}}}`, suggestion: `{{${s}}}` }) : tx('Merge tag {tag} doesn\'t match a tag, so it will be empty.', { tag: `{{${path}}}` })
            : s ? tx('Merge tag {tag} doesn\'t match a field, so it will be empty. Did you mean {suggestion}?', { tag: `{{${path}}}`, suggestion: `{{${s}}}` }) : tx('Merge tag {tag} doesn\'t match a field, so it will be empty.', { tag: `{{${path}}}` }),
          nodeId,
          nodeKind: kind,
          ...(s ? { fix: fixWith(m[0], tagOf(s)) } : {}),
        });
      }
    }
  };

  const contrast = (fg: string, bg: string, size: number, weight: number, what: Text, nodeId: string) => {
    const r = contrastRatio(blend(fg, bg), bg);
    const need = isLargeText(size, weight) ? 3 : 4.5;
    if (r !== null && r < need) push({ level: IssueLevel.Warning, code: IssueCode.Contrast, text: tx('{what} contrast is {ratio}:1 against its background; aim for at least {need}:1.', { what, ratio: r, need }), nodeId, nodeKind: 'block' });
  };
  /** Only text the block sizes itself; text that inherits the body size is covered by the body check. */
  const small = (size: number | undefined, what: Text, nodeId: string) => {
    if (!size || size >= MIN_TEXT_PX) return;
    push({ level: size < 12 ? IssueLevel.Warning : IssueLevel.Info, code: IssueCode.SmallText, text: tx('{what} is {size}px; aim for at least {min}px so it reads well on phones.', { what, size, min: MIN_TEXT_PX }), nodeId, nodeKind: 'block', fix: { label: tx('Make it {size}px', { size: MIN_TEXT_PX }), patch: { fontSize: MIN_TEXT_PX } } });
  };
  // Inline colours inside rich text (spans the author coloured), and links.
  const inlineColors = (html: string) => [...String(html ?? '').matchAll(/(?<![-\w])color:\s*(#[0-9a-f]{3,8}|rgba?\([^)]*\))/gi)].map((m) => m[1]);
  const vagueLinks = (html: string, nodeId: string) => {
    for (const m of String(html ?? '').matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)) {
      const text = stripTags(m[1]);
      if (VAGUE_LINK.test(text)) push({ level: IssueLevel.Info, code: IssueCode.LinkText, text: tx('Link text "{text}" doesn\'t say where it goes; screen reader users often list links on their own.', { text }), nodeId, nodeKind: 'block' });
    }
  };

  const bgOf = (row: Row, colBg: string, blockBg: string) => blockBg || colBg || row.props.contentBackgroundColor || body.contentBackgroundColor || row.props.backgroundColor || body.backgroundColor || '#ffffff';

  design.rows.forEach((row) => {
    const nested = !!row.repeat || !!(row.group && design.groups?.[row.group]?.repeat);
    const blocks = row.columns.flatMap((c) => c.blocks);
    // Columns kept side by side on phones: on a 320px screen each one gets a share of what is left after the row's padding.
    if (row.props.stackOnMobile === false && row.columns.length >= 3) {
      const sum = row.cells.reduce((a, b) => a + b, 0) || 1;
      const narrowest = Math.round((Math.min(...row.cells) / sum) * (320 - 16) - 20);
      if (narrowest < 80) push({ level: IssueLevel.Warning, code: IssueCode.NarrowColumns, text: tx('This row keeps {n} columns side by side on phones, so the narrowest is about {px}px wide on a small phone. Let the columns stack, or use fewer of them.', { n: row.columns.length, px: Math.max(0, narrowest) }), nodeId: row.id, nodeKind: 'row' });
    }
    if (!blocks.length) push({ level: IssueLevel.Info, code: IssueCode.EmptyRow, text: tx('Empty row: it adds space but no content.'), nodeId: row.id, nodeKind: 'row', fix: { label: tx('Remove row'), remove: true } });
    row.columns.forEach((col) =>
      col.blocks.forEach((b) => {
        const bg = bgOf(row, col.props.backgroundColor, (b.props as { backgroundColor?: string }).backgroundColor ?? '');
        const id = b.id;
        switch (b.type) {
          case BlockType.Image: {
            images++;
            if (!b.props.src) push({ level: IssueLevel.Error, code: IssueCode.ImageSrc, text: tx('Image has no source.'), nodeId: id, nodeKind: 'block' });
            else if (isImageData(b.props.src)) push({ level: IssueLevel.Warning, code: IssueCode.ImageSrc, text: tx("This image is stored inside the email. Gmail and some other apps won't show it; use an image with a web address."), nodeId: id, nodeKind: 'block' });
            if (!b.props.decorative && !b.props.alt.trim()) push({ level: IssueLevel.Warning, code: IssueCode.ImageAlt, text: tx('Image has no alt text. Screen readers, and readers with images off, get nothing. If it is decorative, mark it so.'), nodeId: id, nodeKind: 'block', fix: { label: tx('Mark as decorative'), patch: { decorative: true } } });
            else if (!b.props.decorative && /\.(png|jpe?g|gif|webp|svg)$/i.test(b.props.alt.trim())) push({ level: IssueLevel.Warning, code: IssueCode.ImageAlt, text: tx('Alt text "{alt}" looks like a file name; describe the image instead.', { alt: b.props.alt }), nodeId: id, nodeKind: 'block' });
            if (b.props.href) {
              const p = linkProblem(b.props.href);
              if (p === LinkProblem.Invalid) push({ level: IssueLevel.Error, code: IssueCode.LinkInvalid, text: tx('Image link "{href}" is not a valid URL.', { href: b.props.href }), nodeId: id, nodeKind: 'block' });
            }
            checkTags({ src: b.props.src, href: b.props.href, alt: b.props.alt }, nested, id, 'block');
            break;
          }
          case BlockType.Video:
            images++;
            if (!b.props.url) push({ level: IssueLevel.Error, code: IssueCode.LinkEmpty, text: tx('Video has no URL.'), nodeId: id, nodeKind: 'block' });
            break;
          case BlockType.Button: {
            textChars += b.props.text.length;
            const p = linkProblem(b.props.href);
            if (p) push({ level: IssueLevel.Error, code: p === LinkProblem.Empty ? IssueCode.LinkEmpty : IssueCode.LinkInvalid, text: p === LinkProblem.Empty ? tx('Button "{text}" has no link.', { text: b.props.text }) : tx('Button link "{href}" is not a valid URL.', { href: b.props.href }), nodeId: id, nodeKind: 'block' });
            contrast(b.props.textColor, blend(b.props.buttonColor, bg), b.props.fontSize, b.props.fontWeight, tx('Button text'), id);
            if (VAGUE_LINK.test(b.props.text.trim())) push({ level: IssueLevel.Info, code: IssueCode.LinkText, text: tx('Button text "{text}" doesn\'t say what happens; try something like "View your quote".', { text: b.props.text }), nodeId: id, nodeKind: 'block' });
            small(b.props.fontSize, tx('Button text'), id);
            const h = buttonHeight(b.props.fontSize, b.props.innerPadding);
            if (h < MIN_TAP_PX)
              push({ level: h < 24 ? IssueLevel.Warning : IssueLevel.Info, code: IssueCode.TapTarget, text: tx('Button is about {h}px tall; aim for at least {min}px so it\'s easy to tap.', { h, min: MIN_TAP_PX }), nodeId: id, nodeKind: 'block', fix: { label: tx('Make it {h}px tall', { h: MIN_TAP_PX }), patch: { innerPadding: tallerPadding(b.props.fontSize, b.props.innerPadding, MIN_TAP_PX) } } });
            checkTags({ text: b.props.text, href: b.props.href }, nested, id, 'block');
            break;
          }
          case BlockType.Text:
          case BlockType.Heading: {
            const t = stripTags(b.props.html);
            textChars += t.length;
            const color = b.props.color || body.textColor;
            const weight = b.type === 'heading' ? b.props.fontWeight ?? 700 : 400;
            const size = b.props.fontSize || body.fontSize || 14;
            contrast(color, bg, size, weight, blockLabel(b), id);
            if (b.type === 'text') small(b.props.fontSize, tx('Text'), id);
            for (const c of inlineColors(b.props.html)) contrast(c, bg, size, weight, b.type === 'heading' ? tx('Coloured text in this heading') : tx('Coloured text in this text block'), id);
            if (/<a\b/i.test(b.props.html) && body.linkColor) contrast(body.linkColor, bg, size, weight, tx('Link'), id);
            vagueLinks(b.props.html, id);
            for (const m of b.props.html.matchAll(/href="([^"]*)"/g)) {
              const p = linkProblem(m[1]);
              if (p) push({ level: IssueLevel.Error, code: p === LinkProblem.Empty ? IssueCode.LinkEmpty : IssueCode.LinkInvalid, text: p === LinkProblem.Empty ? tx('A link in this text has no address.') : tx('Link "{href}" is not a valid URL.', { href: m[1] }), nodeId: id, nodeKind: 'block' });
            }
            if (b.type === 'heading') {
              if (lastHeading && b.props.level > lastHeading + 1) push({ level: IssueLevel.Info, code: IssueCode.HeadingOrder, text: tx('Heading jumps from H{from} to H{to}.', { from: lastHeading, to: b.props.level }), nodeId: id, nodeKind: 'block', fix: { label: tx('Make it H{level}', { level: lastHeading + 1 }), patch: { level: lastHeading + 1 } } });
              lastHeading = b.props.level;
            }
            checkTags({ html: b.props.html }, nested, id, 'block');
            break;
          }
          case BlockType.Menu:
            contrast(b.props.color || body.textColor, bg, b.props.fontSize, 400, tx('Menu text'), id);
            small(b.props.fontSize, tx('Menu text'), id);
            b.props.items.forEach((it) => {
              textChars += it.text.length;
              const p = linkProblem(it.href);
              if (p) push({ level: IssueLevel.Error, code: p === LinkProblem.Empty ? IssueCode.LinkEmpty : IssueCode.LinkInvalid, text: p === LinkProblem.Empty ? tx('Menu item "{text}" has no link.', { text: it.text }) : tx('Menu item "{text}" has an invalid link.', { text: it.text }), nodeId: id, nodeKind: 'block' });
            });
            break;
          case BlockType.Social:
            b.props.icons.forEach((ic) => {
              if (ic.network === SocialNetwork.Email) return;
              const p = linkProblem(ic.href);
              const bare = /^https?:\/\/[^/]+\/?$/.test(ic.href.trim());
              if (p || bare) push({ level: p === LinkProblem.Invalid ? IssueLevel.Error : IssueLevel.Warning, code: p === LinkProblem.Invalid ? IssueCode.LinkInvalid : IssueCode.LinkEmpty, text: ic.href ? tx('The {network} icon links to {href}, not a profile.', { network: ic.network, href: ic.href }) : tx('The {network} icon has no link.', { network: ic.network }), nodeId: id, nodeKind: 'block' });
            });
            break;
          case BlockType.Table:
            contrast(b.props.color || body.textColor, bg, b.props.fontSize, 400, tx('Table text'), id);
            if (b.props.showHeader) contrast(b.props.headerColor || b.props.color || body.textColor, blend(b.props.headerBackground || bg, bg), b.props.fontSize, b.props.headerFontWeight, tx('Table header'), id);
            if (b.props.stripe && b.props.stripeColor) contrast(b.props.color || body.textColor, blend(b.props.stripeColor, bg), b.props.fontSize, 400, tx('Striped table rows'), id);
            b.props.rows.flat().forEach((cell) => vagueLinks(cell, id));
            small(b.props.fontSize, tx('Table text'), id);
            if (!b.props.showHeader && b.props.rows.length > 1 && (b.props.rows[0]?.length ?? 0) > 1)
              push({ level: IssueLevel.Info, code: IssueCode.TableHeader, text: tx("Table has no header row, so screen readers can't say what each column holds."), nodeId: id, nodeKind: 'block', fix: { label: tx('Show header row'), patch: { showHeader: true } } });
            else if (b.props.showHeader && b.props.headers.some((h) => !stripTags(h)))
              push({ level: IssueLevel.Info, code: IssueCode.TableHeader, text: tx('Some table header cells are empty; give every column a name.'), nodeId: id, nodeKind: 'block' });
            textChars += 80;
            break;
          case BlockType.Field:
          case BlockType.Repeater:
            textChars += 80;
            if (b.type === 'field') checkTags({ _path: `{{${b.props.path.includes('.') ? b.props.path : `${prefix}.${b.props.path}`}}}` }, nested, id, 'block');
            if (b.type === 'repeater' && b.props.layout !== RepeaterLayout.List) {
              const onPhones = b.props.columns.filter((c) => !c.hideOnMobile).length;
              if (onPhones >= 5) push({ level: IssueLevel.Warning, code: IssueCode.NarrowColumns, text: tx('This table shows {n} columns on phones, which is more than fit on a small phone. Hide the less important ones on mobile.', { n: onPhones }), nodeId: id, nodeKind: 'block' });
            }
            break;
          case BlockType.Timer:
            if (!b.props.endAt) push({ level: IssueLevel.Error, code: IssueCode.TimerEnd, text: tx('Countdown timer has no end time.'), nodeId: id, nodeKind: 'block' });
            break;
          case BlockType.Html:
            textChars += stripTags(b.props.html).length;
            images += (b.props.html.match(/<img\b/gi) ?? []).length;
            break;
        }
      })
    );
  });

  if (images > 0 && textChars / images < 120) {
    push({ level: IssueLevel.Warning, code: IssueCode.ImageRatio, text: images > 1 ? tx('{n} images and little text ({chars} characters). Image-heavy emails are more likely to land in spam; aim for at least 60% text.', { n: images, chars: textChars }) : tx('1 image and little text ({chars} characters). Image-heavy emails are more likely to land in spam; aim for at least 60% text.', { chars: textChars }), nodeKind: 'body' });
  }

  if (opts.html) {
    const kb = Math.round((new TextEncoder().encode(opts.html).length / 1024) * 10) / 10;
    if (kb > GMAIL_CLIP_KB) push({ level: IssueLevel.Error, code: IssueCode.Size, text: tx('The email is {kb} KB. Gmail cuts off anything over {max} KB and hides the rest behind a link.', { kb, max: GMAIL_CLIP_KB }), nodeKind: 'body' });
    else if (kb > GMAIL_CLIP_KB * 0.8) push({ level: IssueLevel.Warning, code: IssueCode.Size, text: tx('The email is {kb} KB, close to Gmail\'s {max} KB cutoff.', { kb, max: GMAIL_CLIP_KB }), nodeKind: 'body' });
  }

  // Language versions: untranslated or outdated fields, and translations that lost a merge tag.
  for (const [code, v] of Object.entries(design.translations ?? {})) {
    const name = v.name || code;
    const st = translationStatus(design, code);
    if (st.missing) push({ level: IssueLevel.Warning, code: IssueCode.Translation, text: tx('{language}: {missing} of {total} fields not translated yet. Readers see the main language there.', { language: name, missing: st.missing, total: st.total }), nodeKind: 'body' });
    if (st.outdated) push({ level: IssueLevel.Warning, code: IssueCode.Translation, text: st.outdated > 1 ? tx('{language}: {n} translations out of date. The main text changed since.', { language: name, n: st.outdated }) : tx('{language}: 1 translation out of date. The main text changed since.', { language: name }), nodeKind: 'body' });
    const tagsOf = (x: unknown) => new Set([...JSON.stringify(x ?? '').matchAll(/\{\{\s*([\w.\-]+)\s*(?:\|[^{}]*)?\}\}/g)].map((m) => m[1]));
    for (const f of st.fields) {
      if (f.text === undefined) continue;
      const have = tagsOf(f.text);
      const lost = [...tagsOf(f.source)].filter((tag) => !have.has(tag));
      if (lost.length) {
        const dot = f.key.lastIndexOf('.');
        const nodeId = f.key.startsWith('email.') ? undefined : f.key.slice(0, dot);
        push({ level: IssueLevel.Warning, code: IssueCode.Translation, text: tx('{language} version of {where} is missing {tags}.', { language: name, where: f.whereText ?? f.where, tags: lost.map((x) => `{{${x}}}`).join(', ') }), ...(nodeId ? { nodeId, nodeKind: 'block' as const } : { nodeKind: 'body' as const }) });
      }
    }
  }

  const order: Record<IssueLevel, number> = { error: 0, warning: 1, info: 2 };
  return issues.sort((a, b) => order[a.level] - order[b.level]);
}
