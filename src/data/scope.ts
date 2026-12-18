/**
 * Data scope for rendering: which item the merge tags point at (the email's
 * item, or the current row inside a repeater), plus path lookup, array
 * sources, filters, sorting and display conditions.
 */
import type { Condition, ConditionRule, DataItem, DataSource, FieldValue, FormatContext, NumberSpec, RenderData, Scope, SortSpec, TagFilter } from '../types';
import { contextLocale, escapeHtml, formatValue, formatDate, valueDate } from './format';
import { formatNumberIn } from './dates';
import { mergeTagRe, parseFilters, isFormatFilter } from './filters';
import { ConditionMatch, ConditionOp, FieldRenderer, KnownFieldType, NumberStyle, SortDirection, UnitDisplay } from "../types/enums";

export const DEFAULT_ITEM_PREFIXES = ['item'];

export function rootScope(data: RenderData): Scope {
  return { item: data.item, root: data };
}

export function childScope(parent: Scope, item: DataItem, index: number): Scope {
  return { item, root: parent.root, parent, index };
}

export function formatContext(scope: Scope): FormatContext {
  const r = scope.root;
  return { locale: r.locale, timezone: r.timezone, calendar: r.calendar, numbering: r.numbering, dateFormat: r.dateFormat, currency: r.currency };
}

const text = (id: string, t: unknown, type = 'text'): FieldValue => ({ id, type, text: t == null ? '' : String(t) });

function prefixes(scope: Scope): string[] {
  return scope.root.itemPrefixes?.length ? scope.root.itemPrefixes : DEFAULT_ITEM_PREFIXES;
}

/** Strip an item prefix ("item.status" → "status"); null when the path has none. */
function stripItemPrefix(scope: Scope, path: string): string | null {
  for (const p of prefixes(scope)) if (path.startsWith(p + '.')) return path.slice(p.length + 1);
  return null;
}

/**
 * Resolve a data path to a field value.
 * Paths: "<fieldId>", "name", "id", "url", "group", "created_at", "updated_at",
 * any of those behind an item prefix ("item.status", "record.status"),
 * "<globalNamespace>.<key>" ("company.name"), "parent.<path>", "index".
 */
export function resolvePath(scope: Scope, rawPath: string): FieldValue | undefined {
  const path = rawPath.trim();
  if (path.startsWith('parent.')) return scope.parent ? resolvePath(scope.parent, path.slice(7)) : undefined;
  if (path === 'index') return text('index', (scope.index ?? 0) + 1, 'number');
  if (scope.extra && path in scope.extra) return text(path, scope.extra[path]);

  const stripped = stripItemPrefix(scope, path);
  if (stripped === null) {
    const dot = path.indexOf('.');
    if (dot > 0) {
      const ns = scope.root.globals?.[path.slice(0, dot)];
      if (ns) {
        const v = ns[path.slice(dot + 1)];
        if (v !== undefined && v !== null) return text(path, v);
        return legacy(scope, path);
      }
    }
  }
  const key = stripped ?? path;
  const item = scope.item;
  switch (key) {
    case 'name':
      return text('name', item.name, 'text');
    case 'id':
      return text('id', item.id, 'id');
    case 'url':
      if (!item.fields?.url) return { id: 'url', type: KnownFieldType.Link, text: item.url ?? '', url: item.url };
      break;
    case 'group':
      if (!item.fields?.group) return text('group', item.group?.title ?? '', 'text');
      break;
    case 'created_at':
      return { id: 'created_at', type: KnownFieldType.Audit, text: item.createdAt ?? '', at: item.createdAt, by: item.creator };
    case 'updated_at':
      return { id: 'updated_at', type: KnownFieldType.Audit, text: item.updatedAt ?? '', at: item.updatedAt };
  }
  const fv = item.fields?.[key];
  if (fv) return fv;
  // Only the email's own item may fall back to the flat vars map.
  return scope.parent ? undefined : legacy(scope, path);
}

function legacy(scope: Scope, path: string): FieldValue | undefined {
  const vars = scope.root.vars;
  if (!vars) return undefined;
  if (path in vars) return text(path, vars[path]);
  const key = stripItemPrefix(scope, path) ?? path;
  for (const p of prefixes(scope)) {
    const k = `${p}.${key}`;
    if (k in vars) return text(k, vars[k]);
  }
  return undefined;
}

