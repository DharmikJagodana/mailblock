/**
 * Data scope for rendering: which item the merge tags point at (the email's
 * item, or the current row inside a repeater), plus path lookup, array
 * sources, filters, sorting and display conditions.
 */
import type { Condition, ConditionRule, DataSource, SortSpec } from '../schema/types';
import { escapeHtml, formatValue, FormatContext } from './format';
import type { DataItem, FieldValue, RenderData } from './types';

export interface Scope {
  item: DataItem;
  root: RenderData;
  parent?: Scope;
  /** 0-based position inside a repeater. */
  index?: number;
  /** Extra values (count, total) for templates like "and {{count}} more". */
  extra?: Record<string, string>;
}

export const DEFAULT_ITEM_PREFIXES = ['item'];

export function rootScope(data: RenderData): Scope {
  return { item: data.item, root: data };
}

export function childScope(parent: Scope, item: DataItem, index: number): Scope {
  return { item, root: parent.root, parent, index };
}

export function formatContext(scope: Scope): FormatContext {
  return { locale: scope.root.locale, timezone: scope.root.timezone, dateFormat: scope.root.dateFormat };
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
      if (!item.fields?.url) return { id: 'url', type: 'link', text: item.url ?? '', url: item.url };
      break;
    case 'group':
      if (!item.fields?.group) return text('group', item.group?.title ?? '', 'text');
      break;
    case 'created_at':
      return { id: 'created_at', type: 'audit', text: item.createdAt ?? '', at: item.createdAt, by: item.creator };
    case 'updated_at':
      return { id: 'updated_at', type: 'audit', text: item.updatedAt ?? '', at: item.updatedAt };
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
  const f = formatValue(fv, 'auto', {}, formatContext(scope));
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
    case 'eq':
      return lc(t) === lc(v);
    case 'neq':
      return lc(t) !== lc(v);
    case 'contains':
      return lc(t).includes(lc(v));
    case 'notContains':
      return !lc(t).includes(lc(v));
    case 'empty':
      return t === '';
    case 'notEmpty':
      return t !== '';
    case 'isDone':
      return done();
    case 'isNotDone':
      return !done();
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte': {
      const a = valueNumber(scope, rule.path);
      const b = parseFloat(v);
      if (a === null || !isFinite(b)) return false;
      return rule.op === 'gt' ? a > b : rule.op === 'gte' ? a >= b : rule.op === 'lt' ? a < b : a <= b;
    }
    default:
      return true;
  }
}

export function evalCondition(scope: Scope, cond: Condition | null | undefined): boolean {
  if (!cond || !cond.rules?.length) return true;
  return cond.match === 'any' ? cond.rules.some((r) => evalRule(scope, r)) : cond.rules.every((r) => evalRule(scope, r));
}

export function sortItems(scope: Scope, items: DataItem[], sort: SortSpec | null | undefined): DataItem[] {
  if (!sort?.path) return items;
  const keyed = items.map((it, i) => {
    const s = childScope(scope, it, i);
    return { it, n: valueNumber(s, sort.path), t: valueText(s, sort.path) };
  });
  keyed.sort((a, b) => {
    const c = a.n !== null && b.n !== null ? a.n - b.n : a.t.localeCompare(b.t, undefined, { numeric: true });
    return sort.dir === 'desc' ? -c : c;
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

const TOKEN = /\{\{\s*([a-zA-Z0-9_.\-]+)\s*\}\}/g;
const BUILTIN_TOKENS = new Set(['index', 'count', 'total', 'name']);

/** True when a merge tag belongs to us (item prefixes, globals, parent, index...). */
export function isOwnToken(scope: Scope, path: string): boolean {
  if (BUILTIN_TOKENS.has(path) || path.startsWith('parent.')) return true;
  if (scope.extra && path in scope.extra) return true;
  if (stripItemPrefix(scope, path) !== null) return true;
  const dot = path.indexOf('.');
  return dot > 0 && !!scope.root.globals?.[path.slice(0, dot)];
}

/**
 * Replace merge tags in an HTML string. Only our namespaces are resolved; any
 * other token (e.g. {{unsubscribe_link}}) is left for the send pipeline.
 * Values are HTML-escaped unless `rich` (then fields use their display style).
 */
export function replaceTokens(html: string, scope: Scope | null, opts: { rich?: boolean; inAttribute?: boolean } = {}): string {
  if (!scope) return html;
  return html.replace(TOKEN, (whole, path: string) => {
    if (!isOwnToken(scope, path)) return whole;
    const fv = resolvePath(scope, path);
    if (!fv) return '';
    if (opts.inAttribute) return escapeHtml(fv.url ?? fv.email ?? fv.text ?? '');
    const f = formatValue(fv, 'auto', {}, formatContext(scope));
    return opts.rich ? f.html : escapeHtml(f.text);
  });
}

/** Plain-text replacement (subject lines, preheader). */
export function replaceTokensText(s: string, scope: Scope | null): string {
  if (!scope) return s;
  return s.replace(TOKEN, (whole, path: string) => {
    if (!isOwnToken(scope, path)) return whole;
    const fv = resolvePath(scope, path);
    return fv ? formatValue(fv, 'auto', {}, formatContext(scope)).text : '';
  });
}
