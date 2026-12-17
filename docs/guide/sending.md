# Sending

mailblock renders the email. `@mailblock/core/send` has the pieces you need after that, when you send it yourself: tracking links, tagging them, checking them, and building the raw message for the Gmail API, Microsoft Graph, Amazon SES or any API that takes one. They work on any email HTML, not only mailblock's, are pure functions, and run in Node 18+ and browsers.

## Everything in one call

```ts
import { prepareEmail, buildMime } from '@mailblock/core/send';

const email = prepareEmail(rendered.html, {
  subject: 'Your {{month}} update',
  data: {
    ...recipient,
    unsubscribe: () => ({ url: unsubUrl, track: false }),
    'manage-preference': () => ({ url: prefsUrl, track: false }),
  },
  utm: { utm_source: 'newsletter', utm_medium: 'email' },
  click: (link) => `https://t.acme.com/c/${sign({ u: link.url, r: recipient.id })}`,
  openPixel: `https://t.acme.com/o/${sign({ r: recipient.id })}.gif`,
  unsubscribe: { url: unsubUrl, mailto: 'unsubscribe@acme.com' },
});
// email.html, email.text, email.subject, email.headers, email.tracked

const raw = buildMime({ from, to: recipient.email, subject: email.subject!, html: email.html, text: email.text, headers: email.headers });
```

Add `preheader: 'Your {{month}} summary'`, `lang: recipient.locale` and `addMeta: true` to set the inbox preview text, the language and the email's meta tags, which other editors often leave out (see [The document](#the-document)). The `<title>` is set from the subject when the HTML's title is empty.

To see the result for a design, open the playground (`npm run dev`) and press **Send preview**. It runs `prepareEmail` and `buildMime` on the current design for a sample recipient and shows each link before and after tracking, the headers, the plain-text part and the raw message, which you can download as an `.eml` file. The tracker and unsubscribe addresses there are examples, and nothing is sent.

`prepareEmail` runs the steps in the order that keeps them from undoing each other: merge tags, utm parameters, click tracking, the open pixel, the text part (made from the final HTML, so it carries the tracked links) and the List-Unsubscribe headers. Each step is also a function of its own, below.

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

## Open tracking

```ts
import { addOpenPixel } from '@mailblock/core/send';

addOpenPixel(html, 'https://t.acme.com/o/abc.gif');
```

Adds a 1x1 image with empty alt text, so screen readers and the inbox preview skip it. It goes before `</body>`, unless the email is near Gmail's 102 KB clipping limit: Gmail cuts the end of a longer email, so a pixel there would never load. Then it goes at the top. Pass `position: 'top'` or `'bottom'` to choose.

## Unsubscribe headers

```ts
import { unsubscribeHeaders } from '@mailblock/core/send';

unsubscribeHeaders({ url: 'https://acme.com/u/abc', mailto: 'unsubscribe@acme.com' });
// { 'List-Unsubscribe': '<https://acme.com/u/abc>, <mailto:unsubscribe@acme.com>',
//   'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
```

These put an Unsubscribe button in Gmail, Yahoo, Apple Mail and Outlook. Gmail and Yahoo require the one-click form (RFC 8058) from bulk senders. With it, your URL must accept a POST with the body `List-Unsubscribe=One-Click` and unsubscribe without asking anything. Pass `oneClick: false` to leave it out. The URL must be https, and anything that would break the header throws.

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

To choose which links are tracked, return nothing from your function for the ones to leave, for example by `link.kind`, `link.url` or `link.attributes.class`. A link marked `data-notrack` in the template is never passed to `rewriteLinks` (`findLinks` lists it with `noTrack: true`). In `prepareEmail`, `clickKinds: ['anchor', 'vml-button']` limits tracking to those kinds.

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

## Addresses and headers

```ts
import { formatAddress, parseAddress, parseAddressList, isValidEmail, encodeHeader } from '@mailblock/core/send';

formatAddress({ name: 'Lee, Ann', email: 'ann@acme.com' }); // "Lee, Ann" <ann@acme.com>
formatAddress({ name: 'Zoë', email: 'zoe@acme.com' });      // =?UTF-8?B?Wm/Dqw==?= <zoe@acme.com>
parseAddress('"Lee, Ann" <ann@acme.com>');                   // { name: 'Lee, Ann', email: 'ann@acme.com' }
parseAddressList('a@b.com, "Lee, Ann" <c@d.com>');           // two addresses
isValidEmail('josé@correo.es');                              // true
encodeHeader('Grüße');                                       // =?UTF-8?B?R3LDvMOfZQ==?=
```

`isValidEmail` accepts what mail providers accept, letters from any script included. It doesn't accept quoted local parts or IP-address domains. `formatAddress` throws on an invalid address. Line breaks in a name or subject become spaces, so data from a form or a CRM can't add a header.

## Attachments

`isBlockedAttachment(filename)` is true for the file types Gmail refuses (`.exe`, `.js`, `.iso`, `.msi` and the rest of its list), however the name is written (`invoice.pdf.exe`, `setup.EXE. `). Check before you attach: a blocked file fails at Gmail and hurts your sending reputation elsewhere.

## Raw messages

```ts
import { buildMime, toBase64 } from '@mailblock/core/send';

const raw = buildMime({
  from: { name: 'Acme', email: 'news@acme.com' },
  to: 'ann@b.com',
  subject: r.subject,
  html: r.html,
  text: r.text,
  headers: { 'List-Unsubscribe': '<https://acme.com/u?t=…>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  attachments: [{ filename: 'invoice.pdf', content: pdfBytes, contentType: 'application/pdf' }],
});

await gmail.users.messages.send({ userId: 'me', requestBody: { raw: toBase64(raw, { url: true }) } }); // Gmail API
await fetch('https://graph.microsoft.com/v1.0/me/sendMail', { method: 'POST', headers: { 'Content-Type': 'text/plain', Authorization }, body: toBase64(raw) }); // Graph
```

What it takes care of:

- HTML and text go as `multipart/alternative`, text first. Attachments with a `cid` go as inline parts beside the HTML (`<img src="cid:logo">`), others as attachments.
- Bodies are quoted-printable and lines end in CRLF, so no line passes the 998-character limit that makes some servers cut or reject a message.
- Subjects, names and file names in any language are encoded (RFC 2047 and RFC 2231), and long header lines are folded.
- `Date` and a `Message-ID` at the sender's domain are added. Pass `messageId: false` to leave the ID to the sending service.
- Boundaries are random, so no email can contain one by chance.
- Header values are kept on one line. An invalid header name, or one that would repeat a header `buildMime` writes itself, throws.
- `bcc` is written into the message, which is how the Gmail API and Graph know where to deliver it. Leave it out when you pass Bcc recipients to an SMTP server yourself.
