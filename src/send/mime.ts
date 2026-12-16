/**
 * Headers, addresses and raw MIME for sending an email yourself: through the
 * Gmail API, Microsoft Graph, Amazon SES or any API that takes a raw
 * message. Pure functions that run in Node 18+ and browsers; nothing here
 * opens a connection.
 */

export interface Address {
  name?: string;
  email: string;
}
export type AddressInput = string | Address;

const ASCII = /^[\x20-\x7e]*$/;
const LINE_BREAKS = /[\r\n]+/g;

/** A header value on one line, so it can't start a new header. */
const oneLine = (v: unknown) => String(v ?? '').replace(LINE_BREAKS, ' ');

function utf8(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += B64[a >> 2] + B64[((a & 3) << 4) | ((b ?? 0) >> 4)];
    out += b === undefined ? '=' : B64[((b & 15) << 2) | ((c ?? 0) >> 6)];
    out += c === undefined ? '=' : B64[c & 63];
  }
  return out;
}

/**
 * RFC 2047 encoding for a subject or display name: returned as is when it
 * is plain ASCII, otherwise as UTF-8 encoded words that never split a
 * character. Line breaks become spaces.
 *
 * `encodeHeader('Grüße')` → `=?UTF-8?B?R3LDvMOfZQ==?=`
 */
export function encodeHeader(value: unknown): string {
  const s = oneLine(value);
  if (ASCII.test(s) && !/=\?/.test(s)) return s;
  // 45 bytes → 60 base64 characters; with "=?UTF-8?B?" and "?=" a word stays under 75.
  const words: number[][] = [];
  let chunk: number[] = [];
  for (const ch of s) {
    const bytes = utf8(ch);
    if (chunk.length + bytes.length > 45) {
      words.push(chunk.splice(0));
    }
    chunk.push(...bytes);
  }
  if (chunk.length) words.push(chunk);
  return words.map((w) => `=?UTF-8?B?${base64(Uint8Array.from(w))}?=`).join(' ');
}

