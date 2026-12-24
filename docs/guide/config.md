# Configuring the editor

The `config` prop controls what the editor says and shows: its language and text, its icons, which blocks and panels appear, and slots where your own UI goes. Every option is optional. Without it, you get the English editor with every block and panel.

```tsx
<EmailEditor
  config={{
    locale: 'de',
    icons: { undo: <UndoIcon />, delete: <TrashIcon /> },
    blocks: ['heading', 'text', 'image', 'button', 'custom:promo-code'],
    sidebar: { tabs: ['blocks', 'layers'], defaultTab: 'blocks' },
    inspector: { hiddenSections: ['Visibility'] },
    slots: { inspectorTop: <MyHelpPanel />, toolbarStart: <Logo /> },
  }}
/>
```

Use it together with [`appearance`](/guide/design-system) for the look and [`toolbar`](/guide/editor) for the top bar's controls.

## Editor language and direction

Without a `locale`, the editor opens in the browser's language: the first of the user's browser languages it has a translation for (built in or one of your `locales`), else English. An Arabic or Hebrew browser also gets the right-to-left interface, and the editor follows the browser if its language changes. `EmailPreview` does the same when used on its own. Pass `locale: 'en'` to always show English.

Set `locale` to choose the language yourself, for example from your user's profile. The editor ships with Arabic, German, French, Hebrew and Spanish, and loads only the one you pick:

```tsx
<EmailEditor config={{ locale: 'ar-AE' }} />
```

- The lookup goes from the full locale to its language to English: `de-CH` uses the German pack, `pt-BR` with no Portuguese pack stays English.
- Right-to-left languages (Arabic, Hebrew, Persian, Urdu and others) flip the editor: panels swap sides, and arrows and switches mirror. Set `dir: 'rtl'` or `'ltr'` to override.
- The email itself is not flipped. It keeps its own language and direction, set in the email settings.
- `locale` only changes the editor's own text. Dates and numbers in the email follow the [reader's locale](/guide/formats).

## Adding a language

A translation is a plain object keyed by the English text, one per language. Pass it under `locales`:

```ts
import { EDITOR_MESSAGES } from '@mailblock/core/editor';

const pt = { Undo: 'Desfazer', 'Move up': 'Mover para cima', '{n} columns': '{n} colunas' };
<EmailEditor config={{ locale: 'pt-BR', locales: { pt } }} />
```

- `EDITOR_MESSAGES` lists every string the editor uses (about 625), so you can hand it to translators. Placeholders such as `{n}` must stay as they are.
- Any text you don't translate stays in English.
- Your `locales` win over the built-in packs, so you can also fix a single word in German with `locales: { de: { Layers: 'Struktur' } }`.
- `messages` overrides single strings whatever the language, and `translate: (english) => string | undefined` lets you look strings up in your own i18n library. The order is `messages`, then `translate`, then the language pack, then English.
- Under the hood this uses [i18next](https://www.i18next.com/). `createEditorI18n(locale, locales)` gives you the same instance if you want to share it.

To add a pack to the package itself, copy `src/editor/locales/ar.ts`, translate the values, and add it to `BUILT_IN_LOCALES` in `src/editor/i18n.ts`. A test fails if any string is missing or a placeholder is lost.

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
| `sidebar: false` | Hides the panel's Content, Rows and Layers tabs. |
| `sidebar: { tabs, defaultTab }` | Picks and orders the tabs: `blocks` (shown as Content), `rows`, `layers`. |
| `inspector: false` | Hides the settings: the Body tab, and the panel for a selected block. Your app can still change the design through the ref and the functional API. |
| `inspector: { hiddenSections }` | Hides inspector sections by their English title, e.g. `'Visibility'`, `'Spacing'`, `'Theme style'`, `'Colours'`, `'Repeat for each…'`. Earlier titles still work: `'Theme'` hides only the theme picker, and `'Repeat row for each item'`, `'Repeating group'` and `'Repeat for each item'` hide **Repeat for each…**. |
| `inspector: { fields }` | Sets how each field looks, by its English label. See [Field options](#field-options). |

## Field options

`inspector.fields` changes single fields without replacing the inspector. Name a field by its English label, the same name it shows in an English editor. Anything you leave out keeps the built-in default.

```ts
config={{
  inspector: {
    fields: {
      Subject: { maxChars: 50 },             // count against 50, not 60
      Preheader: { rows: 3 },                // show three lines before scrolling
      'Alt text': { expandable: false },     // no large editor
      'Text direction': { hidden: true },    // hide one field
      Language: { label: 'Locale', hint: false },
    },
  },
}}
```

| Option | What it does |
| --- | --- |
| `hidden` | Hides the field. |
| `label` | Shows another label (English, translated like the rest of the editor). |
| `hint` | Replaces the hint under the field, or `false` for none. |
| `rows` | Lines a one-line text field shows before it scrolls. Above 1 the text wraps; the value stays one line. |
| `expandable` | Offers a large editor: the expand button, or Ctrl/Cmd+Shift+E in the field. |
| `maxChars` | A recommended length. The field counts characters and says when it is over. Merge tags count as their sample value, or their label. |
| `preview: 'inbox'` | The large editor shows subject and preheader together with a desktop and phone inbox preview. |

Built in: `Subject` (2 rows, 60 characters, inbox preview), `Preheader` (2 rows, 100 characters, inbox preview) and `Alt text` (2 rows, large editor). `rows`, `expandable` and `maxChars` apply to text fields that take merge tags; `hidden`, `label` and `hint` apply to every field. `DEFAULT_FIELDS` exports the defaults.

## Slots

| Slot | Where it goes |
| --- | --- |
| `toolbarStart` | Left side of the top bar, before undo and redo |
| `sidebarTop`, `sidebarBottom` | Above and below what the Content, Rows and Layers tabs show |
| `inspectorTop`, `inspectorBottom` | Above and below the inspector's sections |
| `emptyCanvas` | Shown instead of the starter screen when the email has no rows |
