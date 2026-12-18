/**
 * Template-language output: instead of resolving data, the renderer writes
 * Liquid or Handlebars tags (loops, conditions, variables) so an email
 * platform can fill the email at send time. Pair it with toTemplateData(),
 * which flattens RenderData into the shape these tags expect.
 */
import type { Condition, ConditionRule, DataItem, DataSource, FieldValue, RenderData, RepeatSpec, TagFilter } from '../types';
import type { TemplateState } from '../types/internal';
import { escapeHtml, formatValue } from '../data/format';
import { listItems } from '../data/scope';
import { mergeTagRe, parseFilters } from '../data/filters';
import { WarningText } from '../catalog';
import { ConditionMatch, ConditionOp, FieldRenderer, KnownFieldType, SortDirection, TemplateLanguage } from "../types/enums";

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
  if (t.lang === TemplateLanguage.Liquid) return `{{ ${v} }}`;
  return raw ? `{{{${v}}}}` : `{{${v}}}`;
}

const STRF: Record<string, string> = {
  yyyy: '%Y', yy: '%y', MMMM: '%B', MMM: '%b', MM: '%m', M: '%-m', Do: '%-d', dd: '%d', d: '%-d', EEEE: '%A', EEE: '%a',
  HH: '%H', H: '%-H', hh: '%I', h: '%-I', mm: '%M', ss: '%S', a: '%p', z: '%Z',
};
const STRF_STYLES: Record<string, string> = {
  short: '%-m/%-d/%y', medium: '%b %-d, %Y', long: '%B %-d, %Y', full: '%A, %B %-d, %Y', iso: '%Y-%m-%d',
  time: '%-I:%M %p', 'short-time': '%-m/%-d/%y, %-I:%M %p', 'medium-time': '%b %-d, %Y, %-I:%M %p',
  'long-time': '%B %-d, %Y at %-I:%M %p', 'full-time': '%A, %B %-d, %Y at %-I:%M %p',
  'month-year': '%B %Y', 'day-month': '%-d %B', weekday: '%A', year: '%Y',
};

/** Our date format ("long", "dd/MM/yyyy") as a strftime string for Liquid's date filter; null when it has none. */
export function toStrftime(format: string): string | null {
  const f = format.trim();
  if (STRF_STYLES[f]) return STRF_STYLES[f];
  if (f === 'relative') return null;
  return f.replace(/'[^']*'|''|yyyy|yy|MMMM|MMM|MM|M|Do|dd|d|EEEE|EEE|HH|H|hh|h|mm|ss|a|Q|z/g, (tok) =>
    tok === "''" ? "'" : tok.startsWith("'") ? tok.slice(1, -1).replace(/%/g, '%%') : STRF[tok] ?? tok
  );
}

const lq = (v: string) => JSON.stringify(v);

/** Filters on a tag as Liquid filters, with a warning for any Liquid lacks. */
function liquidFilters(t: TemplateState, path: string, filters: TagFilter[]): { expr: string; raw: boolean } {
  let out = '';
  let raw = false;
  for (const f of filters) {
    const [a0, a1] = f.args;
    switch (f.name) {
      case 'date': {
        const s = toStrftime(a0 || 'medium');
        if (s) {
          out += ` | date: ${lq(s)}`;
          raw = true;
        } else t.warnings.push(WarningText.liquidRelativeDate(path));
        if (a1) t.warnings.push(WarningText.liquidTimeZone(path));
        break;
      }
      case 'number':
        out += ` | round: ${/^\d+$/.test(a0 ?? '') ? a0 : 0}`;
        raw = true;
        break;
      case 'default':
        out += ` | default: ${lq(a0 ?? '')}`;
        break;
      case 'upper':
        out += ' | upcase';
        break;
      case 'lower':
        out += ' | downcase';
        break;
      case 'capitalize':
        out += ' | capitalize';
        break;
      default:
        t.warnings.push(WarningText.liquidNoFilter(f.name, path));
    }
  }
  return { expr: out, raw };
}

