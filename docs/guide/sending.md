# HTML utilities

mailblock renders the email. `@mailblock/core/send` has stateless helpers for that HTML, for your app to use before it hands the email to its own sending service: filling merge tags, finding, rewriting and checking links, and fixing the document around the content. They work on any email HTML, not only mailblock's, store nothing, and run in Node 18+ and browsers. Sending, open tracking and unsubscribe handling stay with your sending service.

## The document

mailblock's own renders already set all of these. HTML from other editors often doesn't: an Unlayer export has an empty `<title>`, no language and no preview text.

```ts
import { setPreheader, setTitle, setLanguage, addEmailMeta } from '@mailblock/core/send';

html = setPreheader(html, 'Your order has shipped'); // the grey text after the subject in the inbox
html = setTitle(html, subject);
html = setLanguage(html, 'ar');                       // lang="ar" dir="rtl" on <html>, dir on <body>
html = addEmailMeta(html);
```

- `setPreheader` puts the text in a hidden block at the top of the body, with invisible filler so the preview stops there and doesn't pull in the start of the email. It replaces a preheader that's already there, so it's safe to call on a mailblock render. An empty text removes it. The plain-text part leaves it out.
- `setTitle` fills, replaces or adds the `<title>`. Screen readers read it first, and "view in browser" pages show it.
- `setLanguage` sets `lang` (screen readers use it to choose a voice) and `dir`. The direction comes from the language unless you pass one, so Arabic, Hebrew, Persian and Urdu read right to left. `textDirection(lang)` gives it on its own.
- `addEmailMeta` adds what's missing: a doctype, the UTF-8 charset (without it some apps garble accented letters), the mobile viewport, Apple Mail's no-reformatting tag, and format-detection, so iOS doesn't turn dates, numbers and addresses into blue links. Tags already there are left alone.

## Merge tags

```ts
import { fillTags, fillSubject, findTags } from '@mailblock/core/send';

fillTags(html, { first_name: 'Ann', item: { name: 'Renewal' } });
```

`{{first_name}}`, `{{item.name}}` and `{{nick | there}}` (with a fallback) are filled and escaped for where they sit: text is HTML-escaped, attribute values are attribute-escaped, and a value in a link's query string (`?email={{email}}`) is percent-encoded. Tags in Outlook-only blocks are filled too, and so are percent-encoded tags in links (`%7B%7Bunsubscribe%7D%7D`), which some editors save. A tag with no value is removed; pass `missing: 'keep'` to leave it or a function to decide. A value that would make a link run script (`javascript:`) becomes `#`. `fillSubject` does the same for a subject line without HTML escaping, and `findTags` lists the tags an email uses.

### Functions as values

Any value can be a function. It is called for each tag with where the tag sits, so your code handles the special cases:

```ts
fillTags(html, {
  unsubscribe: (ctx) => {
    const url = `https://acme.com/unsubscribe/${token}`;
    if (ctx.where === 'url') return { url, track: false };   // href="{{unsubscribe}}"
    if (ctx.element === 'a') return 'Unsubscribe';           // <a …>{{unsubscribe}}</a>
    return { html: `<a href="${url}" data-notrack>Unsubscribe</a>` }; // {{unsubscribe}} in a paragraph
  },
  'manage-preference': () => ({ url: prefsUrl, track: false }),
  today: () => new Date().toLocaleDateString('de-DE'),
});
```

The context has `name`, `path`, `where` (`text`, `url`, `attribute` or `subject`), `attribute`, `element` and `fallback`. A function returns:

| Return | Result |
|---|---|
| a string or number | escaped for where the tag sits |
| `{ html }` | HTML put in as is, in text only (markup you built and trust) |
| `{ url, track: false }` | a link address that click tracking leaves alone; the element gets `data-notrack` |
| `null` or `undefined` | the tag counts as missing |

## Links

### Find every link

```ts
import { findLinks } from '@mailblock/core/send';

findLinks(html);
// [{ url: 'https://shop.com/sale', kind: 'anchor', text: 'Shop the sale', index: 0 },
//  { url: 'https://shop.com/sale', kind: 'vml-button', text: 'Shop the sale', index: 1 }, …]
```

`kind` says where the link was found:

| kind | Where |
|---|---|
| `anchor` | `<a href>` |
| `area` | `<area href>` in an image map (`text` is its alt text) |
| `vml-button` | `<v:roundrect href>`, the button classic Outlook shows instead of the HTML one |
| `vml` | another Outlook VML shape with a link |
| `outlook` | `<a>` or `<area>` inside an Outlook-only block (`<!--[if mso]>…<![endif]-->`) |
| `text` | a URL written in the text, which mail apps turn into a link on their own |

Each link also has its element's `attributes`. Only web links (`http`, `https`, `//`) are listed. Pass `{ allLinks: true }` to also get `mailto:`, `tel:`, `#` links and links that still hold an unfilled `{{tag}}`, and `{ textUrls: false }` to leave out URLs in the text.

### Track clicks

`rewriteLinks` calls your function for each link and uses the URL it returns. Return nothing to keep a link as it is.

```ts
import { rewriteLinks, rewriteTextLinks } from '@mailblock/core/send';

const tracked = rewriteLinks(html, (link) => {
  if (link.url.startsWith('https://acme.com/unsubscribe')) return; // keep
  return `https://t.acme.com/c/${sign({ u: link.url, r: recipientId, n: link.index })}`;
});
const trackedText = rewriteTextLinks(text, (link) => `https://t.acme.com/c/${sign({ u: link.url, r: recipientId })}`);
```

To choose which links are tracked, return nothing from your function for the ones to leave, for example by `link.kind`, `link.url` or `link.attributes.class`. A link marked `data-notrack` in the template is never passed to `rewriteLinks` (`findLinks` lists it with `noTrack: true`).

This catches the links hand-written trackers miss, so clicks from classic Outlook are counted too: the VML button and the HTML button are both rewritten. Everything else in the HTML is kept byte for byte, Outlook's conditional comments included. A URL in the text becomes a link that still shows the original URL, so readers see where it goes.

Sign what you put in a tracking link (an HMAC or a JWT), and redirect only to URLs you signed. Otherwise your click endpoint is an open redirect that spammers can use with your domain.

### Campaign tags

```ts
import { addUtm, rewriteLinks } from '@mailblock/core/send';

rewriteLinks(html, (link) => addUtm(link.url, { utm_source: 'newsletter', utm_medium: 'email', utm_campaign: 'dec' }));
```

`addUtm` adds parameters before any `#fragment` and keeps the rest of the URL exactly as written. Parameters the link already has win, unless you pass `{ override: true }`. Links that aren't web links, or that still hold a `{{tag}}`, come back unchanged.

### Check for dangerous links

```ts
import { findUnsafeLinks } from '@mailblock/core/send';

findUnsafeLinks(html); // [{ url: 'javascript:…', tag: 'a', attribute: 'href', reason: 'script' }]
```

Flags `javascript:`, `vbscript:` and `file:` links, and `data:` URLs other than non-SVG images in an image attribute, Outlook-only markup included. Mail providers' filters treat these as malicious. Checking whether a web link is safe (Google Web Risk and similar) needs a network call and stays in your app.
