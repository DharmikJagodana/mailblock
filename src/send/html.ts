/** Internal HTML helpers shared by the send utilities. Not exported from the package. */

export interface Token {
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
export function nextToken(html: string, from: number): Token | null {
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

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Decodes the HTML entities a URL is likely to carry. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

export const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

export const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const ATTR = /(\s)([^\s"'>\/=]+)(?:(\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

/** Attributes of a tag (names lower-cased, values decoded). */
export function parseAttrs(attrs: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of attrs.matchAll(ATTR)) {
    const name = m[2].toLowerCase();
    if (!(name in out)) out[name] = m[3] ? decodeEntities(m[4] ?? m[5] ?? m[6] ?? '') : '';
  }
  return out;
}

/** Calls `fn` for each attribute with a value and puts back what it returns (already escaped for double quotes), or keeps it. */
export function mapAttrs(attrs: string, fn: (name: string, value: string) => string | undefined): string {
  return attrs.replace(ATTR, (all, sp: string, name: string, eq: string | undefined, dq?: string, sq?: string, uq?: string) => {
    if (!eq) return all;
    const next = fn(name.toLowerCase(), decodeEntities(dq ?? sq ?? uq ?? ''));
    return next === undefined ? all : `${sp}${name}${eq}"${next}"`;
  });
}
