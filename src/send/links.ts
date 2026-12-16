/**
 * Link utilities for the moment an email is sent: find every link in the
 * HTML, rewrite them (click tracking, UTM tags, redirects) and flag links
 * no email should carry.
 *
 * These work on any email HTML, not only mailblock output, and need no
 * HTML parser: the markup is walked as text so Outlook-only markup survives
 * byte for byte. They cover the places hand-written trackers miss:
 *  - Outlook VML buttons (`<v:roundrect href>`), which classic Outlook
 *    shows instead of the HTML button;
 *  - links inside Outlook conditional comments (`<!--[if mso]>…<![endif]-->`);
 *  - bare URLs in the text, which mail apps turn into links on their own;
 *  - entity-encoded hrefs (`?a=1&amp;b=2`) and trailing sentence punctuation.
 */

/**
 * Where a link was found.
 *   anchor      <a href>
 *   area        <area href> (image maps)
 *   vml-button  <v:roundrect href>, the button classic Outlook shows
 *   vml         another VML shape with an href
 *   outlook     <a> or <area> inside an Outlook-only conditional comment
 *   text        a bare URL in the text
 */
export type LinkKind = 'anchor' | 'area' | 'vml-button' | 'vml' | 'outlook' | 'text';

export interface FoundLink {
  /** The URL as a browser reads it (entities decoded, whitespace trimmed). */
  url: string;
  kind: LinkKind;
  /** What the reader sees: the link's text, an image map's alt text, or the URL itself. */
  text: string;
  /** Position among the links passed to the callback, in document order, from 0. */
  index: number;
}

/** Return the new URL, or nothing to leave the link as it is. */
export type LinkRewriter = (link: FoundLink) => string | null | undefined | void | false;

export interface LinkOptions {
  /**
   * Also pass links that are not web pages: mailto:, tel:, sms:, #fragments
   * and links that still hold an unfilled merge tag ({{…}}).
   * Default false: those are never tracked or tagged.
   */
  allLinks?: boolean;
  /** Bare URLs in the text. Default true. */
  textUrls?: boolean;
}

const URL_IN_TEXT = /https?:\/\/[^\s"'<>]+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?]+$/;
interface Token {
  start: number;
  end: number;
  text: string;
  /** Tag name as written; absent for comments and declarations. */
  name?: string;
  closing?: boolean;
  attrs?: string;
  comment?: boolean;
}

const TAG_NAME = /<(\/?)([a-zA-Z][\w:-]*)/y;

/**
 * The next comment, declaration or tag at or after `from`, in one pass with
 * no backtracking, so broken markup can't slow it down. Quotes only open
 * after "=", as in browsers. Like a browser, a tag or comment left open at
 * the end swallows the rest of the document, so the scan stops there.
 */
function nextToken(html: string, from: number): Token | null {
  for (let i = from; ; ) {
    const lt = html.indexOf('<', i);
    if (lt < 0) return null;
    if (html.startsWith('<!--', lt)) {
      const e = html.indexOf('-->', lt + 4);
      if (e < 0) return null;
      return { start: lt, end: e + 3, text: html.slice(lt, e + 3), comment: true };
    }
    const c = html[lt + 1];
    if (c === '!' || c === '?') {
      const e = html.indexOf('>', lt);
      if (e < 0) return null;
      return { start: lt, end: e + 1, text: html.slice(lt, e + 1) };
    }
    TAG_NAME.lastIndex = lt;
    const m = TAG_NAME.exec(html);
    if (!m) {
      i = lt + 1;
      continue;
    }
    let j = lt + m[0].length;
    let quote = '';
    let afterEq = false;
    for (; j < html.length; j++) {
      const ch = html[j];
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === '>') break;
      else if ((ch === '"' || ch === "'") && afterEq) quote = ch;
      if (!quote && ch !== ' ' && ch !== '\t' && ch !== '\n' && ch !== '\r') afterEq = ch === '=';
    }
    if (j >= html.length) return null;
    return { start: lt, end: j + 1, text: html.slice(lt, j + 1), name: m[2], closing: m[1] === '/', attrs: html.slice(lt + m[0].length, j) };
  }
}