/** Turn the values of a list field (people, files, tags, labels, mirror) into items. */
export function listItems(fv: FieldValue | undefined): DataItem[] {
  if (!fv) return [];
  if (fv.people?.length)
    return fv.people.map((p) => ({
      id: p.id,
      name: p.name,
      fields: {
        email: { id: 'email', type: 'email', text: p.email ?? '', email: p.email },
        title: text('title', p.title ?? ''),
        photo: { id: 'photo', type: 'files', text: p.photo ?? '', files: p.photo ? [{ name: p.name, url: p.photo, isImage: true }] : [] },
        kind: text('kind', p.kind ?? 'person'),
      },
    }));
  if (fv.files?.length)
    return fv.files.map((f, i) => ({
      id: String(i),
      name: f.name,
      url: f.url,
      fields: {
        url: { id: 'url', type: 'link', text: f.url, url: f.url, urlText: f.name },
        image: { id: 'image', type: 'files', text: f.name, files: [f] },
      },
    }));
  if (fv.mirrored?.length)
    return fv.mirrored.map((m, i) => ({ id: m.itemId || String(i), name: m.text, fields: { value: text('value', m.text) } }));
  const tags =
    fv.tags?.map((t) => ({ name: t.name, color: t.color })) ??
    fv.labels?.map((l) => ({ name: l, color: undefined as string | undefined })) ??
    String(fv.text ?? '')
      .split(',')
      .map((s) => ({ name: s.trim(), color: undefined as string | undefined }))
      .filter((x) => x.name);
  return tags.map((t, i) => ({ id: String(i), name: t.name, fields: { color: { id: 'color', type: 'color', text: t.color ?? '', color: t.color } } }));
}

/** The array a repeater or repeated row loops over, as items. */
export function sourceItems(scope: Scope, source: DataSource): DataItem[] {
  const item = scope.item;
  switch (source.kind) {
    case 'children':
      return item.children ?? [];
    case 'related': {
      const linked = item.related?.[source.field];
      if (linked?.length) return linked;
      return listItems(item.fields?.[source.field]);
    }
    case 'list':
      return listItems(item.fields?.[source.field]);
    case 'updates':
      return (item.updates ?? []).map((u) => ({
        id: u.id,
        name: u.body,
        createdAt: u.createdAt,
        creator: u.creator,
        fields: { author: text('author', u.creator?.name ?? ''), body: { id: 'body', type: 'long_text', text: u.body } },
      }));
    default:
      return [];
  }
}

function valueText(scope: Scope, path: string): string {
  const fv = resolvePath(scope, path);
  if (!fv) return '';
  return fv.label ?? fv.text ?? '';
}

function valueNumber(scope: Scope, path: string): number | null {
  const fv = resolvePath(scope, path);
  if (!fv) return null;
  const f = formatValue(fv, FieldRenderer.Auto, {}, formatContext(scope));
  if (typeof f.number === 'number') return f.number;
  const n = parseFloat(String(fv.text).replace(/[^0-9.\-]/g, ''));
  return isFinite(n) ? n : null;
}

export function evalRule(scope: Scope, rule: ConditionRule): boolean {
  const t = valueText(scope, rule.path).trim();
  const v = String(rule.value ?? '').trim();
  const lc = (s: string) => s.toLowerCase();
  const done = () => {
    const fv = resolvePath(scope, rule.path);
    return !!fv?.isDone || !!fv?.checked || /^(done|complete|completed)$/i.test(t);
  };
  switch (rule.op) {
    case ConditionOp.Eq:
      return lc(t) === lc(v);
    case ConditionOp.Neq:
      return lc(t) !== lc(v);
    case ConditionOp.Contains:
      return lc(t).includes(lc(v));
    case ConditionOp.NotContains:
      return !lc(t).includes(lc(v));
    case ConditionOp.Empty:
      return t === '';
    case ConditionOp.NotEmpty:
      return t !== '';
    case ConditionOp.IsDone:
      return done();
    case ConditionOp.IsNotDone:
      return !done();
    case ConditionOp.Gt:
    case ConditionOp.Gte:
    case ConditionOp.Lt:
    case ConditionOp.Lte: {
      const a = valueNumber(scope, rule.path);
      const b = parseFloat(v);
      if (a === null || !isFinite(b)) return false;
      return rule.op === ConditionOp.Gt ? a > b : rule.op === ConditionOp.Gte ? a >= b : rule.op === ConditionOp.Lt ? a < b : a <= b;
    }
    default:
      return true;
  }
}

