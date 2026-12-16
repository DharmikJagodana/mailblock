# Sending

mailblock renders the email. `@mailblock/core/send` has the pieces you need after that, when you send it yourself: tracking links, tagging them, checking them, and building the raw message for the Gmail API, Microsoft Graph, Amazon SES or any API that takes one. They work on any email HTML, not only mailblock's, are pure functions, and run in Node 18+ and browsers.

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

Only web links (`http`, `https`, `//`) are listed. Pass `{ allLinks: true }` to also get `mailto:`, `tel:`, `#` links and links that still hold an unfilled `{{tag}}`, and `{ textUrls: false }` to leave out URLs in the text.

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
