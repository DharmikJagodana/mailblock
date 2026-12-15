# The editor

```tsx
import { useRef } from 'react';
import { EmailEditor, type EmailEditorHandle } from '@mailblocks/core/editor';
import '@mailblocks/core/editor/styles.css';

export function TemplateEditor({ design, schema, onSave }) {
  const ref = useRef<EmailEditorHandle>(null);
  return (
    <div style={{ height: '100vh' }}>
      <EmailEditor
        ref={ref}
        value={design}
        dataSchema={schema}
        onChange={(d) => console.log('changed', d)}
        onUploadImage={async (file) => uploadAndReturnUrl(file)}
        toolbarExtra={<button onClick={() => onSave(ref.current!.getDesign())}>Save</button>}
      />
    </div>
  );
}
```

| Prop | What it does |
| --- | --- |
| `value` | Initial design. Passing a different design later replaces it and clears undo history. |
| `onChange(design)` | Called after every change. |
| `dataSchema` | Fields of the record the email is about. Fills the field, repeater, condition and merge tag pickers. |
| `sampleData` | Data shown on the canvas and in preview. Defaults to generated sample values. |
| `mergeTags` | Extra tags for the merge tag menu, e.g. `{ value: 'unsubscribe_url', label: 'Unsubscribe' }`. |
| `tokenPrefix` | Prefix for item tags. Default `item`, so tags look like `{{item.status}}`. |
| `onUploadImage(file)` | Upload an image and return its URL. Without it, users paste image URLs. |
| `savedRows`, `onSaveRow` | Reusable rows (headers, footers). |
| `readOnly` | View-only canvas. |
| `toolbarExtra` | Your own buttons in the top bar. |
| `customBlocks` | Your own block types (see below). |
| `fonts` | Extra fonts for the font pickers: `{ label, value, url? }`. A `url` adds the web font to the email when chosen. |
| `canLock` | Whether this user may lock and unlock rows and blocks (default `true`). When `false`, locked content can't be edited, moved, deleted or dropped into. |
| `knownTags` | Merge tags your send pipeline fills, so the quality check doesn't flag them. |

The ref has `getDesign()`, `setDesign(design)`, `exportHtml(options)`, `undo()` and `redo()`.

**Editor features:** drag and drop from the palette and within the canvas, a Layers tree, copy, cut, paste and duplicate (Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+D), Alt+↑ / Alt+↓ to move, a Check panel that lists problems and jumps to them, image crop and resize before upload, 1 to 4 column layouts, inline rich text with a merge tag menu, a properties panel for every node, undo and redo (Ctrl+Z, Ctrl+Shift+Z), Delete to remove, desktop and mobile views, a preview that renders the real HTML with its size (Gmail clips at 102 KB), an HTML view to copy, a plain-text view, Liquid and Handlebars template views, and light, dark and inverted previews.

**Blocks:** heading, text, image, button, divider, spacer, social icons, menu, video (thumbnail that links out), static table, HTML, countdown timer, data field, and repeating table or list.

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
  toHtml: (v, ctx) => `<div style="border:2px dashed #3b5bdb;padding:16px;text-align:center">
    <b>${ctx.resolve(v.code)}</b><br>${ctx.resolve(v.note)}</div>`,
};
<EmailEditor customBlocks={[promo]} … />
```

When rendering outside the editor, pass the same renderers: `renderEmail(design, { customBlocks: { 'promo-code': promo } })`.

## Countdown timer

Set **Ends at** to a date-time or a date field (`{{item.close_date}}`) and a time zone. Without an image URL, the timer shows the time left when the email is rendered. For a live, ticking timer, point **Timer image URL** at your own GIF endpoint, with placeholders `{end}`, `{bg}`, `{color}`, `{labelColor}`, `{fontSize}` and `{labels}`.
