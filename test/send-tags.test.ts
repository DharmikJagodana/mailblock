import { describe, it, expect } from 'vitest';
import { fillTags, fillSubject, findTags, addOpenPixel, unsubscribeHeaders, prepareEmail, findLinks, buildMime, type TagContext } from '../src/send';

describe('fillTags', () => {
  it('fills values, nested paths and fallbacks, escaping for where each tag sits', () => {
    const html = '<p title="{{q}}">Hi {{ first_name }}, {{item.name}} costs {{ price }}. {{nick | there}} {{gone}}</p>';
    expect(fillTags(html, { first_name: 'Ann <b>', q: 'a "b"', item: { name: 'R&D' }, price: 12 })).toBe(
      '<p title="a &quot;b&quot;">Hi Ann &lt;b&gt;, R&amp;D costs 12. there </p>',
    );
  });

  it('treats $ in values literally', () => {
    expect(fillTags('<p>{{x}}</p>', { x: '$& $1 $$' })).toBe('<p>$&amp; $1 $$</p>');
  });

  it('keeps or customises missing tags', () => {
    expect(fillTags('<p>{{a}}</p>', {}, { missing: 'keep' })).toBe('<p>{{a}}</p>');
    expect(fillTags('<p>{{a}}</p>', {}, { missing: (c) => `[${c.name}]` })).toBe('<p>[a]</p>');
  });

  it('calls functions with where the tag sits', () => {
    const seen: Array<Partial<TagContext>> = [];
    const unsubscribe = (c: TagContext) => {
      seen.push({ where: c.where, attribute: c.attribute, element: c.element });
      if (c.where === 'url') return { url: 'https://acme.com/u/t0k', track: false };
      if (c.element === 'a') return 'Unsubscribe';
      return { html: '<a href="https://acme.com/u/t0k" data-notrack>Unsubscribe</a>' };
    };
    const html = '<a href="{{unsubscribe}}">{{unsubscribe}}</a> <p>{{unsubscribe}}</p>';
    expect(fillTags(html, { unsubscribe })).toBe(
      '<a href="https://acme.com/u/t0k" data-notrack>Unsubscribe</a> <p><a href="https://acme.com/u/t0k" data-notrack>Unsubscribe</a></p>',
    );
    expect(seen).toEqual([
      { where: 'url', attribute: 'href', element: 'a' },
      { where: 'text', attribute: undefined, element: 'a' },
      { where: 'text', attribute: undefined, element: 'p' },
    ]);
  });

  it('fills keys with dashes, percent-encoded tags and Outlook-only blocks', () => {
    const html =
      '<a href="%7B%7Bmanage-preference%7D%7D">p</a><!--[if mso]><v:roundrect href="{{cta}}"></v:roundrect><![endif]-->';
    expect(fillTags(html, { 'manage-preference': 'https://acme.com/p', cta: 'https://acme.com/buy' })).toBe(
      '<a href="https://acme.com/p">p</a><!--[if mso]><v:roundrect href="https://acme.com/buy"></v:roundrect><![endif]-->',
    );
  });

  it('percent-encodes values in a query string, not whole addresses or paths', () => {
    const html = '<a href="https://acme.com/{{slug}}?email={{email}}&n={{name}}">x</a>';
    expect(fillTags(html, { slug: 'a/b', email: 'ann+1@b.com', name: 'Ann & Bo' })).toBe(
      '<a href="https://acme.com/a/b?email=ann%2B1%40b.com&amp;n=Ann%20%26%20Bo">x</a>',
    );
  });

  it('never lets merge data turn a link into script', () => {
    expect(fillTags('<a href="{{site}}">x</a>', { site: ' javascript:alert(1)' })).toBe('<a href="#">x</a>');
    expect(fillTags('<img src="{{logo}}">', { logo: 'data:image/png;base64,AA' })).toBe('<img src="data:image/png;base64,AA">');
  });

  it('leaves untouched markup byte for byte', () => {
    const html = "<td  class='x' width=600><!-- note {{x}} --><style>.a{color:{{c}}}</style>";
    expect(fillTags(html, { x: 'X', c: 'red' })).toBe("<td  class='x' width=600><!-- note {{x}} --><style>.a{color:red}</style>");
  });

  it('stays fast on broken input', () => {
    const t = Date.now();
    fillTags(`{{${' '.repeat(100000)}`, {});
    fillTags(`<a href="${'%7B%7B'.repeat(20000)}">`, {});
    fillTags('<a '.repeat(30000) + ' '.repeat(50000) + 'x', {});
    fillTags('<style>x</style>'.repeat(30000), {});
    expect(Date.now() - t).toBeLessThan(1500);
  });
});

it('fillSubject and findTags', () => {
  expect(fillSubject('Hi {{name}}, <your> update\n', { name: 'Zoë & co' })).toBe('Hi Zoë & co, <your> update ');
  expect(findTags('<a href="%7B%7Bunsubscribe%7D%7D">{{ name | there }}</a>{{name}}{{item.x}}')).toEqual(['unsubscribe', 'name', 'item.x']);
});

