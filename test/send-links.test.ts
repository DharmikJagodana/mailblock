import { describe, it, expect } from 'vitest';
import { findLinks, rewriteLinks, rewriteTextLinks, findUnsafeLinks, addUtm, isWebLink } from '../src/send';

const track = (html: string) => rewriteLinks(html, (l) => `https://t.example/c/${l.index}`);

describe('findLinks', () => {
  it('finds anchors with their text and decodes entities', () => {
    const links = findLinks('<p><a class="x" href="https://a.com/?a=1&amp;b=2">Read <b>more</b></a></p>');
    expect(links).toEqual([
      { url: 'https://a.com/?a=1&b=2', kind: 'anchor', text: 'Read more', index: 0, attributes: { class: 'x', href: 'https://a.com/?a=1&b=2' }, noTrack: false },
    ]);
  });

  it('finds VML buttons and links inside Outlook-only comments', () => {
    const html =
      '<!--[if mso]><v:roundrect href="https://btn.com" arcsize="10%"><center>Buy</center></v:roundrect><a href="https://mso.com">x</a><![endif]-->' +
      '<!--[if !mso]><!--><a href="https://btn.com">Buy</a><!--<![endif]-->';
    expect(findLinks(html).map((l) => [l.kind, l.url, l.text])).toEqual([
      ['vml-button', 'https://btn.com', 'Buy'],
      ['outlook', 'https://mso.com', 'x'],
      ['anchor', 'https://btn.com', 'Buy'],
    ]);
  });

  it('finds image-map areas by alt text', () => {
    expect(findLinks('<map><area shape="rect" href="https://m.com" alt="Map"></map>')[0]).toMatchObject({ kind: 'area', text: 'Map' });
  });

  it('finds bare URLs in text without sentence punctuation', () => {
    const links = findLinks('<p>See https://a.com/x. Or (https://b.com/y_(z)) now, https://c.com/?q=1&amp;r=2!</p>');
    expect(links.map((l) => l.url)).toEqual(['https://a.com/x', 'https://b.com/y_(z)', 'https://c.com/?q=1&r=2']);
  });

  it('skips non-web links, unfilled tags, style, title and anchor text', () => {
    const html =
      '<head><title>https://title.com</title><style>.a{background:url(https://css.com/a.png)}</style></head>' +
      '<a href="mailto:a@b.com">m</a><a href="tel:+1">t</a><a href="#top">top</a><a href="{{url}}">u</a>' +
      '<a href="https://real.com">https://real.com</a>';
    expect(findLinks(html).map((l) => l.url)).toEqual(['https://real.com']);
    expect(findLinks(html, { allLinks: true }).map((l) => l.url)).toEqual(['mailto:a@b.com', 'tel:+1', '#top', '{{url}}', 'https://real.com']);
  });

  it('ignores the doctype and XML declarations', () => {
    const html = '<?xml version="1.0"?><!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><html xmlns="http://www.w3.org/1999/xhtml"><a href="https://a.com">a</a></html>';
    expect(findLinks(html).map((l) => l.url)).toEqual(['https://a.com']);
  });

  it('can leave text URLs out', () => {
    expect(findLinks('<p>https://a.com</p>', { textUrls: false })).toEqual([]);
  });
});

