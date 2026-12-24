# The editor

The editor is only an editor. It never saves, uploads or sends anything by itself. Your app gets the design through callbacks and the ref, then stores, renders or sends it however it likes.

```tsx
import { useRef } from 'react';
import { EmailEditor, type EmailEditorHandle } from '@mailblock/core/editor';
import '@mailblock/core/editor/styles.css';

export function TemplateEditor({ design, schema, theme }) {
  const ref = useRef<EmailEditorHandle>(null);
  const [dirty, setDirty] = useState(false);

  // Ctrl+S (Cmd+S) in the editor and your own Save button both end up here.
  async function save(design: EmailDesign) {
    const { html, text } = await ref.current!.renderHtml(design, { theme });
    await myApi.saveTemplate({ json: JSON.stringify(design), html, text }); // throw, or return false, if it failed
  }

  return (
    <div style={{ height: '100vh' }}>
      <button onClick={() => ref.current!.save()} disabled={!dirty}>Save</button>  {/* your own UI, anywhere */}
      <EmailEditor
        ref={ref}
        defaultValue={design}
        designKey={templateId}
        dataSchema={schema}
        onSave={save}
        onDirtyChange={setDirty}
        onChange={(d, change) => console.log(change.source, change.changes.map((c) => c.summary))}
        onError={(e) => myLogger.warn(e.source, e.message)}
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
| `onChange(design, change)` | Called after every edit, undo and redo. `change` says what caused it (`source`: `'edit'`, `'undo'` or `'redo'`), which language version it went to (`language`, `null` for the main one), the design before it (`previous`), and what changed (`changes`, the same list the History panel shows, worked out the first time you read it). |
| `onSave(design)` | Called on Ctrl+S (Cmd+S on a Mac) in the editor, and by `save()` on the ref. Store the design. When it returns, or its promise resolves, with anything but `false`, the email counts as saved; if it throws, the editor says the save failed and calls `onError`. To refuse with a reason the person should read (someone else saved first), return `{ ok: false, message }`: the editor shows the message, keeps the email unsaved and doesn't call `onError`. A second Ctrl+S while a save runs gets that save's result. Without `onSave`, Ctrl+S is left to the browser. |
| `onDirtyChange(dirty)` | Called when the email gets unsaved changes, and again when they are saved or undone back to the saved design. |
| `onError({ source, message, error })` | Called when something the editor does for your app fails: `'upload'`, `'save'`, `'component'` (save, insert or detach), `'load'` (a component, theme or version from your catalog) or `'render'` (the preview). The editor still shows its own message. |
| `onLanguageChange(language)` | Called when the canvas switches to a language version (its code), or back to the main language (`null`). |
| `onHistoryChange({ canUndo, canRedo })` | Called when undo or redo becomes available or unavailable, for your own buttons. |
| `onSelectionChange(selection)` | Called when the user selects the body, a row, column, group or block. |
| `viewport`, `defaultViewport`, `onViewportChange` | Canvas width: `'desktop'` (the email's width), `'mobile'` (375px) or `{ width: 820 }`. Below 480px the canvas shows the mobile layout (stacked columns, mobile-only blocks). `viewport` makes it controlled. |
| `toolbar` | Which editor bar controls to show: `{ history, viewport, problems, sampleData, languages, data, check, appearance, shortcuts }`, each `true` by default. `false` hides the bar, so your app can drive everything through the ref. |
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
| `components`, `onEditComponent` | Your component store, for linked rows (see Central components). |
| `onAppearanceChange` | Called when someone picks Light, Dark, System or Compact in the More menu, so your app can remember it. |
| `themes`, `theme` | Your theme store, or one theme object to draw and export with (see Themes). |
| `config` | Text (translations, keyed by English), icons, which blocks and panels show, and slots for your own UI. See [Configuring the editor](https://dharmikjagodana.github.io/mailblock/guide/config). |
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
| `save()` | Call `onSave` with the current design, as Ctrl+S does. Resolves `true` when it saved. |
| `isDirty()`, `markSaved(design?)` | Unsaved changes. `markSaved` counts the email as saved when your app stored it some other way; pass the design you stored if the user may have edited since. |
| `getLanguage()`, `setLanguage(code \| null)` | The language version shown on the canvas. |
| `getViewport()`, `setViewport(viewport)` | Desktop, mobile or a custom width. |
| `getSelection()`, `select(selection)` | Selection. |
| `openCheck()`, `closeCheck()` | The check panel. |
| `openShortcuts()` | The keyboard shortcuts dialog. |
| `openVersions()`, `closeVersions()` | The History panel, when `versions` is passed. |

The same work is available without React: `exportJson`, `importJson` (from a string or an object, repairs old shapes and reports problems), `renderEmail` / `renderEmailInBrowser` with `{ theme }` and the functional API.

**Editor features:** undo and redo, desktop, mobile and custom-width views, drag and drop from the palette and within the canvas, a Layers tree, copy, cut, paste and duplicate (Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+D), Alt+↑ / Alt+↓ to move, a Check panel that lists problems and jumps to them, image crop and resize before upload, 1 to 4 column layouts, inline rich text with a merge tag menu, a properties panel for every node, keyboard undo and redo (Ctrl+Z, Ctrl+Shift+Z), Delete to remove, problem markers on the blocks with one-click fixes, and a light, dark or compact editor look. `EmailPreview` (exported) renders the real HTML with its size (Gmail clips at 102 KB), plain text, Liquid and Handlebars views, and light, dark and inverted previews, for your app's own Preview button.

**Keyboard and accessibility:** every block on the canvas can be reached with Tab. Arrow ↑ / ↓ moves between blocks, Enter edits (text on the canvas, anything else in the inspector), Escape leaves text editing, and Delete removes the focused block. Links inside the email stay out of the Tab order. Adding, deleting, undoing and redoing are announced to screen readers; a deleted block shows an Undo toast, and a new block scrolls into view and flashes. On narrow screens the side panels open as dialogs that hold focus until closed. Touch drags start after a short press, so swipes still scroll. The editor's colour tokens meet WCAG AA contrast in light and dark.

**Starting and finding things:** an empty email shows a starter screen with ready-made layouts (Announcement, Newsletter, and Item update when there's a data schema) and "Start blank". Add your own with `config.starters`, or turn it off with `starters: false`. The Blocks tab has a search box that also knows other words for each block ("cta" finds Button, "loop" finds the repeating list); Enter adds the first match, and `/` jumps to the search from anywhere. `?` or the keyboard button opens a list of every shortcut (⌘ on Mac, Ctrl elsewhere).

Keyboard shortcuts only act while the editor is in use (focus inside it, or a click in it last), so keys typed elsewhere in your app never edit the email.

**Small screens:** up to 720px wide the tabs lie along the bottom and open a sheet, so the email keeps the full width and stays in view. Tap a block and the bottom line becomes its settings: tap one to edit it, or the plus to add a block below. While someone types in a field or text block on a touch screen, a Done bar sits on top of the keyboard to close it.

## What the editor does, and what your app does

The editor only edits. Storing, preview, version history, test sends and templates belong to your app, around the editor:

- **Saving:** pass `onSave`, and Ctrl+S or `ref.current.save()` hands you the design. `onDirtyChange` tells you when there are unsaved changes, for a "Save" button or a "leave without saving?" prompt.
- **Your buttons read the editor:** `ref.current.getDesign()`, `ref.current.renderHtml(design, { data })` or `exportHtml()` for your own preview or send, `ref.current.setDesign(design)` to load a version.
- **Subject:** the subject line lives in the design, as `design.meta.subject` (merge tags allowed). Email settings edits it with a merge tag menu, it is saved and versioned with the design, language versions translate it (content key `email.subject`), version compare shows when it changed, and `renderRequest` sends it. `setSubject(design, text)` from `@mailblock/core/schema` sets it in code.
- **Parts you can reuse:** `EmailPreview` is the preview dialog (desktop and mobile, light, dark and inverted, HTML, plain text, Liquid, Handlebars). `device` and `colorScheme` choose how it opens, and `language` which language version. `HistoryPanel` lists versions, shows what changed and compares them side by side. Your app passes its versions as a `VersionSource`; see [Version history](#version-history). Outside the editor give it `design` and `onSelect`, and `config` for its language and wording, as for the editor. Wrap them in an element with the `mb-scope` class to get the editor's look.
- **Inputs you can reuse:** `MergeTagInput` is the text field the editor uses wherever merge tags are allowed: tags show as named chips (unknown ones in amber), `{ }` opens a searchable picker, and typing `{{` suggests tags. The value stays plain text with `{{tags}}`. Outside the editor pass `tags`. `LanguageInput` is a searchable language picker that stores a code such as `de` or `pt-BR`. Use them for your own subject or settings fields so they match the editor.

```tsx
import { EmailEditor, EmailPreview, HistoryPanel, type VersionSource } from '@mailblock/core/editor';

// Your versions, from your own API, a page at a time:
const versions: VersionSource = {
  list: ({ cursor, limit }) => myApi.listVersions(id, { before: cursor, limit }), // → { items, next }
  get: (v) => myApi.getVersionDesign(id, v),
};

<header>
  <button onClick={() => ref.current!.save()}>Save</button>
  <button onClick={() => setPreview(true)}>Preview</button>
</header>
<EmailEditor ref={ref} defaultValue={design} onSave={save} onChange={setCurrent} onLanguageChange={setLanguage} />
{preview && <EmailPreview design={current} language={language} data={sample} onClose={() => setPreview(false)} />}
{history && (
  <div className="mb-scope">
    <HistoryPanel source={versions} design={current} language={language} onSelect={(s) => ref.current?.select(s)}
      render={(d, o) => ref.current!.renderHtml(d, o)} onRestore={(v, d) => ref.current?.restore(d)} onClose={() => setHistory(false)} />
  </div>
)}
```

### Version history

Your app keeps the versions; `HistoryPanel` only reads them through a `VersionSource`:

- `list({ cursor, limit })` returns a page, newest first: `{ items, next }`, where each item is `{ version, createdAt, note?, createdBy?, tags }` and `next` is the cursor for the next, older page (leave it out on the last page). "Load older versions" asks for it. `limit` is the panel's `pageSize` (default 20). Returning every version as a plain array still works; then the panel shows them all at once. `versionPage(all, request)` from `@mailblock/core/library` turns a full list into pages, if your store has no paging of its own.
- `get(version)` returns that version's design.

Pick a version to see what changed since it, compared with the current email. "Compare with" picks another version instead, so you can see what changed between any two versions (from the older to the newer), as a list or side by side. The comparison includes language versions, the subject and data notes, and the side-by-side view shows the language passed as `language` (the one on the canvas), where both versions have it. Restore always restores the picked version over the current email, and can be undone.

The editor's bar holds only editing tools: undo and redo, Desktop/Mobile/Custom, a problems chip that jumps from problem to problem, sample data, the language shown on the canvas, Data, Check and More (appearance, density, shortcuts). Problems also show on the blocks themselves: a red or amber dot opens the message and its one-click fix.

The same version comparison works without any UI: `diffDesigns(before, after)` from `@mailblock/core/schema` returns `{ kind: 'added' | 'removed' | 'changed' | 'moved', node, id, row, props, language, keys, summary }[]`, matching rows and blocks by id. `node` is `'body'`, `'row'`, `'block'`, `'group'`, `'theme'`, `'subject'`, `'translation'` (with `language` and the content `keys` that changed) or `'contract'` (data notes).

**Blocks:** heading, text, image, button, divider, spacer, social icons, menu, video (thumbnail that links out), static table, HTML, countdown timer, data field, and repeating table or list.

## Languages and data

The **Languages** button shows the email's language versions with their progress. Translate field by field, export a file for a translator, or show a language on the canvas and type in place; layout and style stay shared. The **Data** button lists the data the email needs, lets you mark values required and describe them, copies a JSON Schema for developers and checks sample data. See [Languages and data contracts](./languages).

## Custom blocks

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
  // Pad and border a table cell, not a div: Outlook for Windows only pads table cells.
  toHtml: (v, ctx) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate"><tr>
    <td align="center" style="border:2px dashed #3b5bdb;padding:16px;text-align:center">
    <b>${ctx.resolve(v.code)}</b><br>${ctx.resolve(v.note)}</td></tr></table>`,
};
<EmailEditor customBlocks={[promo]} … />
```

When rendering outside the editor, pass the same renderers: `renderEmail(design, { customBlocks: { 'promo-code': promo } })`.

## Countdown timer

Set **Ends at** to a date-time or a date field (`{{item.close_date}}`) and a time zone. Without an image URL, the timer shows the time left when the email is rendered. For a live, ticking timer, point **Timer image URL** at your own GIF endpoint, with placeholders `{end}`, `{bg}`, `{color}`, `{labelColor}`, `{fontSize}` and `{labels}`.