describe('addOpenPixel', () => {
  it('goes before </body>, or after <body> for long emails', () => {
    const out = addOpenPixel('<html><body class="b"><p>x</p></body></html>', 'https://t.com/o?a=1&b=2');
    expect(out).toMatch(/<p>x<\/p><img src="https:\/\/t\.com\/o\?a=1&amp;b=2" width="1" height="1" alt="" [^>]*\/><\/body>/);
    const long = `<body><p>${'x'.repeat(95 * 1024)}</p></body>`;
    expect(addOpenPixel(long, 'https://t.com/o').startsWith('<body><img')).toBe(true);
    expect(addOpenPixel(long, 'https://t.com/o', { position: 'bottom' }).endsWith('/></body>')).toBe(true);
    expect(addOpenPixel('<p>x</p>', 'https://t.com/o')).toMatch(/^<p>x<\/p><img/);
  });
});

describe('unsubscribeHeaders', () => {
  it('builds one-click headers', () => {
    expect(unsubscribeHeaders({ url: 'https://acme.com/u?t=1', mailto: { email: 'u@acme.com', subject: 'stop it' } })).toEqual({
      'List-Unsubscribe': '<https://acme.com/u?t=1>, <mailto:u@acme.com?subject=stop%20it>',
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
    expect(unsubscribeHeaders({ mailto: 'u@acme.com' })).toEqual({ 'List-Unsubscribe': '<mailto:u@acme.com>' });
    expect(unsubscribeHeaders({ url: 'https://a.com/u', oneClick: false })).toEqual({ 'List-Unsubscribe': '<https://a.com/u>' });
  });

  it('refuses links that would break the header', () => {
    expect(() => unsubscribeHeaders({})).toThrow();
    expect(() => unsubscribeHeaders({ url: 'http://a.com/u' })).toThrow();
    expect(() => unsubscribeHeaders({ url: 'https://a.com/u>\r\nBcc: x@y.com' })).toThrow();
  });
});

describe('prepareEmail', () => {
  const html =
    '<html><body><p>Hi {{name}}</p><a href="https://shop.com/sale">Shop</a>' +
    '<!--[if mso]><v:roundrect href="https://shop.com/sale"></v:roundrect><![endif]-->' +
    '<a href="{{unsubscribe}}">Unsubscribe</a></body></html>';
  const run = () =>
    prepareEmail(html, {
      subject: 'Hello {{name}}',
      data: { name: 'Ann', unsubscribe: () => ({ url: 'https://acme.com/u/1', track: false }) },
      utm: { utm_source: 'news' },
      click: (l) => `https://t.com/c/${l.index}?u=${encodeURIComponent(l.url)}`,
      openPixel: 'https://t.com/o/1',
      unsubscribe: { url: 'https://acme.com/u/1' },
    });

  it('runs every step in order', () => {
    const e = run();
    expect(e.subject).toBe('Hello Ann');
    expect(e.html).toContain('<p>Hi Ann</p>');
    expect(e.tracked.map((t) => [t.kind, t.url])).toEqual([
      ['anchor', 'https://shop.com/sale?utm_source=news'],
      ['vml-button', 'https://shop.com/sale?utm_source=news'],
    ]);
    expect(e.html).not.toContain('href="https://shop.com');
    expect(e.html).toContain('<a href="https://acme.com/u/1" data-notrack>Unsubscribe</a>');
    expect(e.html).toMatch(/<img src="https:\/\/t\.com\/o\/1"[^>]*\/><\/body>/);
    expect(e.text).toContain('Shop (https://t.com/c/0?u=');
    expect(e.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(findLinks(e.html).filter((l) => !l.noTrack).every((l) => l.url.startsWith('https://t.com/'))).toBe(true);
  });

  it('can track only some kinds of link and use your own text part', () => {
    const e = prepareEmail('<a href="https://a.com">a</a><p>https://b.com</p>', {
      click: (l) => `https://t.com/${l.kind}`,
      clickKinds: ['anchor'],
      text: 'See https://a.com.',
    });
    expect(e.html).toBe('<a href="https://t.com/anchor">a</a><p>https://b.com</p>');
    expect(e.text).toBe('See https://t.com/text.');
  });

  it('works end to end with buildMime', () => {
    const e = run();
    const raw = buildMime({ from: 'news@acme.com', to: 'ann@b.com', subject: e.subject!, html: e.html, text: e.text, headers: e.headers });
    expect(raw).toContain('List-Unsubscribe: <https://acme.com/u/1>');
  });
});

it('htmlToText stays fast on broken markup', async () => {
  const { htmlToText } = await import('../src/render/text');
  const t = Date.now();
  for (const bad of ['<head'.repeat(40000), '<a href="x">'.repeat(30000), '<div style="display:none">'.repeat(30000), '<!--'.repeat(40000), '<'.repeat(200000), '<h1>'.repeat(40000)]) htmlToText(bad);
  expect(Date.now() - t).toBeLessThan(2000);
  expect(htmlToText('<a title="a > b" href="mailto:x@y.com">x@y.com</a> <header>Top</header>')).toBe('x@y.com Top\n');
});
