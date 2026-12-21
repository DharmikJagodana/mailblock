# mailblocks

An open-source, drag-and-drop email builder for React, with data-bound blocks.

- **JSON design format.** Rows, columns and blocks as plain JSON that you store wherever you like. mailblock itself stores nothing: your app owns every save, through callbacks.
- **Renders to email-safe HTML** with [MJML](https://mjml.io), on the server (Node) or in the browser.
- **Data blocks.** Bind a block to a record's fields, or repeat a table, list or whole row once per child item, linked record or list value. Filters, sorting, limits and totals are built in.
- **Display conditions.** Show a row or block only when a field matches a rule.
- **Merge tags** such as `{{item.name}}` or `{{company.website}}`, in text, links, buttons and image URLs.
- **Repeating groups.** Repeat several rows together once per item (three rows per product, for example).
- **Quality check.** Alt text, links, WCAG contrast, image-to-text balance, merge tags and Gmail's 102 KB clip limit.
- **Countdown timers, dark mode colours, web fonts, plain-text part** and compact HTML out of the box.
- **Template export.** Output Liquid or Handlebars instead of filled HTML, for teams that send through an ESP.
- **Plugin blocks and locking.** Add your own block types; lock brand rows so regular users can't change them.
- **Unlayer importer.** Converts existing Unlayer designs.
- **Not tied to any data source.** Your app maps its own records (CRM, database, spreadsheet, project tool) to a small, generic item shape.

> Status: early (0.x). The design format may still change before 1.0.

**Docs:** https://dharmikjagodana.github.io/mailblock/ · **AI assistants:** [`@mailblock/mcp`](mcp/README.md) is an MCP server that lets Claude, Cursor and other MCP clients design, theme, check and render emails.

## Install

```bash
npm install @mailblock/core
# the editor also needs React 18 or 19
npm install react react-dom
```

## The editor

The editor is only an editor. It never saves, uploads or sends anything by itself. Your app gets the design through callbacks and the ref, then stores, renders or sends it however it likes.

```tsx
import { useRef } from 'react';
import { EmailEditor, type EmailEditorHandle } from '@mailblock/core/editor';
import '@mailblock/core/editor/styles.css';

export function TemplateEditor({ design, schema, theme }) {
  const ref = useRef<EmailEditorHandle>(null);

  async function save() {
    const json = ref.current!.exportJson();                  // store it in your database
    const { html, text } = await ref.current!.exportHtml({ theme }); // or render it with a whole theme object
    await myApi.saveTemplate({ json, html, text });
    ref.current!.clearHistory();
  }

  return (
    <div style={{ height: '100vh' }}>
      <button onClick={save}>Save</button>  {/* your own UI, anywhere */}
      <EmailEditor
        ref={ref}
        defaultValue={design}
        designKey={templateId}
        dataSchema={schema}
        onChange={(d) => setDirty(true)}
        onUploadImage={async (file) => uploadAndReturnUrl(file)}
      />
    </div>
  );
}
```

| Prop | What it does |
| --- | --- |
| `defaultValue`, `designKey` | The design to start with. It is read once, so refetching or re-rendering your page never resets the email or its undo history. Change `designKey` (e.g. the template id) to load `defaultValue` again. `value` still works but is deprecated: any new object there replaces the design. |
| `versions`, `versionsPageSize` | Your saved versions as a `VersionSource`. The editor then has a History button and panel: versions a page at a time (default 20), what changed, any two compared side by side, and Restore as an undoable, unsaved edit. It reloads after each save. |
| `defaultComponentVersion`, `defaultThemeVersion` | The version new component links and theme picks ask for. Default `"latest"`; pass a tag such as `"stable"` so templates move only when your team moves the tag. Components and themes without that tag are linked at `"latest"`. |
| `onChange(design)` | Called after every change, including undo and redo. |
| `onHistoryChange({ canUndo, canRedo })` | Called when undo or redo becomes available or unavailable, for your own buttons. |
| `onSelectionChange(selection)` | Called when the user selects the body, a row, column, group or block. |
| `viewport`, `defaultViewport`, `onViewportChange` | Canvas width: `'desktop'` (the email's width), `'mobile'` (375px) or `{ width: 820 }`. Below 480px the canvas shows the mobile layout (stacked columns, mobile-only blocks). `viewport` makes it controlled. |
| `toolbar` | Which built-in top bar controls to show: `{ history, viewport, sampleData, check, preview }`, each `true` by default. `false` hides the bar, so your app can drive everything through the ref. |
| `toolbarExtra` | Your own controls, on the left of the top bar. Keep them compact: `ToolbarMenu` (exported) puts several controls behind one button. |
| `dataSchema` | Fields of the record the email is about. Fills the field, repeater, condition and merge tag pickers. |
| `sampleData` | Data shown on the canvas and in preview. Defaults to generated sample values. |
| `mergeTags` | Extra tags for the merge tag menu, e.g. `{ value: 'unsubscribe_url', label: 'Unsubscribe' }`. |
| `tokenPrefix` | Prefix for item tags. Default `item`, so tags look like `{{item.status}}`. |
| `onUploadImage(file)` | Upload an image and return its URL. Without it, users paste image URLs. |
| `savedRows`, `onSaveRow` | Reusable rows (headers, footers). Your app keeps the list. |
| `readOnly` | View-only canvas. |
| `customBlocks` | Your own block types (see below). |
| `fonts` | Extra fonts for the font pickers: `{ label, value, url? }`. A `url` adds the web font to the email when chosen. |
| `canLock` | Whether this user may lock and unlock rows and blocks (default `true`). When `false`, locked content can't be edited, moved, deleted or dropped into. |
| `knownTags` | Merge tags your send pipeline fills, so the quality check doesn't flag them. |
| `components`, `onEditComponent`, `onSaveComponent` | Read access to your components for linked rows, and the callback that stores rows saved as a component (see Central components). |
| `themes`, `theme` | Read access to your themes, or one theme object to draw and export with (see Themes). |
| `config` | The editor's language (`locale`: Arabic, German, French, Hebrew and Spanish built in, right-to-left aware; add your own with `locales`), text overrides, icons, which blocks and panels show, and slots for your own UI. See [Configuring the editor](https://dharmikjagodana.github.io/mailblock/guide/config). |
| `appearance` | The editor's own look: `{ theme: 'light' \| 'dark' \| 'system' \| 'your-name', tokens, density: 'compact' }`. Everything is styled from `--mb-*` design tokens, so you can also theme it with plain CSS. See [Styling the editor](https://dharmikjagodana.github.io/mailblock/guide/design-system). |

**The ref (`EmailEditorHandle`):**

| Method | What it does |
| --- | --- |
| `getDesign()`, `setDesign(design)` | Read or replace the design object. `setDesign` is for opening another email: it clears undo history and counts as saved. |
| `restore(design)` | Bring back an older version as an edit: it can be undone, and the email counts as unsaved until `onSave` stores it. Use it in `HistoryPanel`'s `onRestore`. |
| `exportJson({ pretty? })` | The design as a JSON string. |
| `exportHtml(options)` | Render the current design: `{ html, text, mjml, warnings, errors, sizeKb }`. Options include `theme` (a whole theme object), `data`, `compact`, `templateLanguage`. |
| `renderHtml(design, options)` | Render any design with the editor's custom blocks, components and themes. |
| `undo()`, `redo()`, `canUndo()`, `canRedo()`, `clearHistory()` | History. |
| `getViewport()`, `setViewport(viewport)` | Desktop, mobile or a custom width. |
| `getSelection()`, `select(selection)` | Selection. |
| `openCheck()`, `closeCheck()` | The check panel. |

The same work is available without React: `exportJson`, `importJson` (from a string or an object, repairs old shapes and reports problems), `renderEmail` / `renderEmailInBrowser` with `{ theme }` and the functional API.

**Editor features:** undo and redo, desktop, mobile and custom-width views, drag and drop from the palette and within the canvas, a Layers tree, copy, cut, paste and duplicate (Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+D), Alt+↑ / Alt+↓ to move, a Check panel that lists problems and jumps to them, image crop and resize before upload, 1 to 4 column layouts, inline rich text with a merge tag menu, a properties panel for every node, keyboard undo and redo (Ctrl+Z, Ctrl+Shift+Z), Delete to remove, problem markers on the blocks with one-click fixes, and a light, dark or compact editor look. `EmailPreview` (exported) renders the real HTML with its size (Gmail clips at 102 KB), plain text, Liquid and Handlebars views, and light, dark and inverted previews, for your app's own Preview button. Empty emails open on a starter screen, the palette has a search box (`/`), `?` lists every shortcut. `HistoryPanel` (exported) compares any saved version side by side, for your app's own History screen: your app passes its versions through a `VersionSource` (`list()` and `get(version)`).

**Keyboard and accessibility:** every block on the canvas can be reached with Tab. Arrow ↑ / ↓ moves between blocks, Enter edits (text on the canvas, anything else in the inspector), Escape leaves text editing, and Delete removes the focused block. Links inside the email stay out of the Tab order. Adding, deleting, undoing and redoing are announced to screen readers; a deleted block shows an Undo toast, and a new block scrolls into view and flashes. On narrow screens the side panels open as dialogs that hold focus until closed. Touch drags start after a short press, so swipes still scroll. On phones the panels are bottom sheets you swipe down to close, with a Done bar above the keyboard while typing. The editor's colour tokens meet WCAG AA contrast in light and dark.

**Blocks:** heading, text, image, button, divider, spacer, social icons, menu, video (thumbnail that links out), static table, HTML, countdown timer, data field, and repeating table or list.

### Custom blocks

```tsx
const promo: CustomBlockDef = {
  kind: 'promo-code',
  label: 'Promo code',
  icon: '🏷',
  defaults: { code: 'WELCOME10', note: 'Valid until {{item.close_date}}' },
  fields: [
    { key: 'code', label: 'Code', kind: 'text' },
    { key: 'note', label: 'Note', kind: 'text' },
  ],
  // ctx.resolve fills merge tags and escapes the result.
  toHtml: (v, ctx) => `<div style="border:2px dashed #3b5bdb;padding:16px;text-align:center">
    <b>${ctx.resolve(v.code)}</b><br>${ctx.resolve(v.note)}</div>`,
};
<EmailEditor customBlocks={[promo]} … />
```

When rendering outside the editor, pass the same renderers: `renderEmail(design, { customBlocks: { 'promo-code': promo } })`.

### Countdown timer

Set **Ends at** to a date-time or a date field (`{{item.close_date}}`) and a time zone. Without an image URL, the timer shows the time left when the email is rendered. For a live, ticking timer, point **Timer image URL** at your own GIF endpoint, with placeholders `{end}`, `{bg}`, `{color}`, `{labelColor}`, `{fontSize}` and `{labels}`.

### Without React

`mount(element, options)` puts the editor on any page, with the same options as the props and the same methods as the ref, plus `update` and `destroy`. `dist/browser` is a script-tag build with React inside:

```html
<div id="editor" style="height: 100vh"></div>
<script src="https://unpkg.com/@mailblock/core/dist/browser/mailblock.global.js"></script>
<script>
  Mailblock.mount('#editor', { onSave: (design) => save(design) }).then((editor) => { /* editor.getDesign() … */ });
</script>
```

With a bundler, `import { mount } from '@mailblock/core/embed'` uses your own React. See [docs/guide/embed.md](docs/guide/embed.md).

## Functional API

Every change to a design is a small, pure function in `@mailblock/core/api`. Each takes `(design, input)`, returns `{ design }` (plus `id` when it creates something), never mutates its input, and throws a `MailblocksError` with a `code` and a readable message on bad input. The editor, an MCP server, a REST API or a script can all call the same functions.

```ts
import { createDesign, addRow, addBlock, updateBlock, createGroup } from '@mailblock/core/api';

let { design } = createDesign({ body: { backgroundColor: '#f4f4f4' } });
const header = addRow(design, { row: { blocks: [[{ type: 'heading', props: { html: 'Hi {{item.name}}' } }]] } });
design = header.design;
const card = addRow(design, { row: { columns: [1, 2], name: 'Product' } });
design = createGroup(card.design, { rowIds: [card.id], repeat: { source: { kind: 'children' }, limit: 0, moreText: '' } }).design;
```

| Area | Functions |
| --- | --- |
| Design | `createDesign`, `assertValidDesign`, `updateBody`, `getOutline` |
| Rows | `getRow`, `addRow`, `removeRow`, `replaceRow`, `updateRow`, `moveRow`, `duplicateRow` |
| Columns | `getColumn`, `addColumn`, `removeColumn`, `replaceColumn`, `updateColumn`, `setColumnWidths`, `moveColumn` |
| Blocks | `getBlock`, `listBlocks`, `addBlock`, `removeBlock`, `replaceBlock`, `updateBlock`, `moveBlock`, `duplicateBlock`, `blockDefaults` |
| Groups | `createGroup`, `updateGroup`, `ungroup`, `removeGroup`, `setRowGroup` |

Positions are final indexes: `0`, `'start'`, `'end'` (default), `{ before: id }` or `{ after: id }`. Props are partial and merged over the type's defaults.

**For tools and AI.** The same functions are listed in `OPERATIONS` with snake_case names and Zod input schemas. `runOperation(name, design, input)` validates untrusted input and never throws; `applyOperations(design, steps)` runs a batch all-or-nothing, where `"$1"`, `"$2"` refer to ids created by earlier steps; `operationToolDefs()` returns name, description and JSON Schema for each operation, ready for MCP or function calling. Zod schemas for every block, row, column and the design are exported from `@mailblock/core/schema` (`validateDesign`, `BlockPropsSchemas`, `DesignSchema`).

## Central components and versions

A linked row stands for a central component and is resolved every time the email renders, so a change to the component reaches every template that follows it. mailblock stores nothing: your app keeps components in its own database or API and gives mailblock read access through a `ComponentCatalog` (`listComponents`, `getComponent`, `listComponentVersions`, `getComponentVersion`). Creating components and versions, tagging them and finding where they are used is your app's job.

- **Version specs** everywhere: `"latest"`, `3`, `"v3"`, or a tag your app sets such as `"stable"`. Each linked row says which one it wants, so switching a template to another version is one change.
- **Slots** mark what a template may override (a headline, an image, a link). Everything else stays central.

```ts
import { insertComponent, setComponentVersion, componentFromRows } from '@mailblock/core/api';

let d = insertComponent(design, { componentId: 'brand-footer', version: 'stable' }).design;
d = setComponentVersion(d, { rowId, version: 'latest' }).design;
const html = await renderEmail(d, { data, components: catalog }); // result.components lists the versions used

// Rows to store as a component in your system:
const content = componentFromRows(design, { rowIds: [footerRowId] });
```

| Module | Functions |
| --- | --- |
| `@mailblock/core/api` (pure) | `insertComponent`, `setComponentVersion`, `setComponentVersionEverywhere`, `setComponentOverrides`, `listComponentRefs`, `componentFromRows`, `linkRows`, `detachComponent`, `instantiate` |
| `@mailblock/core/library` (reads your catalog) | `resolveVersion`, `resolveDesign`, `getComponentAt`, `detachComponentRow` |
| `@mailblock/core/editor` (React) | `useComponents`, `useComponent`, `useComponentVersions`, `useComponentVersion`, `useAsync` |

In the editor, pass `components={catalog}`: the Rows tab lists components to insert as a link or a copy, linked rows show their version, and the panel picks the version, fills slots and detaches. Pass `onSaveComponent` to offer "Save as central component": the editor hands your app the rows as a `SaveComponentRequest`, your app stores them and returns `{ componentId, version }`, and the editor links the rows. `onEditComponent` lets your app open a component for editing.

## Themes

A theme is a JSON file with three layers. Pass it directly, or keep versions in your own system and give mailblock read access through a `ThemeCatalog`, like components:

- **Tokens**: brand values (`color.primary`, `font.heading`, `size.lg`, `space.md`, `radius.md`, `layout.width`). Any style prop can hold a token reference such as `"{color.primary}"` or `"{space.lg} {layout.gutter}"`.
- **Surfaces**: `default`, `muted`, `inverse`, `brand` (or your own). Rows, columns and groups pick one; blocks inside take its text, heading, link and border colours.
- **Element styles**: defaults and named variants per level and block type (`row.hero`, `column.card`, `group.cards`, `button.outline`, `heading.h2`, `text.lead`).

For each style prop the first of these wins: the node's own value, its variant, the surface it sits on (colours), the element default. A value still equal to the builder default counts as "not set", so existing designs keep every value they changed. Themes can `extend` another theme, and `dark.color` tokens become the dark-mode CSS.

```ts
import { setTheme, setThemeOverrides, setVariant, setSurface } from '@mailblock/core/api';
import { renderEmail } from '@mailblock/core/render/node';

// A theme your app stores as acme v1, tagged "stable":
// { extends: { themeId: 'agency-base' }, tokens: { color: { primary: '#5b21b6' } } }
let d = setTheme(design, { themeId: 'acme', version: 'stable' }).design;
d = setThemeOverrides(d, { overrides: { color: { primary: '#0f766e' } } }).design; // this template only
d = setSurface(d, { id: heroRowId, surface: 'brand' }).design;
d = setVariant(d, { id: buttonId, variant: 'outline' }).design;

const { html, theme } = await renderEmail(d, { themes: catalog }); // theme = versions used
const direct = await renderEmail(design, { theme: acmeThemeJson }); // or pass theme JSON, no catalog
```

Also: `applyTheme`, `resolveTheme`, `tokenizeDesign` ("convert to theme"), `validateTheme` and `BASE_THEME` from `@mailblock/core/theme`; `loadTheme`, `getThemeAt` from `@mailblock/core/library`; `useThemes`, `useThemeVersions`, `useResolvedTheme` hooks; registry operations `set_theme`, `set_theme_overrides`, `set_variant`, `set_surface`, `reset_style`, `validate_theme`. Pass `themes={catalog}` (or `theme={json}`) to `<EmailEditor>` for the theme picker, variant and surface pickers and token colour swatches.

## JSON in, HTML out

One request shape for every caller (REST, queue worker, MCP, CLI): the design, plain JSON data, optional content changes and theme.

```ts
import { renderJson } from '@mailblock/core/render/node';

const r = await renderJson(
  {
    design,
    data: { item: { name: 'Acme renewal', amount: 12500, close_date: '2026-12-31', lines: [{ name: 'Licence', qty: 10 }] }, globals: { company: { name: 'Acme' } }, locale: 'de-DE' },
    childrenKey: 'lines',
    subject: 'Your quote for {{item.name}}',
    content: { 'b_hero.html': 'Thanks for your order' },
  },
  { components: catalog, themes: catalog }
);
// r.html, r.text, r.subject, r.preheader, r.sizeKb, r.versions, r.compatibility, r.warnings
```

Plain data types are read from a `dataSchema` when given, else guessed (numbers, dates, status `{ label, color }`, people, tags, files, links). `fromPlainData` does the same on its own.

**Client-ready HTML.** The output is table-based (MJML) with `lang`/`dir`, `role="presentation"` tables, `role="article"` wrapper, a title, alt on every image, Outlook (MSO) fixes (DPI, exact line heights, web-font fallback so Outlook never shows Times New Roman, VML row backgrounds), Apple Mail fixes (no auto-reformatting, no auto-linked dates and phone numbers), a preheader with filler so the body doesn't leak into the inbox preview, mobile stacking, and dark-mode CSS for clients that support it.

**Client support check.** `checkClientSupport(html)` from `@mailblock/core/compat` reports what Outlook (Windows, new, Mac, mobile), Gmail (web, apps), Apple Mail and iOS, Yahoo/AOL, Samsung Email and Thunderbird would drop or change: SVG/WebP/data: images, rgba colours, rounded corners, web fonts, dark mode, flex/grid/position, video, forms, scripts, Gmail's 16 KB style and 102 KB clipping limits, missing alt and lang. The editor's Check panel shows it too.

**HTML utilities.** `@mailblock/core/send` has stateless helpers for the rendered HTML, for your app to use before it hands the email to its sending service. `fillTags` and `fillSubject` fill merge tags, and a value can be a function that is told where its tag sits; `findTags` lists the tags left. `findLinks` and `rewriteLinks` find and rewrite every link, including Outlook's VML buttons, links in Outlook-only blocks and URLs written in the text; `addUtm` tags them and `findUnsafeLinks` flags `javascript:` and similar links. `setPreheader`, `setTitle`, `setLanguage` and `addEmailMeta` fix the document around the content, for HTML from other editors too. Sending, tracking and unsubscribe handling stay with your sending service. See [HTML utilities](docs/guide/sending.md).

**Content for AI.** `contentFields(design)` lists every writable piece of content (subject, preheader, headings, text, button labels and links, image URLs and alt, table cells, menu and social links...) with where it sits, a writing hint and a length limit; `contentSchema` / `contentJsonSchema` give a schema for structured output; `setContent` writes it back (rich text sanitised, links checked) and leaves layout and style alone. Registry operations: `get_content_fields`, `get_content_schema`, `set_content`.

**Languages and data contracts.** One email holds several language versions (`addLanguage`, `setTranslation`, `renderEmail(d, { language: 'de' })`); translations made from older text show as out of date, and right-to-left languages flip. `dataContract(design)` lists the data a template needs, `contractJsonSchema` turns it into JSON Schema, and `validateData` (or `renderJson` with `checkData: 'strict'`) catches missing values before a send. The editor has a Languages panel with translate-on-canvas and a "Data this email needs" panel. See [docs/guide/languages.md](docs/guide/languages.md).

## Rendering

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

Without `data`, merge tags stay in the HTML as `{{tokens}}` and data fields become `{{item.<field>}}`, so you can fill them with your own merge step. With `data`, everything is resolved, including repeaters and conditions. Tags outside the known namespaces (for example `{{unsubscribe_url}}`) are always left in place.

## Data

The renderer reads one item:

```ts
import type { RenderData } from '@mailblock/core';

const data: RenderData = {
  item: {
    id: '555',
    name: 'Acme renewal',
    url: 'https://crm.example.com/deals/555',
    fields: {
      status: { id: 'status', type: 'status', text: 'Proposal sent', label: 'Proposal sent', color: '#fdab3d' },
      value: { id: 'value', type: 'number', text: '12500', number: 12500 },
      owner: { id: 'owner', type: 'people', text: 'Dana Lee', people: [{ id: '7', name: 'Dana Lee', email: 'dana@example.com' }] },
    },
    children: [/* line items, subtasks: same shape */],
    related: { contacts: [/* linked records: same shape */] },
  },
  globals: { company: { name: 'Acme Inc', website: 'https://acme.example' } },
  locale: 'en-US',
  timezone: 'Europe/London',
};
```

Field types: `text`, `long_text`, `rich_text`, `number`, `status`, `date`, `datetime`, `date_range`, `time`, `boolean`, `rating`, `progress`, `breakdown`, `email`, `phone`, `link`, `location`, `country`, `color`, `id`, `audit`, `duration`, `people`, `tags`, `files`, `relation`, `lookup`. Each type has a default display (coloured label, chips, stars, progress bar, formatted number or date), which a block can override.

A repeater or repeated row loops over one source:

| Source | Items |
| --- | --- |
| `{ kind: 'children' }` | `item.children` |
| `{ kind: 'related', field }` | `item.related[field]`, or the field's lookup values when the records aren't loaded |
| `{ kind: 'list', field }` | one entry per person, file, tag or lookup value in a field |
| `{ kind: 'updates' }` | `item.updates` |

Inside a repeater, `{{item.x}}` reads the current entry, `{{parent.x}}` reads the email's own item and `{{index}}` is the row number.

Older templates can keep their own tag prefix with `itemPrefixes: ['item', 'record']`.

## Unlayer import

```ts
import { importUnlayerDesign } from '@mailblock/core/importers';
const { design, warnings, stats } = importUnlayerDesign(unlayerJson);
```

Rows, columns, text, headings, images, buttons, dividers, HTML, social, menus, video and tables are mapped. Anything else becomes an HTML block, and display conditions are reported in `warnings`.

## Development

```bash
npm install
npm run dev        # playground at http://localhost:5173
npm test
npm run e2e        # Playwright UI and accessibility tests (desktop and phone)
npm run typecheck
npm run build      # dist/ with ESM, CJS and type definitions
```

Types live in `src/types`, fixed sets of strings are enums in `src/types/enums.ts`, and error and warning text lives in `src/catalog`. See [Code conventions](docs/guide/conventions.md); `npm test` checks them.

## Releasing

1. Bump `version` in `package.json` (and in `mcp/package.json`, plus its `@mailblock/core` range, if the MCP server changed).
2. Merge to main, then publish a GitHub release tagged `v<version>`.
3. The Release workflow type checks, tests, builds and publishes both packages to npm with provenance. Versions already on npm are skipped.

Publishing uses npm trusted publishing: each package on npmjs.com lists this repo and `release.yml` as its trusted publisher, so no token is needed. A package without one, such as a brand-new package, falls back to the `NPM_TOKEN` secret.

## License

MIT
