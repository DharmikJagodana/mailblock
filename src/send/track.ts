/**
 * Open tracking, unsubscribe headers and prepareEmail, which runs every
 * send-time step for one recipient.
 */
import { escapeAttr } from './html';
import { rewriteLinks, rewriteTextLinks, addUtm, type FoundLink, type LinkKind } from './links';
import { fillTags, fillSubject, type FillTagsOptions } from './tags';
import { htmlToText } from '../render/text';
import { setPreheader, setTitle, setLanguage, addEmailMeta } from './document';
import { nextToken } from './html';

export interface OpenPixelOptions {
  /**
   * 'bottom' puts the image just before `</body>`, 'top' just after `<body>`.
   * 'auto' (default) uses bottom unless the email is near Gmail's 102 KB
   * clipping limit: Gmail cuts the end of a longer email, and a pixel there
   * would never load, so opens would go uncounted.
   */
  position?: 'auto' | 'top' | 'bottom';
}

const CLIP_SAFE_BYTES = 90 * 1024;

/**
 * Adds a 1x1 open-tracking image. It has empty alt text, so screen readers
 * and the inbox preview skip it, and no border or spacing.
 */
export function addOpenPixel(html: string, url: string, opts: OpenPixelOptions = {}): string {
  const s = String(html ?? '');
  const img = `<img src="${escapeAttr(url)}" width="1" height="1" alt="" border="0" style="display:block;width:1px;height:1px;border:0;margin:0;padding:0;" />`;
  const size = new TextEncoder().encode(s).length;
  const top = opts.position === 'top' || (opts.position !== 'bottom' && size > CLIP_SAFE_BYTES);
  if (top) {
    const body = /<body\b[^>]*>/i.exec(s);
    return body ? s.slice(0, body.index + body[0].length) + img + s.slice(body.index + body[0].length) : img + s;
  }
  const end = s.toLowerCase().lastIndexOf('</body');
  return end < 0 ? s + img : s.slice(0, end) + img + s.slice(end);
}

export interface UnsubscribeOptions {
  /** An https link that unsubscribes the recipient. */
  url?: string;
  /** An address that unsubscribes whoever writes to it: "u@acme.com", or with a subject. */
  mailto?: string | { email: string; subject?: string };
  /**
   * Adds List-Unsubscribe-Post (RFC 8058), so mail apps show an Unsubscribe
   * button that works in one click. Gmail and Yahoo require it from bulk
   * senders. Your url must then accept a POST with the body
   * `List-Unsubscribe=One-Click` and unsubscribe without asking anything.
   * Default true when there is a url.
   */
  oneClick?: boolean;
}

/**
 * The List-Unsubscribe headers, ready for buildMime's `headers` or your
 * mail library: `{ 'List-Unsubscribe': '<https://…>, <mailto:…>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }`.
 */