/** Rewrite our merge tags in a string into template variables; other tags are left alone. */
export function tplTokens(t: TemplateState, s: string): string {
  return String(s ?? '').replace(mergeTagRe(), (whole, path: string, filterPart: string) => {
    const ns = path.split('.')[0];
    const ours = path === 'index' || ns === 'parent' || t.prefixes.includes(ns) || t.globals.includes(ns);
    if (!ours) return whole;
    const filters = parseFilters(filterPart?.replace(/&quot;/g, '"').replace(/&#39;/g, "'"));
    if (!filters.length) return out(t, tplVar(t, path));
    const v = tplVar(t, path);
    if (t.lang === TemplateLanguage.Liquid) {
      const f = liquidFilters(t, path, filters);
      return `{{ ${f.raw ? `${v}_raw` : v}${f.expr} }}`;
    }
    t.warnings.push(WarningText.handlebarsFormats(path, filters.map((f) => f.name)));
    return out(t, v);
  });
}

const q = (v: unknown) => JSON.stringify(String(v ?? ''));

function ruleExpr(t: TemplateState, r: ConditionRule): string | null {
  const base = tplVar(t, r.path);
  const v = `${base}_raw`;
  const num = `${base}_number`;
  if (t.lang === TemplateLanguage.Liquid) {
    switch (r.op) {
      case ConditionOp.Eq: return `${v} == ${q(r.value)}`;
      case ConditionOp.Neq: return `${v} != ${q(r.value)}`;
      case ConditionOp.Contains: return `${v} contains ${q(r.value)}`;
      case ConditionOp.Empty: return `${v} == blank`;
      case ConditionOp.NotEmpty: return `${v} != blank`;
      case ConditionOp.Gt: return `${num} > ${Number(r.value) || 0}`;
      case ConditionOp.Gte: return `${num} >= ${Number(r.value) || 0}`;
      case ConditionOp.Lt: return `${num} < ${Number(r.value) || 0}`;
      case ConditionOp.Lte: return `${num} <= ${Number(r.value) || 0}`;
      case ConditionOp.IsDone: return `${base}_done`;
      case ConditionOp.IsNotDone: return `${base}_done != true`;
      default: return null;
    }
  }
  switch (r.op) {
    case ConditionOp.Eq: return `(eq ${v} ${q(r.value)})`;
    case ConditionOp.Neq: return `(ne ${v} ${q(r.value)})`;
    case ConditionOp.Contains: return `(contains ${v} ${q(r.value)})`;
    case ConditionOp.NotContains: return `(not (contains ${v} ${q(r.value)}))`;
    case ConditionOp.Empty: return `(not ${v})`;
    case ConditionOp.NotEmpty: return v;
    case ConditionOp.Gt: return `(gt ${num} ${Number(r.value) || 0})`;
    case ConditionOp.Gte: return `(gte ${num} ${Number(r.value) || 0})`;
    case ConditionOp.Lt: return `(lt ${num} ${Number(r.value) || 0})`;
    case ConditionOp.Lte: return `(lte ${num} ${Number(r.value) || 0})`;
    case ConditionOp.IsDone: return `${base}_done`;
    case ConditionOp.IsNotDone: return `(not ${base}_done)`;
    default: return null;
  }
}

/** Opening and closing tags for a display condition; null when there is none. */
export function conditionTags(t: TemplateState, cond: Condition | null | undefined): [string, string] | null {
  if (!cond?.rules?.length) return null;
  if (t.lang === TemplateLanguage.Liquid) {
    // Liquid has no "not contains": a single such rule becomes {% unless %}.
    if (cond.rules.length === 1 && cond.rules[0].op === ConditionOp.NotContains) {
      const r = cond.rules[0];
      return [`{% unless ${tplVar(t, r.path)}_raw contains ${q(r.value)} %}`, '{% endunless %}'];
    }
    const parts = cond.rules.map((r) => {
      if (r.op === ConditionOp.NotContains) t.warnings.push(WarningText.liquidNotContains());
      return ruleExpr(t, r);
    }).filter(Boolean);
    if (!parts.length) return null;
    return [`{% if ${parts.join(cond.match === ConditionMatch.Any ? ' or ' : ' and ')} %}`, '{% endif %}'];
  }
  const parts = cond.rules.map((r) => ruleExpr(t, r)).filter(Boolean) as string[];
  if (!parts.length) return null;
  const expr = parts.length === 1 ? parts[0] : `(${cond.match === ConditionMatch.Any ? 'or' : 'and'} ${parts.join(' ')})`;
  t.warnings.push(WarningText.handlebarsHelpers());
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
  if (t.lang === TemplateLanguage.Liquid) {
    let pre = '';
    let src = coll;
    if (spec.sort?.path) {
      const key = spec.sort.path.replace(/^item\./, '');
      pre = `{% assign ${name}_list = ${coll} | sort: ${q(key)}${spec.sort.dir === SortDirection.Desc ? ' | reverse' : ''} %}`;
      src = `${name}_list`;
    }
    const limit = spec.limit > 0 && !filter ? ` limit: ${spec.limit}` : '';
    if (spec.limit > 0 && filter) t.warnings.push(WarningText.liquidLimitWithFilter());
    return [`${pre}{% for ${name} in ${src}${limit} %}${filter ? filter[0] : ''}`, `${filter ? filter[1] : ''}{% endfor %}`];
  }
  if (spec.sort?.path) t.warnings.push(WarningText.handlebarsNoSort());
  if (spec.limit > 0) t.warnings.push(WarningText.handlebarsNoLimit());
  return [`{{#each ${coll} as |${name}|}}${filter ? filter[0] : ''}`, `${filter ? filter[1] : ''}{{/each}}`];
}

export function endLoop(t: TemplateState): void {
  if (t.vars.length > 1) t.vars.pop();
}

// ---- data for template output ----

/**
 * Flatten RenderData for Liquid/Handlebars output: every field becomes
 * `<id>` (display text), `<id>_html` (styled HTML), `<id>_number` and
 * `<id>_done`, with children, related items, list values and updates as arrays.
 */
export function toTemplateData(data: RenderData): Record<string, unknown> {
  const ctx = { locale: data.locale, timezone: data.timezone, dateFormat: data.dateFormat };
  /** Formatted sums of each numeric field across a list of items, for totals rows. */
  const sums = (items: DataItem[]): Record<string, string> => {
    const acc: Record<string, { n: number; sample: FieldValue }> = {};
    for (const it of items)
      for (const [id, fv] of Object.entries(it.fields ?? {})) {
        const n = formatValue(fv, FieldRenderer.Auto, {}, ctx).number;
        if (typeof n !== 'number') continue;
        acc[id] = acc[id] ? { n: acc[id].n + n, sample: acc[id].sample } : { n, sample: fv };
      }
    return Object.fromEntries(
      Object.entries(acc).map(([id, { n, sample }]) => [
        id,
        formatValue({ id, type: KnownFieldType.Number, text: String(n), number: n, symbol: sample.symbol, direction: sample.direction }, FieldRenderer.Number, {}, ctx).text,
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
      const f = formatValue(fv, FieldRenderer.Auto, {}, ctx);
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