export function evalCondition(scope: Scope, cond: Condition | null | undefined): boolean {
  if (!cond || !cond.rules?.length) return true;
  return cond.match === ConditionMatch.Any ? cond.rules.some((r) => evalRule(scope, r)) : cond.rules.every((r) => evalRule(scope, r));
}

export function sortItems(scope: Scope, items: DataItem[], sort: SortSpec | null | undefined): DataItem[] {
  if (!sort?.path) return items;
  const keyed = items.map((it, i) => {
    const s = childScope(scope, it, i);
    return { it, n: valueNumber(s, sort.path), t: valueText(s, sort.path) };
  });
  keyed.sort((a, b) => {
    const c = a.n !== null && b.n !== null ? a.n - b.n : a.t.localeCompare(b.t, undefined, { numeric: true });
    return sort.dir === SortDirection.Desc ? -c : c;
  });
  return keyed.map((k) => k.it);
}

/** Items for a repeat spec: source → filter → sort → limit. */
export function repeatItems(
  scope: Scope,
  spec: { source: DataSource; filter?: Condition | null; sort?: SortSpec | null; limit: number }
): { items: DataItem[]; total: number } {
  let items = sourceItems(scope, spec.source);
  if (spec.filter?.rules?.length) items = items.filter((it, i) => evalCondition(childScope(scope, it, i), spec.filter));
  items = sortItems(scope, items, spec.sort);
  const total = items.length;
  if (spec.limit > 0) items = items.slice(0, spec.limit);
  return { items, total };
}

const BUILTIN_TOKENS = new Set(['index', 'count', 'total', 'name']);

/** True when a merge tag belongs to us (item prefixes, globals, parent, index...). */
export function isOwnToken(scope: Scope, path: string): boolean {
  if (BUILTIN_TOKENS.has(path) || path.startsWith('parent.')) return true;
  if (scope.extra && path in scope.extra) return true;
  if (stripItemPrefix(scope, path) !== null) return true;
  const dot = path.indexOf('.');
  return dot > 0 && !!scope.root.globals?.[path.slice(0, dot)];
}

function numberOf(fv: FieldValue): number | null {
  if (typeof fv.number === 'number' && isFinite(fv.number)) return fv.number;
  if (typeof fv.percent === 'number') return fv.percent;
  if (typeof fv.rating === 'number') return fv.rating;
  const t = String(fv.text ?? '').trim();
  if (!t) return null;
  const n = parseFloat(t.replace(/[^0-9.\-]/g, ''));
  return isFinite(n) ? n : null;
}

function dateOf(fv: FieldValue): { date: Date; hasTime: boolean } | null {
  const v = valueDate(fv);
  if (v) return v;
  const t = String(fv.text ?? '').trim();
  if (!t || /^\d+(\.\d+)?$/.test(t)) return null;
  const d = new Date(t);
  return isNaN(d.getTime()) ? null : { date: d, hasTime: /\d:\d/.test(t) };
}

const intArg = (a: string | undefined) => (a !== undefined && /^\d+$/.test(a.trim()) ? Math.min(20, parseInt(a, 10)) : undefined);

/** One date or number filter on a value; null when the value isn't a date or number. */
function formatWith(fv: FieldValue, f: TagFilter, ctx: FormatContext): string | null {
  const locale = contextLocale(ctx);
  if (f.name === 'date') {
    const v = dateOf(fv);
    if (!v) return null;
    const tz = v.hasTime ? f.args[1] || ctx.timezone : 'UTC';
    return formatDate(v.date, f.args[0] || ctx.dateFormat || 'medium', tz, locale, ctx.now);
  }
  const n = numberOf(fv);
  if (n === null) return null;
  const [a0, a1] = f.args;
  let spec: NumberSpec;
  switch (f.name) {
    case 'number':
      spec = { style: NumberStyle.Number, decimals: intArg(a0) ?? (Number.isInteger(n) ? 0 : 2) };
      break;
    case 'currency':
    case 'accounting': {
      const code = a0 && !/^\d+$/.test(a0) ? a0 : ctx.currency;
      spec = { style: f.name, currency: code || 'USD', decimals: intArg(/^\d+$/.test(a0 ?? '') ? a0 : a1) };
      break;
    }
    case 'percent':
      spec = { style: NumberStyle.Percent, decimals: intArg(a0) };
      break;
    case 'compact':
      spec = { style: NumberStyle.Compact, decimals: intArg(a0) };
      break;
    case 'unit':
      spec = { style: NumberStyle.Unit, unit: a0 || undefined, unitDisplay: a1 === 'long' || a1 === 'narrow' ? a1 : UnitDisplay.Short };
      break;
    default:
      return null;
  }
  return formatNumberIn(n, spec, locale);
}