// Characters that make a display name need quotes (RFC 5322 "specials").
const SPECIALS = /[()<>[\]:;@\\,."]/;

/**
 * `Name <email>` for a From, To, Cc or Reply-To header. The name is quoted
 * when it has punctuation and encoded when it isn't ASCII; the address must
 * be valid. Throws on an invalid address rather than sending to the wrong place.
 */
export function formatAddress(input: AddressInput): string {
  const a = typeof input === 'string' ? parseAddress(input) : input;
  const email = oneLine(a?.email).trim();
  if (!a || !isValidEmail(email)) throw new Error(`Not a valid email address: ${JSON.stringify(typeof input === 'string' ? input : input?.email)}`);
  const name = oneLine(a.name).replace(/\s+/g, ' ').trim();
  if (!name) return email;
  if (!ASCII.test(name)) return `${encodeHeader(name)} <${email}>`;
  return SPECIALS.test(name) ? `"${name.replace(/[\\"]/g, '\\$&')}" <${email}>` : `${name} <${email}>`;
}

/**
 * Reads `Name <a@b.com>`, `"Last, First" <a@b.com>` or `a@b.com`.
 * Returns null when there is no valid address.
 */
export function parseAddress(value: string): Address | null {
  const s = oneLine(value).trim();
  const angle = /^(.*?)<\s*([^<>\s]+)\s*>\s*$/.exec(s);
  const email = (angle ? angle[2] : s).trim();
  if (!isValidEmail(email)) return null;
  let name = angle ? angle[1].trim() : '';
  if (/^".*"$/.test(name)) name = name.slice(1, -1).replace(/\\(.)/g, '$1');
  return name ? { name, email } : { email };
}

/** Splits `a@b.com, "Last, First" <c@d.com>` on the commas between addresses. Invalid entries are dropped. */
export function parseAddressList(value: string): Address[] {
  const parts: string[] = [];
  let cur = '';
  let quoted = false;
  let angle = false;
  for (const ch of String(value ?? '')) {
    if (ch === '"' && !angle) quoted = !quoted;
    else if (ch === '<' && !quoted) angle = true;
    else if (ch === '>' && !quoted) angle = false;
    if ((ch === ',' || ch === ';') && !quoted && !angle) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  parts.push(cur);
  return parts.map(parseAddress).filter((a): a is Address => !!a);
}

/**
 * A practical address check: what mail providers accept, not every form
 * RFC 5321 allows. Letters from any script are allowed (internationalised
 * addresses); quoted local parts and IP-address domains are not.
 */
export function isValidEmail(value: unknown): boolean {
  if (typeof value !== 'string' || value.length > 254) return false;
  const at = value.lastIndexOf('@');
  if (at < 1) return false;
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  if (local.length > 64) return false;
  if (!/^[\p{L}\p{N}!#$%&'*+/=?^_`{|}~-]+(?:\.[\p{L}\p{N}!#$%&'*+/=?^_`{|}~-]+)*$/u.test(local)) return false;
  const labels = domain.split('.');
  if (labels.length < 2) return false;
  return (
    labels.every((l) => l.length > 0 && l.length <= 63 && /^[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?$/u.test(l)) &&
    /^(?:\p{L}{2,}|xn--[a-z0-9-]+)$/iu.test(labels[labels.length - 1])
  );
}

// The file types Gmail refuses to send or receive as attachments, also inside
// archives. Sending one fails at Gmail and hurts sender reputation elsewhere.
const BLOCKED_EXTENSIONS = new Set(
  (
    'ade adp apk appx appxbundle bat cab chm cmd com cpl diagcab diagcfg ' +
    'diagpack dll dmg ex ex_ exe hta img ins iso isp jar jnlp js jse lib lnk ' +
    'mde msc msi msix msixbundle msp mst nsh pif ps1 scr sct shb sys vb vbe ' +
    'vbs vhd vhdx vxd wsc wsf wsh xll'
  ).split(' '),
);

/**
 * True for a file name (or a separately stored extension) that mail
 * providers block as possible malware: .exe, .js, .iso and the rest of
 * Gmail's list. Trailing dots and spaces ("invoice.exe. ") don't hide it.
 */
export function isBlockedAttachment(filename: string, extension?: string): boolean {
  // Trailing dots and spaces dropped with a loop, not a regex, so long runs stay fast.
  const clean = (v: unknown) => {
    const s = String(v ?? '').toLowerCase();
    let end = s.length;
    while (end > 0 && (s[end - 1] === '.' || /\s/.test(s[end - 1]))) end--;
    return s.slice(0, end).trim();
  };
  const parts = clean(filename).split('.');
  const fromName = parts.length > 1 ? parts.pop()! : '';
  const fromExt = clean(extension).replace(/^\./, '');
  return [fromName, fromExt].some((e) => !!e && BLOCKED_EXTENSIONS.has(e));
}

export interface MimeAttachment {
  filename: string;
  /** The file's bytes, or a base64 string of them. */
  content: Uint8Array | string;
  /** Defaults to application/octet-stream. */
  contentType?: string;
  /** Content-ID for an inline image used as `<img src="cid:…">`. */
  cid?: string;
}

export interface MimeMessage {
  from: AddressInput;
  to?: AddressInput | AddressInput[];
  cc?: AddressInput | AddressInput[];
  /**
   * Written into the message, which is what the Gmail API and Microsoft
   * Graph need to deliver to Bcc. Leave it out when you hand the message to
   * an SMTP server yourself and pass the Bcc recipients as envelope addresses.
   */
  bcc?: AddressInput | AddressInput[];
  replyTo?: AddressInput | AddressInput[];
  subject: string;
  html?: string;
  text?: string;
  /** Extra headers such as List-Unsubscribe. A value of undefined is skipped. */
  headers?: Record<string, string | undefined | null>;
  attachments?: MimeAttachment[];
  /** Defaults to now. */
  date?: Date;
  /** Defaults to a random id at the sender's domain. Pass false to leave it to the sending service. */
  messageId?: string | false;
}

// Headers buildMime writes itself; setting them in `headers` would make a
// second, conflicting copy.
const OWN_HEADERS = new Set(
  ['from', 'to', 'cc', 'bcc', 'reply-to', 'subject', 'date', 'message-id', 'mime-version', 'content-type', 'content-transfer-encoding'],
);
const HEADER_NAME = /^[!-9;-~]+$/;

function list(v: AddressInput | AddressInput[] | undefined): string[] {
  return (Array.isArray(v) ? v : v == null ? [] : [v]).map(formatAddress);
}

function randomId(bytes = 12): string {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** RFC 5322 date, in UTC: `Wed, 16 Dec 2026 10:16:42 +0000`. */
export function mimeDate(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${DAYS[d.getUTCDay()]}, ${p(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} +0000`;
}

/** Folds a header line at spaces so no line passes 78 characters where it can be helped. */
function fold(line: string): string {
  if (line.length <= 78) return line;
  const out: string[] = [];
  let cur = '';
  for (const word of line.split(' ')) {
    if (cur && cur.length + 1 + word.length > 78) {
      out.push(cur);
      cur = word;
    } else cur = cur ? `${cur} ${word}` : word;
  }
  out.push(cur);
  return out.join('\r\n ');
}

/** Quoted-printable (RFC 2045) for a UTF-8 body: CRLF lines, none over 76 characters. */
export function quotedPrintable(text: string): string {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  return lines
    .map((line) => {
      const bytes = utf8(line);
      let out = '';
      let len = 0;
      for (let i = 0; i < bytes.length; i++) {
        const b = bytes[i];
        const last = i === bytes.length - 1;
        const plain = (b >= 33 && b <= 126 && b !== 61) || ((b === 32 || b === 9) && !last);
        const piece = plain ? String.fromCharCode(b) : `=${b.toString(16).toUpperCase().padStart(2, '0')}`;
        if (len + piece.length > 75) {
          out += '=\r\n';
          len = 0;
        }
        out += piece;
        len += piece.length;
      }
      return out;
    })
    .join('\r\n');
}

const wrap76 = (s: string) => s.replace(/.{1,76}/g, '$&\r\n').trimEnd();

/** RFC 2231 filename parameters, with a plain fallback for old clients. */
function fileParams(name: string, param: 'name' | 'filename'): string {
  const clean = oneLine(name).replace(/[\\"]/g, '_');
  if (ASCII.test(clean)) return `${param}="${clean}"`;
  const pct = Array.from(utf8(clean), (b) =>
    /[A-Za-z0-9!#$&+\-.^_`|~]/.test(String.fromCharCode(b)) ? String.fromCharCode(b) : `%${b.toString(16).toUpperCase().padStart(2, '0')}`,
  ).join('');
  return `${param}="${encodeHeader(clean)}"; ${param}*=UTF-8''${pct}`;
}

function attachmentPart(a: MimeAttachment): string[] {
  const type = oneLine(a.contentType || 'application/octet-stream').replace(/[;"]/g, '');
  const data = typeof a.content === 'string' ? a.content.replace(/\s+/g, '') : base64(a.content);
  const inline = !!a.cid;
  return [
    fold(`Content-Type: ${type}; ${fileParams(a.filename, 'name')}`),
    fold(`Content-Disposition: ${inline ? 'inline' : 'attachment'}; ${fileParams(a.filename, 'filename')}`),
    ...(inline ? [`Content-ID: <${oneLine(a.cid).replace(/[<>\s]/g, '')}>`] : []),
    'Content-Transfer-Encoding: base64',
    '',
    wrap76(data),
  ];
}

function multipart(type: string, parts: string[][]): string[] {
  const boundary = `=_mb_${randomId()}`;
  const out = [`Content-Type: multipart/${type}; boundary="${boundary}"`, ''];
  for (const p of parts) out.push(`--${boundary}`, ...p);
  out.push(`--${boundary}--`);
  return out;
}

const textPart = (subtype: 'plain' | 'html', body: string) => [
  `Content-Type: text/${subtype}; charset=UTF-8`,
  'Content-Transfer-Encoding: quoted-printable',
  '',
  quotedPrintable(body),
];

/**
 * A complete raw message (RFC 5322 with MIME, CRLF line endings), ready for
 * the Gmail API (`toBase64(raw, { url: true })`), Microsoft Graph
 * (`toBase64(raw)`), SES SendRawEmail or an SMTP client.
 *
 * - HTML and text go as multipart/alternative, text first.
 * - Attachments with a `cid` go as inline parts beside the HTML.
 * - Bodies are quoted-printable, so no line passes the 998-character limit.
 * - Every header value is kept on one line, so a name, subject or header
 *   value from user data can't add headers such as Bcc. Header names that
 *   aren't valid, or that would repeat one buildMime writes, throw.
 * - Boundaries are random, so no body can contain one by chance.
 */
export function buildMime(msg: MimeMessage): string {
  const from = list(msg.from);
  if (from.length !== 1) throw new Error('buildMime needs exactly one From address');
  const to = list(msg.to);
  const cc = list(msg.cc);
  const bcc = list(msg.bcc);
  if (!to.length && !cc.length && !bcc.length) throw new Error('buildMime needs at least one recipient');
  const replyTo = list(msg.replyTo);

  const head: string[] = [`From: ${from[0]}`];
  if (to.length) head.push(`To: ${to.join(', ')}`);
  if (cc.length) head.push(`Cc: ${cc.join(', ')}`);
  if (bcc.length) head.push(`Bcc: ${bcc.join(', ')}`);
  if (replyTo.length) head.push(`Reply-To: ${replyTo.join(', ')}`);
  head.push(`Subject: ${encodeHeader(msg.subject)}`);
  head.push(`Date: ${mimeDate(msg.date)}`);
  if (msg.messageId !== false) {
    const domain = from[0].replace(/^.*@/, '').replace(/>$/, '');
    const id = msg.messageId ? oneLine(msg.messageId).replace(/[<>\s]/g, '') : `${randomId(16)}@${domain}`;
    head.push(`Message-ID: <${id}>`);
  }
  for (const [rawName, value] of Object.entries(msg.headers ?? {})) {
    if (value == null) continue;
    const name = rawName.trim();
    if (!HEADER_NAME.test(name)) throw new Error(`Not a valid header name: ${JSON.stringify(rawName)}`);
    if (OWN_HEADERS.has(name.toLowerCase())) throw new Error(`Set ${name} through buildMime's own field, not headers`);
    head.push(`${name}: ${ASCII.test(oneLine(value)) ? oneLine(value) : encodeHeader(value)}`);
  }
  head.push('MIME-Version: 1.0');

  const html = msg.html != null && msg.html !== '' ? msg.html : undefined;
  const text = msg.text != null && msg.text !== '' ? msg.text : undefined;
  let body: string[];
  if (html && text) body = multipart('alternative', [textPart('plain', text), textPart('html', html)]);
  else if (html) body = textPart('html', html);
  else body = textPart('plain', text ?? '');

  const atts = msg.attachments ?? [];
  const inline = atts.filter((a) => a.cid);
  const files = atts.filter((a) => !a.cid);
  if (inline.length) body = multipart('related', [body, ...inline.map(attachmentPart)]);
  if (files.length) body = multipart('mixed', [body, ...files.map(attachmentPart)]);

  return [...head.map(fold), ...body].join('\r\n') + '\r\n';
}

/** Base64 of a raw message: standard for Microsoft Graph, `{ url: true }` for the Gmail API's `raw` field. */
export function toBase64(raw: string, opts: { url?: boolean } = {}): string {
  const b = base64(utf8(raw));
  return opts.url ? b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : b;
}
