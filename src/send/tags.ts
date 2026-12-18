/**
 * Merge tags at send time: `{{first_name}}`, `{{item.name | there}}`,
 * `{{unsubscribe}}`. A value can be plain data or a function, so special
 * tags (unsubscribe and preference links, per-recipient tokens, anything
 * your app works out at send time) are handled by your own code, which is
 * told where each tag sits.
 */
import type { TagFill, ReplacedTag } from "../types/internal";
import type { FillTagsOptions, TagContext, TagFunction, TagResult } from "../types/send";
import { nextToken, decodeEntities, escapeAttr, escapeText, mapAttrs } from './html';
import { MissingTagPolicy, TagWhere } from "../types/enums";

// The inside of a tag is split by hand (splitTag), so the pattern has nothing to backtrack over.
const TAG = /\{\{([^{}]*)\}\}/g;

/** "item.name | there" → ["item.name", "there"]; null for an empty tag. */
function splitTag(inner: string): [name: string, fallback: string | undefined] | null {
  const bar = inner.indexOf('|');
  const name = (bar < 0 ? inner : inner.slice(0, bar)).trim();
  if (!name) return null;
  return [name, bar < 0 ? undefined : inner.slice(bar + 1).trim()];
}

/** Turns percent-encoded tags (`%7B%7Bname%7D%7D`, as some editors save links) back into `{{name}}`. One pass, no regex. */
function decodeEncodedTags(s: string): string {
  const lower = s.toLowerCase();
  let out = '';
  let last = 0;
  for (let i = lower.indexOf('%7b%7b'); i >= 0; i = lower.indexOf('%7b%7b', last)) {
    const end = lower.indexOf('%7d%7d', i + 6);
    if (end < 0) break;
    let inner = s.slice(i + 6, end);
    try {
      inner = decodeURIComponent(inner);
    } catch {
      /* keep as written */
    }
    out += s.slice(last, i) + `{{${inner}}}`;
    last = end + 6;
  }
  return out + s.slice(last);
}
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'background', 'poster', 'xlink:href']);
const SCRIPT_URL = /^(?:javascript|vbscript|livescript|data):/i;