function caseOf(s: string, name: string, locale: string): string {
  try {
    if (name === 'upper') return s.toLocaleUpperCase(locale.split('-u-')[0]);
    if (name === 'lower') return s.toLocaleLowerCase(locale.split('-u-')[0]);
    if (name === 'capitalize') return s.charAt(0).toLocaleUpperCase(locale.split('-u-')[0]) + s.slice(1);
  } catch {
    /* bad locale: fall through */
  }
  return name === 'upper' ? s.toUpperCase() : name === 'lower' ? s.toLowerCase() : name === 'capitalize' ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/**
 * A merge tag's value with its filters applied ({{item.due | date: "long"}}).
 * Returns HTML when `rich` and no filter changes the text; otherwise plain text
 * in `text` (the caller escapes it).
 */
export function tagValue(scope: Scope, path: string, filterPart: string | undefined, opts: { rich?: boolean } = {}): { text: string; html?: string } {
  const filters = parseFilters(filterPart);
  const fv = resolvePath(scope, path);
  const ctx = formatContext(scope);
  const dflt = filters.find((f) => f.name === 'default');
  let text = '';
  let html: string | undefined;
  if (fv) {
    const fmt = filters.find(isFormatFilter);
    const formatted = fmt ? formatWith(fv, fmt, ctx) : null;
    if (formatted !== null) text = formatted;
    else {
      const f = formatValue(fv, FieldRenderer.Auto, {}, ctx);
      text = f.text;
      if (opts.rich) html = f.html;
    }
  }
  if (!text.trim() && dflt) {
    text = dflt.args[0] ?? '';
    html = undefined;
  }
  const locale = contextLocale(ctx);
  for (const f of filters) {
    if (f.name === 'upper' || f.name === 'lower' || f.name === 'capitalize') {
      text = caseOf(text, f.name, locale);
      html = undefined;
    }
  }
  return { text, html };
}

/**
 * Replace merge tags in an HTML string. Only our namespaces are resolved; any
 * other token (e.g. {{unsubscribe_link}}) is left for the send pipeline.
 * Values are HTML-escaped unless `rich` (then fields use their display style).
 * Tags may carry filters: {{item.due | date: "long"}}, {{item.amount | currency: "EUR"}}.
 */
const RTL_CHAR = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const LTR_CHAR = /[A-Za-z\u00C0-\u024F\u0370-\u052F\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;

/**
 * A value set apart from the text around it, for right-to-left emails: Latin
 * names, dates and ranges ("5 Jan – 31 Mar 2027") would otherwise have their
 * parts reordered by the Arabic or Hebrew around them. dir on a span is read
 * by every client, Outlook included.
 */
export function isolateLtr(html: string, text: string): string {
  return LTR_CHAR.test(text) && !RTL_CHAR.test(text) ? `<span dir="ltr">${html}</span>` : html;
}

export function replaceTokens(html: string, scope: Scope | null, opts: { rich?: boolean; inAttribute?: boolean; isolate?: boolean } = {}): string {
  if (!scope) return html;
  return html.replace(mergeTagRe(), (whole, path: string, filterPart: string) => {
    if (!isOwnToken(scope, path)) return whole;
    // HTML in a text block escapes quotes in filter arguments.
    const fp = filterPart ? decodeQuotes(filterPart) : filterPart;
    if (opts.inAttribute && !fp?.trim()) {
      const fv = resolvePath(scope, path);
      return fv ? escapeHtml(fv.url ?? fv.email ?? fv.text ?? '') : '';
    }
    const v = tagValue(scope, path, fp, { rich: opts.rich && !opts.inAttribute });
    const out = v.html ?? escapeHtml(v.text);
    return opts.isolate && !opts.inAttribute && out ? isolateLtr(out, v.text) : out;
  });
}

/** Plain-text replacement (subject lines, preheader). */
export function replaceTokensText(s: string, scope: Scope | null): string {
  if (!scope) return s;
  return s.replace(mergeTagRe(), (whole, path: string, filterPart: string) => {
    if (!isOwnToken(scope, path)) return whole;
    return tagValue(scope, path, filterPart).text;
  });
}

const decodeQuotes = (s: string) => s.replace(/&quot;|&#34;/g, '"').replace(/&#39;|&apos;/g, "'");