export function unsubscribeHeaders(opts: UnsubscribeOptions): Record<string, string> {
  const links: string[] = [];
  const clean = (v: string, what: string) => {
    const s = String(v ?? '').trim();
    if (!s || /[\s<>"]/.test(s)) throw new Error(`The unsubscribe ${what} can't contain spaces, quotes or angle brackets: ${JSON.stringify(v)}`);
    return s;
  };
  if (opts.url) {
    const url = clean(opts.url, 'url');
    if (!/^https:\/\//i.test(url)) throw new Error('The unsubscribe url must start with https://');
    links.push(`<${url}>`);
  }
  if (opts.mailto) {
    const m = typeof opts.mailto === 'string' ? { email: opts.mailto } : opts.mailto;
    const email = clean(m.email.replace(/^mailto:/i, ''), 'address');
    links.push(`<mailto:${email}${m.subject ? `?subject=${encodeURIComponent(m.subject)}` : ''}>`);
  }
  if (!links.length) throw new Error('unsubscribeHeaders needs a url, a mailto address or both');
  const headers: Record<string, string> = { 'List-Unsubscribe': links.join(', ') };
  if (opts.url && opts.oneClick !== false) headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  return headers;
}

export interface PrepareOptions extends FillTagsOptions {
  /** Merge data. Values can be functions; see fillTags. */
  data?: Record<string, unknown>;
  /** The subject, with merge tags filled from `data`. */
  subject?: string;
  /** Campaign parameters added to every web link that isn't marked data-notrack. */
  utm?: Record<string, string | number | undefined | null>;
  /**
   * Click tracking: return the tracked URL for a link, or nothing to leave it.
   * `link.url` already has the utm parameters. Links marked data-notrack,
   * including ones a tag function returned as `{ url, track: false }`, are never passed.
   */
  click?: (link: FoundLink) => string | null | undefined | void;
  /** Which kinds of link in the HTML to track. Default: all of them. Links in your own text part are always passed. */
  clickKinds?: LinkKind[];
  /** The open-tracking image's URL, or its URL and position. */
  openPixel?: string | ({ url: string } & OpenPixelOptions);
  /** Adds the List-Unsubscribe headers. */
  unsubscribe?: UnsubscribeOptions;
  /** Inbox preview text, with merge tags filled from `data`. Replaces any preheader already in the HTML. */
  preheader?: string;
  /**
   * The document's <title>. Default: the filled subject, put in only when the
   * HTML's title is missing or empty. A string sets it; false leaves it alone.
   */
  title?: string | false;
  /** Sets lang (and dir, from the language unless given) on <html> and <body>, e.g. the recipient's language. */
  lang?: string;
  dir?: 'ltr' | 'rtl';
  /** Adds missing doctype, charset, viewport and Apple/iOS meta tags (addEmailMeta). Default false. */
  addMeta?: boolean;
  /** Your own text part; false for none. Default: made from the final HTML, so it carries the tracked links. */
  text?: string | false;
}

export interface PreparedEmail {
  html: string;
  /** Undefined when `text: false`. */
  text?: string;
  /** Undefined when no subject was given. */
  subject?: string;
  headers: Record<string, string>;
  /** Every link that was passed to `click`, with what it became. */
  tracked: Array<FoundLink & { tracked: string }>;
}

/**
 * Every send-time step for one recipient, in the order that keeps them from
 * undoing each other: merge tags (functions included), the document's meta
 * tags, language, title and preheader, utm parameters, click tracking, the
 * open pixel, the text part and the unsubscribe headers.
 *
 * ```ts
 * const email = prepareEmail(rendered.html, {
 *   subject: 'Your {{month}} update',
 *   data: { ...recipient, unsubscribe: () => ({ url: unsubUrl, track: false }) },
 *   utm: { utm_source: 'newsletter', utm_medium: 'email' },
 *   click: (link) => `https://t.acme.com/c/${sign({ u: link.url, r: recipient.id })}`,
 *   openPixel: `https://t.acme.com/o/${sign({ r: recipient.id })}.gif`,
 *   unsubscribe: { url: unsubUrl, mailto: 'unsubscribe@acme.com' },
 * });
 * ```
 */
export function prepareEmail(html: string, opts: PrepareOptions = {}): PreparedEmail {
  let out = opts.data ? fillTags(html, opts.data, opts) : String(html ?? '');
  const subject = opts.subject != null ? (opts.data ? fillSubject(opts.subject, opts.data, opts) : opts.subject) : undefined;
  if (opts.addMeta) out = addEmailMeta(out);
  if (opts.lang) out = setLanguage(out, opts.lang, opts.dir);
  if (typeof opts.title === 'string') out = setTitle(out, opts.data ? fillSubject(opts.title, opts.data, opts) : opts.title);
  else if (opts.title !== false && subject && !hasTitle(out)) out = setTitle(out, subject);
  if (opts.preheader != null) out = setPreheader(out, opts.data ? fillSubject(opts.preheader, opts.data, opts) : opts.preheader);
  const tracked: PreparedEmail['tracked'] = [];
  const track = (link: FoundLink, textPart = false) => {
    const url = opts.utm ? addUtm(link.url, opts.utm) : link.url;
    if (!opts.click || (!textPart && opts.clickKinds && !opts.clickKinds.includes(link.kind))) return url;
    const next = opts.click({ ...link, url });
    if (typeof next === 'string' && next) {
      tracked.push({ ...link, url, tracked: next });
      return next;
    }
    return url;
  };
  if (opts.utm || opts.click) out = rewriteLinks(out, (link) => track(link));
  if (opts.openPixel) {
    const p = typeof opts.openPixel === 'string' ? { url: opts.openPixel } : opts.openPixel;
    out = addOpenPixel(out, p.url, p);
  }
  let text: string | undefined;
  if (opts.text === false) text = undefined;
  else if (opts.text == null) text = htmlToText(out);
  else {
    text = opts.data ? fillTextPart(opts.text, opts) : opts.text;
    if (opts.utm || opts.click) text = rewriteTextLinks(text, (link) => track(link, true));
  }
  return {
    html: out,
    text,
    subject,
    headers: opts.unsubscribe ? unsubscribeHeaders(opts.unsubscribe) : {},
    tracked,
  };
}

/** A text part you wrote yourself gets its tags filled like a subject, line breaks kept. */
function fillTextPart(text: string, opts: PrepareOptions): string {
  return text
    .split('\n')
    .map((line) => fillSubject(line, opts.data!, opts))
    .join('\n');
}


/** True when the HTML has a <title> with text in it. */
function hasTitle(html: string): boolean {
  for (let tok = nextToken(html, 0); tok; tok = nextToken(html, tok.end)) {
    if (tok.name?.toLowerCase() === 'title' && !tok.closing) {
      const end = html.toLowerCase().indexOf('</title', tok.end);
      return end > tok.end && html.slice(tok.end, end).trim() !== '';
    }
  }
  return false;
}
