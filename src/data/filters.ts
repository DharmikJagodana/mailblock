/**
 * Formats inside merge tags, Liquid style:
 *
 *   {{item.close_date | date: "long"}}          15 December 2026 (in the email's language)
 *   {{item.close_date | date: "dd/MM/yyyy"}}    15/12/2026
 *   {{item.due | date: "medium-time", "Asia/Dubai"}}
 *   {{item.deal_value | currency: "EUR"}}       €12,500.00
 *   {{item.deal_value | number: 2}}             12,500.00
 *   {{item.progress | percent}}                 60%
 *   {{item.views | compact}}                    1.2K
 *   {{item.distance | unit: "kilometer"}}       42 km
 *   {{item.first_name | default: "there"}}      there, when empty
 *   {{item.name | upper}}  | lower  | capitalize
 */

/**
 * A merge tag with optional filters. Group 1 = path, group 2 = the filter
 * part (starting with |). Each filter starts with a | and holds no braces or
 * pipes, so matching stays linear on any input.
 */
export const MERGE_TAG = /\{\{\s*([\w.\-]+)\s*((?:\|[^{}|]*)*)\}\}/g;

export const mergeTagRe = () => new RegExp(MERGE_TAG.source, 'g');

export interface TagFilter {
  name: string;
  args: string[];
}

export const FILTER_NAMES = ['date', 'number', 'currency', 'percent', 'compact', 'unit', 'accounting', 'default', 'upper', 'lower', 'capitalize'] as const;

/** Split on a separator that isn't inside "double" or 'single' quotes. */
function splitOutsideQuotes(s: string, sep: string): string[] {
  const parts: string[] = [];
  let cur = '';
  let q = '';
  for (const ch of s) {
    if (q) {
      if (ch === q) q = '';
      cur += ch;
    } else if (ch === '"' || ch === "'") {
      q = ch;
      cur += ch;
    } else if (ch === sep) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  parts.push(cur);
  return parts;
}

/** An argument without its quotes: '"long"' → 'long', ' 2 ' → '2'. */
function unquote(a: string): string {
  const t = a.trim();
  if (t.length >= 2 && (t[0] === '"' || t[0] === "'") && t[t.length - 1] === t[0]) return t.slice(1, -1);
  return t;
}

/** "| date: "long" | default: "soon"" → [{name:'date',args:['long']},{name:'default',args:['soon']}] */
export function parseFilters(s: string | undefined): TagFilter[] {
  if (!s) return [];
  const out: TagFilter[] = [];
  // The part before the first | is the path (or nothing).
  for (const seg of splitOutsideQuotes(s, '|').slice(1)) {
    const colon = seg.indexOf(':');
    const name = (colon < 0 ? seg : seg.slice(0, colon)).trim();
    if (!/^[a-zA-Z]+$/.test(name)) continue;
    const args =
      colon < 0
        ? []
        : splitOutsideQuotes(seg.slice(colon + 1), ',')
            .map((a) => ({ raw: a.trim(), v: unquote(a) }))
            .filter((a) => a.raw !== '')
            .map((a) => a.v);
    out.push({ name: name.toLowerCase(), args });
  }
  return out;
}

const quote = (a: string) => (/^-?\d+(\.\d+)?$/.test(a) ? a : `"${a.replace(/"/g, "'")}"`);

/** [{name:'date',args:['long']}] → ' | date: "long"' */
export function stringifyFilters(filters: TagFilter[]): string {
  return filters.map((f) => ` | ${f.name}${f.args.length ? `: ${f.args.map(quote).join(', ')}` : ''}`).join('');
}

/** Build a merge tag: ("item.due", [{name:'date',args:['long']}]) → '{{item.due | date: "long"}}' */
export function buildTag(path: string, filters: TagFilter[] = []): string {
  return `{{${path}${stringifyFilters(filters)}}}`;
}

/** Filters that change how a date or number shows (not default or case). */
export const isFormatFilter = (f: TagFilter) => ['date', 'number', 'currency', 'percent', 'compact', 'unit', 'accounting'].includes(f.name);