describe('rewriteLinks', () => {
  it('rewrites hrefs and keeps every other byte', () => {
    const html = `<a  data-x='1' href='https://a.com' target="_blank">A</a><img src="https://img.com/a.png">`;
    expect(track(html)).toBe(`<a  data-x='1' href="https://t.example/c/0" target="_blank">A</a><img src="https://img.com/a.png">`);
  });

  it('rewrites VML and Outlook-only links and keeps the comments intact', () => {
    const html = '<!--[if mso]><v:roundrect href="https://b.com" style="width:100px"><w:anchorlock/></v:roundrect><![endif]-->';
    expect(track(html)).toBe('<!--[if mso]><v:roundrect href="https://t.example/c/0" style="width:100px"><w:anchorlock/></v:roundrect><![endif]-->');
  });

  it('turns tracked text URLs into links that still show the original URL', () => {
    expect(track('<p>Go to https://a.com/?x=1&amp;y=2.</p>')).toBe('<p>Go to <a href="https://t.example/c/0">https://a.com/?x=1&amp;y=2</a>.</p>');
  });

  it('escapes the new URL', () => {
    expect(rewriteLinks('<a href="https://a.com">a</a>', () => 'https://t.com/?a=1&b="2"')).toBe('<a href="https://t.com/?a=1&amp;b=&quot;2&quot;">a</a>');
  });

  it('leaves a link alone when the callback returns nothing', () => {
    const html = '<a href="https://a.com/unsubscribe">u</a> https://b.com';
    expect(rewriteLinks(html, (l) => (l.url.includes('unsubscribe') ? null : 'https://t.com'))).toBe(
      '<a href="https://a.com/unsubscribe">u</a> <a href="https://t.com">https://b.com</a>',
    );
  });

  it('skips links marked data-notrack, and lets the callback choose by attribute', () => {
    const html = '<a href="https://a.com" data-notrack>a</a><a class="social" href="https://b.com">b</a><a href="https://c.com">c</a>';
    expect(rewriteLinks(html, (l) => (l.attributes.class === 'social' ? undefined : `https://t/${l.index}`))).toBe(
      '<a href="https://a.com" data-notrack>a</a><a class="social" href="https://b.com">b</a><a href="https://t/1">c</a>',
    );
    expect(findLinks(html).map((l) => l.noTrack)).toEqual([true, false, false]);
  });

  it('numbers links in document order', () => {
    const html = '<a href="https://1.com">1</a><p>https://2.com</p><!--[if mso]><v:roundrect href="https://3.com"></v:roundrect><![endif]-->';
    expect(findLinks(html).map((l) => [l.index, l.url])).toEqual([
      [0, 'https://1.com'],
      [1, 'https://2.com'],
      [2, 'https://3.com'],
    ]);
  });

  it('handles > inside quoted attributes and unquoted hrefs', () => {
    expect(track('<a title="a > b" href=https://a.com>x</a>')).toBe('<a title="a > b" href="https://t.example/c/0">x</a>');
  });

  it('rewrites mailblock buttons for every client', async () => {
    const { renderEmail } = await import('../src/render/node');
    const { createDesign, createBlock } = await import('../src/schema');
    const { createRow } = await import('../src/schema');
    const d = createDesign([createRow([1], [[createBlock('button', { text: 'Buy', href: 'https://shop.com' })]])]);
    const { html } = await renderEmail(d);
    const kinds = findLinks(html).filter((l) => l.url === 'https://shop.com').map((l) => l.kind);
    expect(kinds).toEqual(expect.arrayContaining(['anchor', 'vml-button']));
    expect(track(html)).not.toContain('https://shop.com');
  });
});

describe('rewriteTextLinks', () => {
  it('rewrites URLs in a plain-text part', () => {
    expect(rewriteTextLinks('Visit https://a.com/x, then (https://b.com).', (l) => `T${l.index}`)).toBe('Visit T0, then (T1).');
  });
});

describe('findUnsafeLinks', () => {
  it('flags script, file and data links, including Outlook-only markup', () => {
    const html =
      '<a href=" java\tscript:alert(1)">x</a><img src="data:image/png;base64,AA"><img src="data:image/svg+xml,<svg>">' +
      '<a href="data:text/html,hi">d</a><!--[if mso]><v:roundrect href="vbscript:x"></v:roundrect><![endif]--><form action="file:///etc">';
    expect(findUnsafeLinks(html).map((l) => [l.tag, l.attribute, l.reason])).toEqual([
      ['a', 'href', 'script'],
      ['img', 'src', 'data'],
      ['a', 'href', 'data'],
      ['v:roundrect', 'href', 'script'],
      ['form', 'action', 'file'],
    ]);
  });

  it('passes normal links', () => {
    expect(findUnsafeLinks('<a href="https://a.com">a</a><img src="data:image/png;base64,AA">')).toEqual([]);
  });
});

describe('addUtm', () => {
  it('adds parameters before the fragment and keeps the URL as written', () => {
    expect(addUtm('https://a.com/p?x=1#top', { utm_source: 'news letter', utm_medium: 'email' })).toBe(
      'https://a.com/p?x=1&utm_source=news%20letter&utm_medium=email#top',
    );
  });

  it('keeps the link’s own values unless told to override', () => {
    expect(addUtm('https://a.com/?utm_source=x', { utm_source: 'y', utm_campaign: 'c' })).toBe('https://a.com/?utm_source=x&utm_campaign=c');
    expect(addUtm('https://a.com/?utm_source=x', { utm_source: 'y' }, { override: true })).toBe('https://a.com/?utm_source=y');
  });

  it('leaves other links alone', () => {
    expect(addUtm('mailto:a@b.com', { utm_source: 'x' })).toBe('mailto:a@b.com');
    expect(addUtm('https://a.com/{{id}}', { utm_source: 'x' })).toBe('https://a.com/{{id}}');
    expect(addUtm('https://a.com', { utm_source: '' })).toBe('https://a.com');
  });

  it('works inside rewriteLinks', () => {
    expect(rewriteLinks('<a href="https://a.com">a</a>', (l) => addUtm(l.url, { utm_source: 'n' }))).toBe('<a href="https://a.com?utm_source=n">a</a>');
  });
});

it('isWebLink', () => {
  expect(isWebLink('//a.com')).toBe(true);
  expect(isWebLink('https://a.com/%7B%7Bx%7D%7D')).toBe(false);
});

it('stays fast on broken markup', () => {
  const t = Date.now();
  for (const html of ['<a "'.repeat(50000), '<a title="'.repeat(30000), '<a href="https://a.com">'.repeat(20000), '<'.repeat(100000)]) {
    findLinks(html);
    findUnsafeLinks(html);
  }
  expect(Date.now() - t).toBeLessThan(2000);
});
