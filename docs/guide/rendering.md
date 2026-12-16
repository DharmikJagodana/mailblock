# Rendering

## JSON in, HTML out

One request shape for every caller (REST, queue worker, MCP, CLI): a design or stored template, plain JSON data, optional content changes and theme.

```ts
import { renderJson } from '@mailblock/core/render/node';

const r = await renderJson(
  {
    template: { id: 'quote', version: 'stable' },
    data: { item: { name: 'Acme renewal', amount: 12500, close_date: '2026-12-31', lines: [{ name: 'Licence', qty: 10 }] }, globals: { company: { name: 'Acme' } }, locale: 'de-DE' },
    childrenKey: 'lines',
    subject: 'Your quote for {{item.name}}',
    content: { 'b_hero.html': 'Thanks for your order' },
  },
  { templates: store, components: store, themes: store }
);
// r.html, r.text, r.subject, r.preheader, r.sizeKb, r.versions, r.compatibility, r.warnings
```

Add `recipient: { locale: 'de-AT', timezone: 'Europe/Vienna' }` to render for one reader: the language version that fits their locale, and their date, number and currency formats (`r.language` and `r.locale` say what was used; see [Dates, numbers and locales](./formats)). Add `language: 'de'` to render a given language version, and `checkData: 'strict'` to fail when required data is missing (by default problems are listed in `dataIssues`). See [Languages and data contracts](./languages).

Plain data types are read from a `dataSchema` when given, else guessed (numbers, dates, status `{ label, color }`, people, tags, files, links). `fromPlainData` does the same on its own.

## Client-ready HTML

 The output is table-based (MJML) with `lang` (the `lang` option, else `body.lang`, else the data locale, else "en") and `dir`, `role="presentation"` tables, `role="article"` wrapper, the subject as the page title, alt on every image, Outlook (MSO) fixes (DPI, exact line heights, web-font fallback so Outlook never shows Times New Roman, VML row backgrounds, VML buttons that stay rounded and clickable edge to edge, menu items in their own padded cells), Apple Mail fixes (no auto-reformatting, no auto-linked dates and phone numbers), a preheader with filler so the body doesn't leak into the inbox preview (hidden in Outlook for Windows too), phone-only and desktop-only content that also holds in mail apps that drop the stylesheet (they get the phone version), mobile stacking with tighter table cells on phones, and dark-mode CSS for clients that support it (pale cards and bands turn a raised dark surface, and grey text you picked turns a lighter grey, so nothing ends up dark on dark). Right-to-left emails set direction on every layer, Outlook's own tables included.

Every sample (the starters, the playground demo, an Unlayer import and an email with every block) is rendered in English, German, Arabic and Japanese by the tests. `test/samples.test.ts` checks the HTML each mail app relies on, and `e2e/emails.spec.ts` opens each one in a browser at 320, 375, 414 and 800 px, light and dark. That browser check fails if anything scrolls sideways, if text is under 11 px, if text is hard to read against its background (under 3:1), or if right-to-left text reads or aligns left to right.

## Email client support

 `checkClientSupport(html)` from `@mailblock/core/compat` reports what Outlook (Windows, new, Mac, mobile), Gmail (web, apps), Apple Mail and iOS, Yahoo/AOL, Samsung Email and Thunderbird would drop or change: SVG/WebP/data: images, rgba colours, rounded corners, web fonts, dark mode, flex/grid/position, video, forms, scripts, Gmail's 16 KB style and 102 KB clipping limits, missing alt and lang. The editor's Check panel shows it too.

## Content for AI

 `contentFields(design)` lists every writable piece of content (subject, preheader, headings, text, button labels and links, image URLs and alt, table cells, menu and social links...) with where it sits, a writing hint and a length limit; `contentSchema` / `contentJsonSchema` give a schema for structured output; `setContent` writes it back (rich text sanitised, links checked) and leaves layout and style alone. Registry operations: `get_content_fields`, `get_content_schema`, `set_content`.

## Render a design directly

```ts
import { renderEmail } from '@mailblock/core/render/node';        // Node, uses mjml
// import { renderEmailInBrowser } from '@mailblock/core/render/browser'; // browser, loads mjml-browser on demand

const { html, warnings, errors, sizeKb } = await renderEmail(design, { data });
```

`text` holds a plain-text version for the text/plain part. HTML is compacted by default (`compact: false` turns it off).

```ts
// Liquid or Handlebars instead of filled HTML
const { html: template } = await renderEmail(design, { templateLanguage: 'liquid' });
// Shape your data for that template
import { toTemplateData } from '@mailblock/core/render';
const vars = toTemplateData(data); // fields as <id> (text), <id>_html, <id>_raw, <id>_number
```

Handlebars output uses the helpers `eq`, `ne`, `contains`, `gt`, `gte`, `lt`, `lte`, `and`, `or` and `not`; register them in your engine.

```ts
// Quality check
import { checkDesign } from '@mailblock/core/quality';
const issues = checkDesign(design, { html, schema }); // [{ level, code, message, nodeId, fix? }]
```

The check covers images (source, alt text, alt text that looks like a file name), links (empty, invalid, vague text such as "click here"), WCAG AA contrast for text, headings, buttons, menus, tables, coloured spans and links (large text is 24px, or 18.66px bold, and needs 3:1; everything else needs 4.5:1; rgba colours are blended with their background), heading order, empty rows, tables without a header row, text under 14px, buttons under 44px tall (under 24px fails WCAG 2.5.8), a missing or malformed email language (and right-to-left languages such as Arabic set to left to right), image-to-text balance, the preheader, countdown end times, merge tags and Gmail's size cutoff. Mark an image `decorative: true` to render it with an empty alt and skip the alt check.

Some issues carry a `fix` the editor offers as a button: `{ label, patch }` merges props into the block (for example `{ decorative: true }` or `{ level: 2 }`), and `{ label, remove: true }` removes the row or block.

Without `data`, merge tags stay in the HTML as `{{tokens}}` and data fields become `{{item.<field>}}`, so you can fill them with your own merge step. With `data`, everything is resolved, including repeaters and conditions. Tags outside the known namespaces (for example `{{unsubscribe_url}}`) are always left in place.
