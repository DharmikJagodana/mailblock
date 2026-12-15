# Configuring the editor

The `config` prop controls what the editor says and shows: its text (for translations), its icons, which blocks and panels appear, and slots where your own UI goes. Every option is optional. Without it, you get the English editor with every block and panel.

```tsx
<EmailEditor
  config={{
    messages: { Undo: 'Rückgängig', Preview: 'Vorschau', Heading: 'Überschrift' },
    icons: { undo: <UndoIcon />, delete: <TrashIcon /> },
    blocks: ['heading', 'text', 'image', 'button', 'custom:promo-code'],
    sidebar: { tabs: ['blocks', 'layers'], defaultTab: 'blocks' },
    inspector: { hiddenSections: ['Visibility'] },
    slots: { inspectorTop: <MyHelpPanel />, toolbarStart: <Logo /> },
  }}
/>
```

Use it together with [`appearance`](/guide/design-system) for the look and [`toolbar`](/guide/editor) for the top bar's controls.

## Text and translations

Text is keyed by its English wording, so a translation is a plain object:

```ts
const de = { Undo: 'Rückgängig', 'Move up': 'Nach oben', '{n} columns': '{n} Spalten' };
<EmailEditor config={{ messages: de }} />
```

- Placeholders look like `{n}`.
- Any text you don't translate stays in English.
- You can also pass `translate: (english) => string | undefined` to look strings up in your own i18n library.
- `EDITOR_MESSAGES` (from `@mailblock/core/editor`) lists every string the editor uses (about 370), so you can hand it to translators.

## Icons

Replace any icon with your own: an SVG component, an icon font glyph or a string. The names are:
- block types: `heading`, `text`, `image`, `button`, `divider`, `spacer`, `social`, `menu`, `video`, `table`, `html`, `field`, `repeater`, `timer`, `custom`
- `undo`, `redo`, `desktop`, `mobile`, `customWidth`, `check`, `preview`
- `drag`, `moveUp`, `moveDown`, `duplicate`, `delete`, `saveRow`, `lock`, `linked`, `group`, `expand`, `collapse`, `data`

`DEFAULT_ICONS` holds the built-in set.

## Blocks

`blocks` lists the blocks the palette offers, in order. Name built-in types directly and your own blocks as `custom:<kind>`. Blocks that are already in a design still render and stay editable.

## Starters

`starters` sets the layouts an empty email offers. Each is `{ id, name, description?, icon?, needsData?, rows: ({ schema, tokenPrefix }) => Row[] }`; build the rows with `createRow` and `createBlock` so every id is new. `DEFAULT_STARTERS` holds the built-in ones, so you can add to them:

```ts
import { DEFAULT_STARTERS } from '@mailblock/core/editor';
import { createBlock, createRow } from '@mailblock/core/schema';

const config = {
  starters: [
    ...DEFAULT_STARTERS,
    { id: 'invoice', name: 'Invoice reminder', needsData: true, rows: () => [createRow([1], [[createBlock('heading', { html: 'Your invoice is due' })]])] },
  ],
};
```

`starters: false` shows only the drag hint, and `slots.emptyCanvas` replaces the whole screen.

## Panels

| Option | What it does |
| --- | --- |
| `sidebar: false` | Hides the left sidebar. |
| `sidebar: { tabs, defaultTab }` | Picks and orders the tabs: `blocks`, `rows`, `layers`. |
| `inspector: false` | Hides the right panel. Your app can still change the design through the ref and the functional API. |
| `inspector: { hiddenSections }` | Hides inspector sections by their English title, e.g. `'Visibility'`, `'Spacing'`, `'Theme style'`. |

## Slots

| Slot | Where it goes |
| --- | --- |
| `toolbarStart` | Left side of the top bar, before undo and redo |
| `sidebarTop`, `sidebarBottom` | Above and below the sidebar's content |
| `inspectorTop`, `inspectorBottom` | Above and below the inspector's sections |
| `emptyCanvas` | Shown instead of the starter screen when the email has no rows |
