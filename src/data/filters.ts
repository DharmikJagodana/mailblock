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

/** A merge tag with optional filters. Group 1 = path, group 2 = the filter part (starting with |). */
export const MERGE_TAG = /\{\{\s*([\w.\-]+)\s*((?:\|\s*[a-zA-Z]+\s*(?::\s*(?:"[^"]*"|'[^']*'|[^|{}"']*)(?:\s*,\s*(?:"[^"]*"|'[^']*'|[^|{}"',]*))*)?\s*)*)\}\}/g;

export const mergeTagRe = () => new RegExp(MERGE_TAG.source, 'g');

export interface TagFilter {
  name: string;
  args: string[];
}

export const FILTER_NAMES = ['date', 'number', 'currency', 'percent', 'compact', 'unit', 'accounting', 'default', 'upper', 'lower', 'capitalize'] as const;

/** "| date: "long" | default: "soon"" → [{name:'date',args:['long']},{name:'default',args:['soon']}] */
export function parseFilters(s: string | undefined): TagFilter[] {
  if (!s) return [];
  const out: TagFilter[] = [];
  const re = /\|\s*([a-zA-Z]+)\s*(?::\s*((?:"[^"]*"|'[^']*'|[^|"']*)(?:\s*,\s*(?:"[^"]*"|'[^']*'|[^|"',]*))*))?/g;
  for (const m of s.matchAll(re)) {
    const args: string[] = [];
    if (m[2] !== undefined) {
      for (const a of m[2].matchAll(/\s*(?:"([^"]*)"|'([^']*)'|([^,]+))/g)) {
        const v = (a[1] ?? a[2] ?? a[3] ?? '').trim();
        if (a[1] !== undefined || a[2] !== undefined || v) args.push(a[1] ?? a[2] ?? v);
      }
    }
    out.push({ name: m[1].toLowerCase(), args });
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
