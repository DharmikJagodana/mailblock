/**
 * The parts of an email around its content: the inbox preview text
 * (preheader), the <title>, the language and direction, and the <meta> tags
 * mail apps read. mailblock's own renders already have all of these; use
 * these for HTML from other editors, or to set them per recipient.
 */
import type { PreheaderOptions } from '../types';
import type { Token } from '../types/internal';
import { nextToken, escapeAttr, escapeText } from './html';
import { ErrorText } from '../catalog';
import { Direction } from "../types/enums";

/** The first opening tag with this name, outside comments. */
function findOpen(html: string, name: string, from = 0): Token | null {
  for (let tok = nextToken(html, from); tok; tok = nextToken(html, tok.end)) {
    if (tok.name && !tok.closing && tok.name.toLowerCase() === name) return tok;
  }
  return null;
}

/** The first closing tag with this name after `from`. */
function findClose(html: string, name: string, from: number): Token | null {
  for (let tok = nextToken(html, from); tok; tok = nextToken(html, tok.end)) {
    if (tok.name && tok.closing && tok.name.toLowerCase() === name) return tok;
  }
  return null;
}

/** Sets (or with null, removes) attributes on one tag, keeping the others as written. */
function setAttrs(tok: Token, values: Record<string, string | null | undefined>): string {
  let attrs = tok.attrs ?? '';
  for (const [name, value] of Object.entries(values)) {
    if (value === undefined) continue;
    const re = new RegExp(`\\s${name}(?:\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'>]+))?(?=[\\s/>]|$)`, 'i');
    attrs = attrs.replace(re, '');
    if (value !== null) {
      const trimmed = attrs.trimEnd();
      const selfClose = trimmed.endsWith('/');
      const base = selfClose ? trimmed.slice(0, -1).trimEnd() : attrs;
      attrs = `${base} ${name}="${escapeAttr(value)}"${selfClose ? ' /' : ''}`;
    }
  }
  return `<${tok.name}${attrs}>`;
}

// Invisible characters after the preview text, so inbox previews don't pull in the start of the email.
const FILLER = '&#847;&zwnj;&nbsp;'.repeat(60);
const HIDDEN = 'display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;';

/**
 * Sets the inbox preview text (preheader): a hidden block at the top of the
 * body that mail apps show next to the subject. Replaces a preheader that is
 * already there (a hidden block at the start of the body, as mailblock, MJML
 * and most editors write it). An empty text removes it.
 */
export function setPreheader(html: string, text: string, opts: PreheaderOptions = {}): string {
  const s = String(html ?? '');
  const body = findOpen(s, 'body');
  const at = body ? body.end : 0;
  // An existing preheader: the first element in the body, hidden with display:none.
  let removeEnd = at;
  const first = nextToken(s, at);
  if (first && first.name && !first.closing && /^(div|span)$/i.test(first.name) && /^\s*$/.test(s.slice(at, first.start))) {
    const style = /\sstyle\s*=\s*("([^"]*)"|'([^']*)')/i.exec(first.attrs ?? '');
    if (style && /display\s*:\s*none/i.test(style[2] ?? style[3] ?? '')) {
      const close = findClose(s, first.name.toLowerCase(), first.end);
      if (close) removeEnd = close.end;
    }
  }
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  const block = clean ? `<div data-preheader style="${HIDDEN}">${escapeText(clean)}${opts.filler === false ? '' : FILLER}</div>` : '';
  return s.slice(0, at) + block + s.slice(removeEnd);
}

/**
 * Sets the document's <title>. Some mail apps and every browser "view online"
 * page show it, and screen readers read it first. Use the subject.
 */
export function setTitle(html: string, title: string): string {
  const s = String(html ?? '');
  const t = escapeText(String(title ?? '').replace(/\s+/g, ' ').trim());
  const open = findOpen(s, 'title');
  if (open) {
    const lower = s.toLowerCase();
    const end = lower.indexOf('</title', open.end);
    if (end >= 0) return s.slice(0, open.end) + t + s.slice(end);
  }
  const head = findOpen(s, 'head');
  if (head) return s.slice(0, head.end) + `<title>${t}</title>` + s.slice(head.end);
  const root = findOpen(s, 'html');
  if (root) return s.slice(0, root.end) + `<head><title>${t}</title></head>` + s.slice(root.end);
  return s;
}

