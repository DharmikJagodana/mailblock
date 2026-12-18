import type { Token } from '../types/internal';
import { nextToken } from '../send/html';

/**
 * Plain-text version of a rendered email, for the text/plain part of a
 * multipart message. Works on the final HTML so repeats, conditions and
 * merge tags are already resolved.
 */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', bull: '•', hellip: '…', copy: '©', reg: '®', trade: '™', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Removes every span from `open` to the next `close` (case-insensitive), in one pass. */
function removeSpans(s: string, open: string, close: string): string {
  const lower = s.toLowerCase();
  let out = '';
  let last = 0;
  for (let i = lower.indexOf(open); i >= 0; i = lower.indexOf(open, last)) {
    const end = lower.indexOf(close, i + open.length);
    if (end < 0) break;
    out += s.slice(last, i);
    last = end + close.length;
  }
  return out + s.slice(last);
}

/**
 * For each tag whose name passes `match`, from the tag to its next closing
 * tag: `fn` returns the replacement, or null to keep the tag and go on after
 * it. Uses the same linear tokenizer as the send utilities, so attributes
 * holding "<" or ">" are read correctly and broken markup can't make it slow.
 */
function replaceElements(s: string, match: (name: string) => boolean, fn: (tag: Token, inner: string) => string | null): string {
  const lower = s.toLowerCase();
  const missing = new Set<string>();
  let out = '';
  let last = 0;
  for (let tok = nextToken(s, 0); tok; tok = nextToken(s, tok.end)) {
    const name = tok.name?.toLowerCase();
    if (!name || tok.closing || !match(name) || tok.start < last) continue;
    const close = `</${name}>`;
    const end = missing.has(close) ? -1 : lower.indexOf(close, tok.end);
    if (end < 0) {
      missing.add(close);
      continue;
    }
    const r = fn(tok, s.slice(tok.end, end));
    if (r === null) continue;
    out += s.slice(last, tok.start) + r;
    last = end + close.length;
    tok = { ...tok, end: last };
  }
  return out + s.slice(last);
}

/** Replaces single tags (and, with `comments`, comments) with what `fn` returns. */
function mapTags(s: string, fn: (tag: Token) => string | undefined): string {
  let out = '';
  let last = 0;
  for (let tok = nextToken(s, 0); tok; tok = nextToken(s, tok.end)) {
    const r = fn(tok);
    if (r === undefined) continue;
    out += s.slice(last, tok.start) + r;
    last = tok.end;
  }
  return out + s.slice(last);
}

const attrOf = (tok: Token, name: string): string | undefined => {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tok.attrs ?? '');
  return m ? (m[1] ?? m[2]) : undefined;
};

export function htmlToText(html: string): string {
  let s = String(html ?? '');
  s = replaceElements(s, (n) => n === 'head', () => '');
  // Content for everyone but Outlook (<!--[if !mso]><!-->…<!--<![endif]-->) stays; Outlook-only copies go.
  s = s.replace(/<!--\[if [^\]<]*\]><!-->/gi, '').replace(/<!--<!\[endif\]-->/gi, '');
  s = removeSpans(s, '<!--[if', '<![endif]-->');
  s = removeSpans(s, '<!--', '-->');
  s = replaceElements(s, (n) => n === 'style' || n === 'script' || n === 'title', () => '');
  // Hidden blocks: the preheader and mobile-only duplicates.
  s = replaceElements(s, (n) => n === 'div', (tag) => (/display:\s*none/i.test(attrOf(tag, 'style') ?? '') ? '' : null));
  s = mapTags(s, (tag) => (tag.name?.toLowerCase() === 'img' ? (attrOf(tag, 'alt') ?? '') : undefined));
  s = replaceElements(s, (n) => n === 'a', (tag, inner) => {
    const href = attrOf(tag, 'href');
    if (href === undefined) return null;
    const label = decode(mapTags(inner, (t) => (t.name || t.comment ? '' : undefined))).trim();
    const url = decode(href).trim();
    if (!url || url === '#' || url.startsWith('#')) return label;
    if (!label || label === url || `mailto:${label}` === url || `tel:${label}` === url) return url.replace(/^mailto:/, '');
    return `${label} (${url})`;
  });
  s = replaceElements(s, (n) => /^h[1-4]$/.test(n), (_tag, t) => `\n\n${t}\n`);
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = mapTags(s, (t) => (t.name?.toLowerCase() === 'li' && !t.closing ? '\n- ' : undefined));
  s = s.replace(/<\/(p|div|li|tr|table|ul|ol|blockquote)>/gi, '\n');
  s = s.replace(/<\/(td|th)>/gi, '\t');
  s = mapTags(s, () => '');
  s = decode(s);
  const lines = s
    .split('\n')
    .map((l) =>
      l
        .split('\t')
        .map((c) => c.replace(/[  ]+/g, ' ').trim())
        .filter(Boolean)
        .join(' | ')
    );
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
