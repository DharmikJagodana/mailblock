/**
 * Template-language output: instead of resolving data, the renderer writes
 * Liquid or Handlebars tags (loops, conditions, variables) so an email
 * platform can fill the email at send time. Pair it with toTemplateData(),
 * which flattens RenderData into the shape these tags expect.
 */
import { escapeHtml, formatValue } from '../data/format';
import { listItems } from '../data/scope';
import type { DataItem, RenderData } from '../data/types';
import type { Condition, ConditionRule, DataSource, RepeatSpec } from '../schema/types';

export type TemplateLanguage = 'liquid' | 'handlebars';

export interface TemplateState {
  lang: TemplateLanguage;
  /** Loop variable names, outermost first; [0] is the email's own item. */
  vars: string[];
  prefixes: string[];
  globals: string[];
  warnings: string[];
}

export function newTemplateState(lang: TemplateLanguage, prefixes: string[] = ['item'], globals: string[] = []): TemplateState {
  return { lang, vars: ['item'], prefixes, globals, warnings: [] };
}

const current = (t: TemplateState) => t.vars[t.vars.length - 1];

/** Map a data path ("status", "item.status", "parent.name", "company.name") to a template variable. */
export function tplVar(t: TemplateState, path: string): string {
  const p = path.trim();
  if (p === 'index') return `${current(t)}._index`;
  if (p.startsWith('parent.')) {
    const up: TemplateState = { ...t, vars: t.vars.length > 1 ? t.vars.slice(0, -1) : t.vars };
    return tplVar(up, p.slice(7));
  }
  for (const pre of t.prefixes) if (p.startsWith(pre + '.')) return `${current(t)}.${p.slice(pre.length + 1)}`;
  const ns = p.split('.')[0];
  if (p.includes('.') && t.globals.includes(ns)) return p;
  if (p.includes('.')) return p;
  return `${current(t)}.${p}`;
}

export function out(t: TemplateState, v: string, raw = false): string {
  if (t.lang === 'liquid') return `{{ ${v} }}`;
  return raw ? `{{{${v}}}}` : `{{${v}}}`;
}

/** Rewrite our merge tags in a string into template variables; other tags are left alone. */
export function tplTokens(t: TemplateState, s: string): string {
  return String(s ?? '').replace(/\{\{\s*([a-zA-Z0-9_.\-]+)\s*\}\}/g, (whole, path: string) => {
    const ns = path.split('.')[0];
    const ours = path === 'index' || ns === 'parent' || t.prefixes.includes(ns) || t.globals.includes(ns);
    return ours ? out(t, tplVar(t, path)) : whole;
  });
}

const q = (v: unknown) => JSON.stringify(String(v ?? ''));

function ruleExpr(t: TemplateState, r: ConditionRule): string | null {
  const base = tplVar(t, r.path);
  const v = `${base}_raw`;
  const num = `${base}_number`;
  if (t.lang === 'liquid') {
    switch (r.op) {
      case 'eq': return `${v} == ${q(r.value)}`;
      case 'neq': return `${v} != ${q(r.value)}`;
      case 'contains': return `${v} contains ${q(r.value)}`;
      case 'empty': return `${v} == blank`;
      case 'notEmpty': return `${v} != blank`;
      case 'gt': return `${num} > ${Number(r.value) || 0}`;
      case 'gte': return `${num} >= ${Number(r.value) || 0}`;
      case 'lt': return `${num} < ${Number(r.value) || 0}`;
      case 'lte': return `${num} <= ${Number(r.value) || 0}`;
      case 'isDone': return `${base}_done`;
      case 'isNotDone': return `${base}_done != true`;
      default: return null;
    }
  }
  switch (r.op) {
    case 'eq': return `(eq ${v} ${q(r.value)})`;
    case 'neq': return `(ne ${v} ${q(r.value)})`;
    case 'contains': return `(contains ${v} ${q(r.value)})`;
    case 'notContains': return `(not (contains ${v} ${q(r.value)}))`;
    case 'empty': return `(not ${v})`;
    case 'notEmpty': return v;
    case 'gt': return `(gt ${num} ${Number(r.value) || 0})`;
    case 'gte': return `(gte ${num} ${Number(r.value) || 0})`;
    case 'lt': return `(lt ${num} ${Number(r.value) || 0})`;
    case 'lte': return `(lte ${num} ${Number(r.value) || 0})`;
    case 'isDone': return `${base}_done`;
    case 'isNotDone': return `(not ${base}_done)`;
    default: return null;
  }
}

/** Opening and closing tags for a display condition; null when there is none. */
export function conditionTags(t: TemplateState, cond: Condition | null | undefined): [string, string] | null {
  if (!cond?.rules?.length) return null;
  if (t.lang === 'liquid') {
    // Liquid has no "not contains": a single such rule becomes {% unless %}.
    if (cond.rules.length === 1 && cond.rules[0].op === 'notContains') {
      const r = cond.rules[0];
      return [`{% unless ${tplVar(t, r.path)}_raw contains ${q(r.value)} %}`, '{% endunless %}'];
    }
    const parts = cond.rules.map((r) => {
      if (r.op === 'notContains') t.warnings.push('Liquid output: "does not contain" only works as the only rule of a condition; it was left out.');
      return ruleExpr(t, r);
    }).filter(Boolean);
    if (!parts.length) return null;
    return [`{% if ${parts.join(cond.match === 'any' ? ' or ' : ' and ')} %}`, '{% endif %}'];
  }
  const parts = cond.rules.map((r) => ruleExpr(t, r)).filter(Boolean) as string[];
  if (!parts.length) return null;
  const expr = parts.length === 1 ? parts[0] : `(${cond.match === 'any' ? 'or' : 'and'} ${parts.join(' ')})`;
  t.warnings.push('Handlebars output uses the helpers eq, ne, contains, gt, gte, lt, lte, and, or and not. Register them, or use an email platform that provides them.');
  return [`{{#if ${expr}}}`, '{{/if}}'];
}

