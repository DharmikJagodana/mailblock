import { describe, it, expect } from 'vitest';
import {
  encodeHeader,
  formatAddress,
  parseAddress,
  parseAddressList,
  isValidEmail,
  isBlockedAttachment,
  buildMime,
  quotedPrintable,
  toBase64,
  mimeDate,
} from '../src/send';

const decodeWord = (w: string) => new TextDecoder().decode(Uint8Array.from(atob(w.slice(10, -2)), (c) => c.charCodeAt(0)));

describe('encodeHeader', () => {
  it('leaves ASCII alone and encodes the rest', () => {
    expect(encodeHeader('Hello there')).toBe('Hello there');
    expect(encodeHeader('Grüße')).toBe('=?UTF-8?B?R3LDvMOfZQ==?=');
  });

  it('splits long text into words under 75 characters without breaking characters', () => {
    const s = 'مرحبا بكم في النشرة الإخبارية الشهرية 🎉 — 日本語のテキストも含む';
    const words = encodeHeader(s).split(' ');
    expect(words.length).toBeGreaterThan(1);
    words.forEach((w) => expect(w.length).toBeLessThanOrEqual(75));
    expect(words.map(decodeWord).join('')).toBe(s);
  });

  it('turns line breaks into spaces', () => {
    expect(encodeHeader('Hi\r\nBcc: x@evil.com')).toBe('Hi Bcc: x@evil.com');
  });
});

describe('addresses', () => {
  it('formats names, quoting and encoding as needed', () => {
    expect(formatAddress({ email: 'a@b.com' })).toBe('a@b.com');
    expect(formatAddress({ name: 'Ann Lee', email: 'a@b.com' })).toBe('Ann Lee <a@b.com>');
    expect(formatAddress({ name: 'Lee, Ann "AL"', email: 'a@b.com' })).toBe('"Lee, Ann \\"AL\\"" <a@b.com>');
    expect(formatAddress({ name: 'Zoë', email: 'z@b.com' })).toBe('=?UTF-8?B?Wm/Dqw==?= <z@b.com>');
    expect(formatAddress('"Ann" <a@b.com>')).toBe('Ann <a@b.com>');
  });

  it('refuses invalid addresses and injected headers', () => {
    expect(() => formatAddress({ email: 'not-an-email' })).toThrow();
    expect(() => formatAddress({ email: 'a@b.com\r\nBcc: x@evil.com' })).toThrow();
    expect(formatAddress({ name: 'A\r\nBcc: x@evil.com', email: 'a@b.com' })).toBe('"A Bcc: x@evil.com" <a@b.com>');
  });

  it('parses one address or a list', () => {
    expect(parseAddress('Ann Lee <a@b.com>')).toEqual({ name: 'Ann Lee', email: 'a@b.com' });
    expect(parseAddress('"Lee, Ann" <a@b.com>')).toEqual({ name: 'Lee, Ann', email: 'a@b.com' });
    expect(parseAddress(' a@b.com ')).toEqual({ email: 'a@b.com' });
    expect(parseAddress('Ann')).toBeNull();
    expect(parseAddressList('a@b.com, "Lee, Ann" <c@d.com>; bad, e@f.io')).toEqual([
      { email: 'a@b.com' },
      { name: 'Lee, Ann', email: 'c@d.com' },
      { email: 'e@f.io' },
    ]);
  });

  it('checks addresses the way providers do', () => {
    for (const ok of ['a@b.co', 'first.last+tag@sub.example.org', 'josé@correo.es', 'user@xn--80ak6aa92e.com', 'o\'neil@x.ie'])
      expect(isValidEmail(ok), ok).toBe(true);
    for (const bad of ['', 'a', 'a@b', 'a@b.c', '.a@b.com', 'a..b@c.com', 'a@-b.com', 'a b@c.com', 'a@b.com ', 'a@b..com', `${'x'.repeat(65)}@b.com`, 42])
      expect(isValidEmail(bad), String(bad)).toBe(false);
  });
});

describe('isBlockedAttachment', () => {
  it('blocks executables however they are written', () => {
    expect(isBlockedAttachment('setup.EXE')).toBe(true);
    expect(isBlockedAttachment('invoice.pdf.js')).toBe(true);
    expect(isBlockedAttachment('invoice.exe. ')).toBe(true);
    expect(isBlockedAttachment('file', '.iso')).toBe(true);
    expect(isBlockedAttachment('invoice.pdf')).toBe(false);
    expect(isBlockedAttachment('ISO')).toBe(false);
  });
});

