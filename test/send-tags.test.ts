import { describe, it, expect } from 'vitest';
import { fillTags, fillSubject, findTags, type TagContext } from '../src/send';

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

it('htmlToText stays fast on broken markup', async () => {
  const { htmlToText } = await import('../src/render/text');
  const t = Date.now();
  for (const bad of ['<head'.repeat(40000), '<a href="x">'.repeat(30000), '<div style="display:none">'.repeat(30000), '<!--'.repeat(40000), '<'.repeat(200000), '<h1>'.repeat(40000)]) htmlToText(bad);
  expect(Date.now() - t).toBeLessThan(2000);
  expect(htmlToText('<a title="a > b" href="mailto:x@y.com">x@y.com</a> <header>Top</header>')).toBe('x@y.com Top\n');
});