function sourceVar(t: TemplateState, s: DataSource): string {
  const base = current(t);
  switch (s.kind) {
    case 'children': return `${base}.children`;
    case 'related': return `${base}.related.${s.field}`;
    case 'list': return `${base}.lists.${s.field}`;
    case 'updates': return `${base}.updates`;
  }
}

/**
 * Opening and closing tags for a repeat. Pushes the loop variable; call
 * endLoop() after rendering the content.
 */
export function loopTags(t: TemplateState, spec: RepeatSpec): [string, string] {
  const coll = sourceVar(t, spec.source);
  const name = `it${t.vars.length}`;
  t.vars.push(name);
  const filter = conditionTags(t, spec.filter);
  if (t.lang === 'liquid') {
    let pre = '';
    let src = coll;
    if (spec.sort?.path) {
      const key = spec.sort.path.replace(/^item\./, '');
      pre = `{% assign ${name}_list = ${coll} | sort: ${q(key)}${spec.sort.dir === 'desc' ? ' | reverse' : ''} %}`;
      src = `${name}_list`;
    }
    const limit = spec.limit > 0 && !filter ? ` limit: ${spec.limit}` : '';
    if (spec.limit > 0 && filter) t.warnings.push('Liquid output: the item limit is ignored when the repeat also has a filter.');
    return [`${pre}{% for ${name} in ${src}${limit} %}${filter ? filter[0] : ''}`, `${filter ? filter[1] : ''}{% endfor %}`];
  }
  if (spec.sort?.path) t.warnings.push('Handlebars output can\'t sort; items keep their data order.');
  if (spec.limit > 0) t.warnings.push('Handlebars output can\'t limit the number of items.');
  return [`{{#each ${coll} as |${name}|}}${filter ? filter[0] : ''}`, `${filter ? filter[1] : ''}{{/each}}`];
}

export function endLoop(t: TemplateState): void {
  if (t.vars.length > 1) t.vars.pop();
}

// ---- data for template output ----

export interface TemplateDataOptions {
  locale?: string;
  timezone?: string;
  dateFormat?: string;
}

/**
 * Flatten RenderData for Liquid/Handlebars output: every field becomes
 * `<id>` (display text), `<id>_html` (styled HTML), `<id>_number` and
 * `<id>_done`, with children, related items, list values and updates as arrays.
 */
export function toTemplateData(data: RenderData): Record<string, unknown> {
  const ctx = { locale: data.locale, timezone: data.timezone, dateFormat: data.dateFormat };
  /** Formatted sums of each numeric field across a list of items, for totals rows. */
  const sums = (items: DataItem[]): Record<string, string> => {
    const acc: Record<string, { n: number; sample: import('../data/types').FieldValue }> = {};
    for (const it of items)
      for (const [id, fv] of Object.entries(it.fields ?? {})) {
        const n = formatValue(fv, 'auto', {}, ctx).number;
        if (typeof n !== 'number') continue;
        acc[id] = acc[id] ? { n: acc[id].n + n, sample: acc[id].sample } : { n, sample: fv };
      }
    return Object.fromEntries(
      Object.entries(acc).map(([id, { n, sample }]) => [
        id,
        formatValue({ id, type: 'number', text: String(n), number: n, symbol: sample.symbol, direction: sample.direction }, 'number', {}, ctx).text,
      ])
    );
  };
  const flat = (it: DataItem, index?: number, depth = 0): Record<string, unknown> => {
    const o: Record<string, unknown> = { id: it.id, name: it.name, url: it.url ?? '', group: it.group?.title ?? '', created_at: it.createdAt ?? '', updated_at: it.updatedAt ?? '' };
    for (const k of Object.keys(o)) {
      o[`${k}_html`] = escapeHtml(String(o[k]));
      o[`${k}_raw`] = o[k];
    }
    if (index !== undefined) {
      o._index = index + 1;
      o._index_html = String(index + 1);
    }
    for (const [id, fv] of Object.entries(it.fields ?? {})) {
      const f = formatValue(fv, 'auto', {}, ctx);
      o[id] = f.text;
      o[`${id}_html`] = f.html;
      o[`${id}_raw`] = fv.label ?? fv.text ?? '';
      if (typeof f.number === 'number') o[`${id}_number`] = f.number;
      o[`${id}_done`] = !!(fv.isDone || fv.checked);
    }
    if (depth > 4) return o;
    o.children = (it.children ?? []).map((c, i) => flat(c, i, depth + 1));
    o.children_sum = sums(it.children ?? []);
    o.related = Object.fromEntries(
      Object.entries(it.related ?? {}).flatMap(([k, list]) => [
        [k, list.map((c, i) => flat(c, i, depth + 1))],
        [`${k}_sum`, sums(list)],
      ])
    );
    o.lists = Object.fromEntries(
      Object.entries(it.fields ?? {})
        .filter(([, fv]) => fv.people?.length || fv.files?.length || fv.tags?.length || fv.labels?.length || fv.mirrored?.length)
        .map(([k, fv]) => [k, listItems(fv).map((c, i) => flat(c, i, 99))])
    );
    o.updates = (it.updates ?? []).map((u, i) => ({ _index: i + 1, id: u.id, name: u.body, name_html: escapeHtml(u.body), body: u.body, author: u.creator?.name ?? '', author_html: escapeHtml(u.creator?.name ?? ''), created_at: u.createdAt }));
    return o;
  };
  return { item: flat(data.item), ...(data.globals ?? {}) };
}