const HREF = /(\shref\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
// Elements whose content is never shown as a link.
const RAW_TEXT = new Set(['style', 'script', 'title', 'textarea']);
const TEXT_WINDOW = 4000;

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Decodes the HTML entities a URL is likely to carry. */
function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Visible text of a piece of HTML, whitespace collapsed. */
function plain(html: string): string {
  return decodeEntities(html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function attr(attrs: string, name: string): string | undefined {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(attrs);
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? '') : undefined;
}

/** A link a sender would track: http(s) or protocol-relative, with no unfilled tag. */
export function isWebLink(url: string): boolean {
  return /^(?:https?:)?\/\//i.test(url) && !/\{\{|%7B%7B/i.test(url);
}

/**
 * Splits a URL found in text from what follows it in the sentence: trailing
 * punctuation, or a ")" with no "(" in the URL ("(see https://x.com/a)").
 */
function splitTrailing(match: string): [url: string, trailing: string] {
  let depth = 0;
  let end = match.length;
  for (let i = 0; i < match.length; i++) {
    if (match[i] === '(') depth++;
    else if (match[i] === ')' && --depth < 0) {
      end = i;
      break;
    }
  }
  const url = match.slice(0, end).replace(TRAILING_PUNCTUATION, '');
  return [url, match.slice(url.length)];
}

interface Walk {
  fn: LinkRewriter;
  opts: LinkOptions;
  index: number;
}

function offer(w: Walk, url: string, kind: LinkKind, text: string): string | undefined {
  if (!url || (!w.opts.allLinks && !isWebLink(url))) return undefined;
  const out = w.fn({ url, kind, text: text || url, index: w.index++ });
  return typeof out === 'string' && out !== url ? out : undefined;
}

/** Bare URLs in a run of HTML text (entity-encoded). */
function textLinks(w: Walk, text: string): string {
  if (w.opts.textUrls === false) return text;
  return text.replace(URL_IN_TEXT, (raw) => {
    // In HTML text, "&lt;" or "&quot;" ends the URL just like "<" would.
    const cut = raw.search(/&(?:lt|gt|quot|#39|apos);/i);
    const head = cut >= 0 ? raw.slice(0, cut) : raw;
    const [encoded, trailing] = splitTrailing(head);
    const url = decodeEntities(encoded);
    const next = offer(w, url, 'text', url);
    if (next === undefined) return raw;
    return `<a href="${escapeAttr(next)}">${encoded}</a>${trailing}${raw.slice(head.length)}`;
  });
}

function walk(html: string, w: Walk, inOutlook: boolean): string {
  const lower = html.toLowerCase();
  let out = '';
  let last = 0;
  let anchorDepth = 0;
  for (let tok = nextToken(html, 0); tok; tok = nextToken(html, last)) {
    const between = html.slice(last, tok.start);
    out += anchorDepth > 0 ? between : textLinks(w, between);
    last = tok.end;
    const token = tok.text;

    if (tok.comment) {
      const cond = /^<!--\[if [^\]]*\]>([\s\S]*)<!\[endif\]-->$/i.exec(token);
      if (cond) {
        const open = token.slice(0, token.indexOf(']>') + 2);
        out += open + walk(cond[1], w, true) + '<![endif]-->';
      } else {
        out += token;
      }
      continue;
    }
    if (!tok.name) {
      out += token; // <!DOCTYPE …> or <?xml …?>
      continue;
    }

    const name = tok.name.toLowerCase();
    const attrs = tok.attrs!;
    if (!tok.closing && RAW_TEXT.has(name)) {
      const end = lower.indexOf(`</${name}`, last);
      const stop = end < 0 ? html.length : end;
      out += token + html.slice(last, stop);
      last = stop;
      continue;
    }
    if (name === 'a') {
      if (tok.closing) anchorDepth = Math.max(0, anchorDepth - 1);
      else if (!/\/\s*$/.test(attrs)) anchorDepth++;
    }

    const href = tok.closing ? null : HREF.exec(attrs);
    if (!href || !(name === 'a' || name === 'area' || name.startsWith('v:'))) {
      out += token;
      continue;
    }

    const raw = href[2] ?? href[3] ?? href[4] ?? '';
    const url = decodeEntities(raw).replace(/[\t\n\r]/g, '').trim();
    let kind: LinkKind;
    let text = '';
    if (name === 'v:roundrect') kind = 'vml-button';
    else if (name.startsWith('v:')) kind = 'vml';
    else if (inOutlook) kind = 'outlook';
    else kind = name === 'area' ? 'area' : 'anchor';
    if (name === 'area') text = attr(attrs, 'alt') ?? '';
    else {
      // The link's text, looked for in a bounded window so a page of unclosed tags stays fast.
      const close = lower.slice(last, last + TEXT_WINDOW).indexOf(`</${name}`);
      if (close >= 0) text = plain(html.slice(last, last + close));
    }
    const next = offer(w, url, kind, text);
    if (next === undefined) {
      out += token;
      continue;
    }
    const before = attrs.slice(0, href.index);
    const after = attrs.slice(href.index + href[0].length);
    out += `<${tok.name}${before}${href[1]}"${escapeAttr(next)}"${after}>`;
  }
  const tail = html.slice(last);
  return out + (anchorDepth > 0 ? tail : textLinks(w, tail));
}

/**
 * Rewrites every link in an email. `fn` gets each link and returns the URL
 * to use instead, or nothing to keep it. Only http(s) links are passed
 * unless `allLinks` is set. A bare URL in the text becomes an `<a>` that
 * still shows the original URL, so readers see where it goes.
 *
 * ```ts
 * rewriteLinks(html, (link) => `https://t.example.com/c?u=${encodeURIComponent(link.url)}&n=${link.index}`)
 * ```
 */
export function rewriteLinks(html: string, fn: LinkRewriter, opts: LinkOptions = {}): string {
  return walk(String(html ?? ''), { fn, opts, index: 0 }, false);
}

/** Every link in an email, in document order. Same rules as rewriteLinks. */
export function findLinks(html: string, opts: LinkOptions = {}): FoundLink[] {
  const found: FoundLink[] = [];
  rewriteLinks(html, (link) => void found.push(link), opts);
  return found;
}

/** rewriteLinks for a plain-text part: every bare http(s) URL. */
export function rewriteTextLinks(text: string, fn: LinkRewriter): string {
  let index = 0;
  return String(text ?? '').replace(URL_IN_TEXT, (raw) => {
    const [url, trailing] = splitTrailing(raw);
    const out = fn({ url, kind: 'text', text: url, index: index++ });
    return typeof out === 'string' && out !== url ? out + trailing : raw;
  });
}

export interface UnsafeLink {
  /** The attribute value as written. */
  url: string;
  tag: string;
  attribute: string;
  reason: 'script' | 'file' | 'data';
}

const URL_ATTRS = ['href', 'src', 'background', 'action', 'formaction', 'poster', 'data', 'xlink:href'];
const TARGET_ATTRS = new Set(['href', 'action', 'formaction', 'xlink:href']);

/**
 * Links no email should carry: javascript:, vbscript: and file: anywhere,
 * and data: URLs except non-SVG images in an image attribute (SVG can run script). Mail providers'
 * filters treat these as malicious, and most clients strip them anyway.
 * Outlook-only markup is checked too.
 */
export function findUnsafeLinks(html: string): UnsafeLink[] {
  const found: UnsafeLink[] = [];
  const body = String(html ?? '');
  const scan = (s: string) => {
    for (let tok = nextToken(s, 0); tok; tok = nextToken(s, tok.end)) {
      if (tok.comment) {
        const inner = tok.text.slice(4, -3);
        if (/^\[if /i.test(inner)) scan(inner);
        continue;
      }
      if (!tok.name || tok.closing) continue;
      for (const name of URL_ATTRS) {
        const value = attr(tok.attrs!, name.replace(':', '\\:'));
        if (value == null) continue;
        // Browsers ignore control characters and spaces inside a scheme.
        const link = value.replace(/[\u0000-\u0020]/g, '').toLowerCase();
        let reason: UnsafeLink['reason'] | null = null;
        if (/^(?:javascript|vbscript|livescript):/.test(link)) reason = 'script';
        else if (link.startsWith('file:')) reason = 'file';
        else if (link.startsWith('data:') && (TARGET_ATTRS.has(name) || !link.startsWith('data:image/') || link.startsWith('data:image/svg')))
          reason = 'data';
        if (reason) found.push({ url: value.trim(), tag: tok.name.toLowerCase(), attribute: name, reason });
      }
    }
  };
  scan(body);
  return found;
}

export interface UtmOptions {
  /** Replace parameters the link already has. Default false: the link's own values win. */
  override?: boolean;
}

/**
 * Adds query parameters (usually utm_source, utm_medium, utm_campaign) to an
 * http(s) link, before any #fragment. Keeps the rest of the URL exactly as
 * written. Other links, and links with an unfilled merge tag, come back as
 * they are. Empty values are skipped.
 */
export function addUtm(url: string, params: Record<string, string | number | undefined | null>, opts: UtmOptions = {}): string {
  if (!isWebLink(url)) return url;
  const hashAt = url.indexOf('#');
  const hash = hashAt >= 0 ? url.slice(hashAt) : '';
  const base = hashAt >= 0 ? url.slice(0, hashAt) : url;
  const qAt = base.indexOf('?');
  const path = qAt >= 0 ? base.slice(0, qAt) : base;
  const pairs = qAt >= 0 ? base.slice(qAt + 1).split('&').filter(Boolean) : [];
  const keyOf = (p: string) => {
    try {
      return decodeURIComponent(p.split('=')[0].replace(/\+/g, ' '));
    } catch {
      return p.split('=')[0];
    }
  };
  let changed = false;
  for (const [key, value] of Object.entries(params)) {
    if (value == null || value === '') continue;
    const pair = `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`;
    const at = pairs.findIndex((p) => keyOf(p) === key);
    if (at < 0) pairs.push(pair);
    else if (opts.override) pairs[at] = pair;
    else continue;
    changed = true;
  }
  if (!changed) return url;
  return `${path}?${pairs.join('&')}${hash}`;
}