function lookup(data: Record<string, unknown>, name: string, path: string[]): unknown {
  if (Object.prototype.hasOwnProperty.call(data, name)) return data[name];
  let cur: unknown = data;
  for (const key of path) {
    if (cur == null || typeof cur !== 'object' || !Object.prototype.hasOwnProperty.call(cur, key)) return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

function resolve(f: TagFill, ctx: TagContext): TagResult {
  let v = lookup(f.data, ctx.name, ctx.path);
  if (typeof v === 'function') v = (v as TagFunction)(ctx);
  else if (v instanceof Date) v = v.toISOString();
  else if (Array.isArray(v)) v = v.join(', ');
  else if (v != null && typeof v === 'object' && !('html' in v) && !('url' in v)) v = undefined;
  if (v == null || v === '') {
    if (ctx.fallback !== undefined) return ctx.fallback;
    const missing = f.opts.missing ?? MissingTagPolicy.Remove;
    if (missing === MissingTagPolicy.Keep) return undefined;
    if (missing === 'remove') return '';
    return missing(ctx);
  }
  return v as TagResult;
}

/** Replaces the tags in one run of text; `render` turns a result into output. */
function replaceIn(
  f: TagFill,
  s: string,
  base: Omit<TagContext, 'name' | 'path' | 'fallback'>,
  render: (r: Exclude<TagResult, null | undefined>, offset: number) => string,
): ReplacedTag {
  let noTrack = false;
  const value = s.replace(TAG, (raw, inner: string, offset: number) => {
    const parts = splitTag(inner);
    if (!parts) return raw;
    const [name, fallback] = parts;
    const ctx: TagContext = { ...base, name, path: name.split('.'), ...(fallback !== undefined ? { fallback } : {}) };
    const r = resolve(f, ctx);
    if (r == null) return raw;
    if (typeof r === 'object' && 'url' in r && r.track === false) noTrack = true;
    return render(r, offset);
  });
  return { value, noTrack };
}

const asText = (r: Exclude<TagResult, null | undefined>): string =>
  typeof r === 'object' ? ('url' in r ? r.url : r.html) : String(r);

function fillText(f: TagFill, text: string, element?: string): string {
  if (!text.includes('{{')) return text;
  return replaceIn(f, text, { where: TagWhere.Text, element }, (r) =>
    typeof r === 'object' && 'html' in r ? r.html : escapeText(asText(r)).replace(/"/g, '&quot;'),
  ).value;
}

function fillTag(f: TagFill, element: string, attrs: string): { attrs: string; noTrack: boolean } {
  let noTrack = false;
  const out = mapAttrs(attrs, (name, value) => {
    const decoded = decodeEncodedTags(value);
    if (!decoded.includes('{{')) return undefined;
    const isUrl = URL_ATTRS.has(name);
    const r = replaceIn(f, decoded, { where: isUrl ? TagWhere.Url : TagWhere.Attribute, attribute: name, element }, (res, offset) => {
      const v = asText(res);
      // A value in a query string or fragment is percent-encoded; a whole address or a path part is not.
      if (isUrl && typeof res !== 'object' && /[?#]/.test(decoded.slice(0, offset))) return encodeURIComponent(v);
      return v;
    });
    noTrack ||= r.noTrack;
    let v = r.value;
    // Merge data must never turn a link into script.
    if (isUrl && SCRIPT_URL.test(v.replace(/[\u0000- ]/g, '')) && !/^data:image\/(?!svg)/i.test(v.trim())) v = '#';
    return escapeAttr(v);
  });
  return { attrs: out, noTrack };
}

const RAW_TEXT = new Set(['style', 'script', 'title', 'textarea']);

function walk(f: TagFill, html: string): string {
  const lower = html.toLowerCase();
  let out = '';
  let last = 0;
  let element: string | undefined;
  for (let tok = nextToken(html, 0); tok; tok = nextToken(html, last)) {
    out += fillText(f, html.slice(last, tok.start), element);
    last = tok.end;
    if (tok.comment) {
      const cond = /^(<!--\[if [^\]]*\]>)([\s\S]*)(<!\[endif\]-->)$/i.exec(tok.text);
      out += cond ? cond[1] + walk(f, cond[2]) + cond[3] : tok.text;
      continue;
    }
    if (!tok.name) {
      out += tok.text;
      continue;
    }
    const name = tok.name.toLowerCase();
    if (tok.closing) {
      out += tok.text;
      element = undefined;
      continue;
    }
    element = name;
    const t = fillTag(f, name, tok.attrs!);
    let attrs = t.attrs;
    if (t.noTrack && !/\sdata-notrack\b/i.test(attrs)) {
      const trimmed = attrs.trimEnd();
      const selfClose = trimmed.endsWith('/');
      attrs = (selfClose ? trimmed.slice(0, -1).trimEnd() : trimmed) + ' data-notrack' + (selfClose ? ' /' : '');
    }
    out += t.attrs === tok.attrs && !t.noTrack ? tok.text : `<${tok.name}${attrs}>`;
    if (RAW_TEXT.has(name)) {
      const end = lower.indexOf(`</${name}`, last);
      const stop = end < 0 ? html.length : end;
      out += fillText(f, html.slice(last, stop), name);
      last = stop;
    }
  }
  return out + fillText(f, html.slice(last), element);
}

/**
 * Fills merge tags in email HTML. Values are escaped for where each tag
 * sits; a function value is called with a TagContext and can return text,
 * `{ html }` or `{ url, track: false }`.
 *
 * ```ts
 * fillTags(html, {
 *   first_name: 'Ann',
 *   unsubscribe: (ctx) => ctx.where === 'url'
 *     ? { url: `https://acme.com/u/${token}`, track: false }
 *     : { html: `<a href="https://acme.com/u/${token}" data-notrack>Unsubscribe</a>` },
 * });
 * ```
 *
 * Tags written inside Outlook-only blocks and percent-encoded tags in links
 * (`%7B%7Bunsubscribe%7D%7D`, as some editors save them) are filled too.
 * A value that would make a link run script (`javascript:` and similar)
 * becomes `#`.
 */
export function fillTags(html: string, data: Record<string, unknown>, opts: FillTagsOptions = {}): string {
  return walk({ data, opts }, String(html ?? ''));
}

/** Fills merge tags in a subject line: no HTML escaping, and kept on one line. */
export function fillSubject(subject: string, data: Record<string, unknown>, opts: FillTagsOptions = {}): string {
  const f: TagFill = { data, opts };
  return replaceIn(f, String(subject ?? ''), { where: TagWhere.Subject }, (r) => asText(r)).value.replace(/[\r\n]+/g, ' ');
}

/** The tags an email uses, each name once, in order of first use. */
export function findTags(html: string): string[] {
  const names = new Set<string>();
  const s = decodeEncodedTags(String(html ?? ''));
  for (const m of decodeEntities(s).matchAll(TAG)) {
    const parts = splitTag(m[1]);
    if (parts) names.add(parts[0]);
  }
  return [...names];
}
