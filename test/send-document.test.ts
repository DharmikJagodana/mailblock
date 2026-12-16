import { describe, it, expect } from 'vitest';
import { setPreheader, setTitle, setLanguage, textDirection, addEmailMeta, prepareEmail } from '../src/send';
import { htmlToText } from '../src/render/text';

const doc = '<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title></title></head><body class="b">\n<p>Hi</p></body></html>';

describe('setPreheader', () => {
  it('adds hidden preview text at the top of the body', () => {
    const out = setPreheader(doc, 'Your order <shipped> & more');
    expect(out).toContain('<body class="b"><div data-preheader style="display:none;');
    expect(out).toContain('>Your order &lt;shipped&gt; &amp; more&#847;&zwnj;&nbsp;');
    expect(htmlToText(out)).not.toContain('shipped');
  });

  it('replaces an existing preheader instead of adding a second', () => {
    const once = setPreheader(doc, 'First');
    const twice = setPreheader(once, 'Second', { filler: false });
    expect(twice).not.toContain('First');
    expect(twice.match(/data-preheader/g)).toHaveLength(1);
    const mjml = '<body><div style="display:none;font-size:1px;">Old preview</div><p>x</p></body>';
    expect(setPreheader(mjml, 'New', { filler: false })).toBe('<body><div data-preheader style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">New</div><p>x</p></body>');
    expect(setPreheader(mjml, '')).toBe('<body><p>x</p></body>');
  });

  it('works on a fragment with no body', () => {
    expect(setPreheader('<p>x</p>', 'Hi', { filler: false })).toMatch(/^<div data-preheader[^>]*>Hi<\/div><p>x<\/p>$/);
  });
});

describe('setTitle', () => {
  it('fills, replaces or adds the title', () => {
    expect(setTitle(doc, 'Hello & welcome')).toContain('<title>Hello &amp; welcome</title>');
    expect(setTitle('<html><head><meta charset="utf-8"></head></html>', 'T')).toBe('<html><head><title>T</title><meta charset="utf-8"></head></html>');
    expect(setTitle('<html><body></body></html>', 'T')).toBe('<html><head><title>T</title></head><body></body></html>');
    expect(setTitle('<p>x</p>', 'T')).toBe('<p>x</p>');
  });
});

describe('setLanguage', () => {
  it('sets lang and dir on html and body, replacing old values', () => {
    const out = setLanguage('<html lang="en" dir="ltr"><body style="x">', 'ar');
    expect(out).toBe('<html lang="ar" dir="rtl"><body style="x" dir="rtl">');
    expect(setLanguage(doc, 'de_AT')).toContain('<html xmlns="http://www.w3.org/1999/xhtml" lang="de-AT" xml:lang="de-AT" dir="ltr">');
    expect(textDirection('he-IL')).toBe('rtl');
    expect(() => setLanguage(doc, 'en" onload="x')).toThrow();
  });
});

describe('addEmailMeta', () => {
  it('adds only what is missing', () => {
    const out = addEmailMeta('<html><head><meta name="viewport" content="width=600"></head><body></body></html>');
    expect(out.startsWith('<!DOCTYPE html><html><head><meta http-equiv="Content-Type"')).toBe(true);
    expect(out.match(/name="viewport"/g)).toHaveLength(1);
    expect(out).toContain('x-apple-disable-message-reformatting');
    expect(out).toContain('format-detection');
    expect(addEmailMeta(out)).toBe(out);
  });
});

describe('prepareEmail document options', () => {
  it('sets title from the subject, preheader, language and meta', () => {
    const e = prepareEmail(doc, {
      subject: 'Hello {{name}}',
      preheader: 'Your {{month}} summary',
      data: { name: 'Ann', month: 'December' },
      lang: 'he',
      addMeta: true,
    });
    expect(e.html).toContain('<title>Hello Ann</title>');
    expect(e.html).toContain('>Your December summary&#847;');
    expect(e.html).toContain('lang="he"');
    expect(e.html).toContain('<body class="b" dir="rtl">');
    expect(e.html).toContain('format-detection');
  });

  it('keeps a title that is already there unless told otherwise', () => {
    const titled = doc.replace('<title></title>', '<title>Mine</title>');
    expect(prepareEmail(titled, { subject: 'S' }).html).toContain('<title>Mine</title>');
    expect(prepareEmail(titled, { subject: 'S', title: 'New' }).html).toContain('<title>New</title>');
    expect(prepareEmail(doc, { subject: 'S', title: false }).html).toContain('<title></title>');
  });

  it('fixes an Unlayer export', () => {
    // The shape of an Unlayer export: an empty title, no lang, no preheader.
    const html =
      '<!DOCTYPE HTML PUBLIC "-//W3C//DTD XHTML 1.0 Transitional //EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">\n' +
      '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml"><head><!--[if gte mso 9]><xml></xml><![endif]-->' +
      '<meta http-equiv="Content-Type" content="text/html; charset=UTF-8"><title></title></head>' +
      '<body class="clean-body u_body" style="margin: 0;">\n  <!--[if IE]><div class="ie-container"><![endif]--><table id="u_body"></table></body></html>';
    const e = prepareEmail(html, { subject: 'Welcome', preheader: 'Start here', lang: 'en', addMeta: true });
    expect(e.html).toContain('<title>Welcome</title>');
    expect(e.html).toMatch(/<html[^>]*lang="en"/);
    expect(e.html).toContain('data-preheader');
  });
});

it('document helpers stay fast on broken markup', () => {
  const t = Date.now();
  for (const bad of ['<body'.repeat(40000), '<meta '.repeat(40000), '<title>'.repeat(40000), '<html <head <body'.repeat(20000)]) {
    setPreheader(bad, 'x');
    setTitle(bad, 'x');
    setLanguage(bad, 'en');
    addEmailMeta(bad);
  }
  expect(Date.now() - t).toBeLessThan(2000);
});