describe('quotedPrintable', () => {
  it('keeps every line under 77 characters and round-trips UTF-8', () => {
    const src = `${'x'.repeat(200)}= ünïcode 🎉 \nnext line \t`;
    const qp = quotedPrintable(src);
    qp.split('\r\n').forEach((l) => expect(l.length).toBeLessThanOrEqual(76));
    const bytes = qp.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    expect(new TextDecoder().decode(Uint8Array.from(bytes, (c) => c.charCodeAt(0)))).toBe(src.replace(/\n/g, '\r\n'));
  });
});

describe('buildMime', () => {
  const base = { from: { name: 'Acme', email: 'news@acme.com' }, to: 'ann@b.com', subject: 'Hello Zoë' };

  it('writes headers, a text and HTML alternative, CRLF line endings', () => {
    const raw = buildMime({ ...base, html: '<p>Hi</p>', text: 'Hi', date: new Date(Date.UTC(2026, 11, 16, 10, 0, 0)), headers: { 'List-Unsubscribe': '<https://acme.com/u>' } });
    expect(raw).toContain('From: Acme <news@acme.com>\r\n');
    expect(raw).toContain('To: ann@b.com\r\n');
    expect(raw).toContain('Subject: =?UTF-8?B?SGVsbG8gWm/Dqw==?=\r\n');
    expect(raw).toContain('Date: Wed, 16 Dec 2026 10:00:00 +0000\r\n');
    expect(raw).toMatch(/Message-ID: <[0-9a-f]{32}@acme\.com>\r\n/);
    expect(raw).toContain('List-Unsubscribe: <https://acme.com/u>\r\n');
    expect(raw).toMatch(/Content-Type: multipart\/alternative; boundary="=_mb_[0-9a-f]+"/);
    expect(raw.indexOf('text/plain')).toBeLessThan(raw.indexOf('text/html'));
    expect(raw.replace(/\r\n/g, '')).not.toContain('\n');
  });

  it('nests inline images and attachments', () => {
    const raw = buildMime({
      ...base,
      html: '<img src="cid:logo">',
      attachments: [
        { filename: 'logo.png', content: new Uint8Array([1, 2, 3]), contentType: 'image/png', cid: 'logo' },
        { filename: 'Rechnung März.pdf', content: 'JVBERi0x', contentType: 'application/pdf' },
      ],
    });
    const order = ['multipart/mixed', 'multipart/related', 'text/html', 'Content-ID: <logo>', 'application/pdf'].map((s) => raw.indexOf(s));
    expect(order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1]))).toBe(true);
    expect(raw).toContain("filename*=UTF-8''Rechnung%20M%C3%A4rz.pdf");
    expect(raw).toContain('AQID');
  });

  it('keeps user data from adding headers', () => {
    const raw = buildMime({ ...base, subject: 'Hi\r\nBcc: x@evil.com', text: 'x', headers: { 'X-Note': 'a\nBcc: y@evil.com' } });
    expect(raw).not.toMatch(/^Bcc:/m);
    expect(() => buildMime({ ...base, text: 'x', headers: { 'Bad Name': 'x' } })).toThrow();
    expect(() => buildMime({ ...base, text: 'x', headers: { subject: 'x' } })).toThrow();
    expect(() => buildMime({ ...base, to: [], text: 'x' })).toThrow();
  });

  it('writes Bcc when given and can leave Message-ID to the service', () => {
    const raw = buildMime({ ...base, bcc: ['c@d.com'], text: 'x', messageId: false });
    expect(raw).toContain('Bcc: c@d.com\r\n');
    expect(raw).not.toContain('Message-ID');
  });
});

it('toBase64 and mimeDate', () => {
  expect(toBase64('ü?>')).toBe('w7w/Pg==');
  expect(toBase64('ü?>', { url: true })).toBe('w7w_Pg');
  expect(mimeDate(new Date(Date.UTC(2026, 0, 5, 3, 4, 5)))).toBe('Mon, 05 Jan 2026 03:04:05 +0000');
});

it('isBlockedAttachment stays fast on long runs of spaces', () => {
  const t = Date.now();
  expect(isBlockedAttachment(`a${'\t'.repeat(100000)}x`)).toBe(false);
  expect(isBlockedAttachment(`a.exe${' .'.repeat(50000)}`)).toBe(true);
  expect(Date.now() - t).toBeLessThan(500);
});