const RTL = new Set(['ar', 'arc', 'ckb', 'dv', 'fa', 'he', 'iw', 'ks', 'ku', 'ps', 'sd', 'ug', 'ur', 'yi']);

/** 'rtl' for languages written right to left (Arabic, Hebrew, Persian, Urdu…), else 'ltr'. */
export function textDirection(lang: string): Direction {
  return RTL.has(String(lang ?? '').toLowerCase().split(/[-_]/)[0]) ? Direction.Rtl : Direction.Ltr;
}

/**
 * Sets `lang` (and `dir`) on `<html>`, and `dir` on `<body>`. Screen readers
 * use lang to pick a voice and pronunciation; dir makes right-to-left
 * languages read and align correctly. `dir` defaults to the language's own direction.
 */
export function setLanguage(html: string, lang: string, dir: Direction = textDirection(lang)): string {
  let s = String(html ?? '');
  if (!/^[A-Za-z]{2,8}(?:[-_][A-Za-z0-9]{1,8})*$/.test(String(lang ?? ''))) throw new Error(ErrorText.notLanguageCode(lang));
  const tag = lang.replace(/_/g, '-');
  const root = findOpen(s, 'html');
  if (root) s = s.slice(0, root.start) + setAttrs(root, { lang: tag, 'xml:lang': /xmlns=/i.test(root.attrs ?? '') ? tag : undefined, dir }) + s.slice(root.end);
  const body = findOpen(s, 'body');
  if (body) s = s.slice(0, body.start) + setAttrs(body, { dir }) + s.slice(body.end);
  return s;
}

// Each entry: whether a <meta> tag's attributes already cover it, and the tag to add if none does.
const META: Array<{ has: (attrs: string) => boolean; tag: string }> = [
  { has: (a) => /\scharset\s*=|content-type/i.test(a), tag: '<meta http-equiv="Content-Type" content="text/html; charset=UTF-8">' },
  { has: (a) => /\sname\s*=\s*["']?viewport\b/i.test(a), tag: '<meta name="viewport" content="width=device-width, initial-scale=1">' },
  { has: (a) => /x-apple-disable-message-reformatting/i.test(a), tag: '<meta name="x-apple-disable-message-reformatting">' },
  { has: (a) => /\sname\s*=\s*["']?format-detection\b/i.test(a), tag: '<meta name="format-detection" content="telephone=no, date=no, address=no, email=no, url=no">' },
];

/**
 * Adds what an email's <head> should have and doesn't: a doctype, the UTF-8
 * charset (without it some apps garble accented letters), the mobile
 * viewport, Apple Mail's no-reformatting tag, and format-detection so iOS
 * doesn't turn dates, numbers and addresses into blue links. Tags already
 * there are left alone.
 */
export function addEmailMeta(html: string): string {
  let s = String(html ?? '');
  const head = findOpen(s, 'head');
  const metas: string[] = [];
  if (head) {
    for (let tok = nextToken(s, head.end); tok; tok = nextToken(s, tok.end)) {
      const name = tok.name?.toLowerCase();
      if (name === 'head' && tok.closing) break;
      if (name === 'meta' && !tok.closing) metas.push(tok.attrs ?? '');
    }
  }
  const missing = META.filter((m) => !metas.some(m.has)).map((m) => m.tag).join('');
  if (missing) {
    if (head) s = s.slice(0, head.end) + missing + s.slice(head.end);
    else {
      const root = findOpen(s, 'html');
      s = root ? s.slice(0, root.end) + `<head>${missing}</head>` + s.slice(root.end) : s;
    }
  }
  if (!/^\s*(?:<\?xml[^>]*>\s*)?<!doctype/i.test(s) && findOpen(s, 'html')) s = '<!DOCTYPE html>' + s;
  return s;
}
