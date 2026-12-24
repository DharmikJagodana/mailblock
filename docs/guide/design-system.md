# Styling the editor

The editor's own look (panels, buttons, canvas outlines and so on) comes from one design system: a set of **design tokens**, exposed as CSS custom properties named `--mb-*`. The stylesheet only reads tokens, so changing tokens restyles the whole editor. No class needs overriding.

These tokens style the editor. The email's look comes from [email themes](/guide/themes).

## Three ways to theme

**1. The `appearance` prop**

```tsx
<EmailEditor
  appearance={{
    theme: 'dark',              // 'light' (default) | 'dark' | 'system' | your own name
    density: 'compact',         // 'comfortable' (default) | 'compact'
    tokens: {                   // any token, typed
      color: { accent: '#e11d48', accentHover: '#be123c', accentSoft: '#ffe4e6' },
      radius: { md: '2px', lg: '4px' },
      font: { family: 'Inter, sans-serif' },
    },
  }}
/>
```

**2. CSS only (self-hosted)**

Set variables on `.mb-editor`, or on a theme name of your own:

```css
.mb-editor[data-mb-theme="acme"] {
  --mb-color-accent: #0f766e;
  --mb-color-accent-hover: #115e59;
  --mb-color-accent-soft: #ccfbf1;
  --mb-radius-md: 0;
}
```

```tsx
<EmailEditor appearance={{ theme: 'acme' }} />
```

The editor's styles sit in cascade layers (`mb.tokens`, `mb.base`, `mb.components`). Any unlayered CSS in your app beats them without `!important`.

**3. Generate a stylesheet from code**

```ts
import { mergeTokens, lightTokens, tokensToCss } from '@mailblock/core/editor';

const acme = mergeTokens(lightTokens, { color: { accent: '#0f766e' } });
const css = tokensToCss(acme, '.mb-editor[data-mb-theme="acme"]');
```

## Tokens

| Group | Tokens | Variable example |
| --- | --- | --- |
| `color` | `bg`, `surface`, `surfaceRaised`, `surfaceSunken`, `surfaceHover`, `border`, `borderStrong`, `borderInput`, `text`, `textMuted`, `textLabel`, `textSubtle`, `accent`, `accentHover`, `accentSoft`, `accentText`, `onAccent`, `onAccentHover`, `focus`, `data`, `dataSoft`, `dataText`, `danger`, `dangerSoft`, `dangerText`, `warning`, `warningSoft`, `warningText`, `component`, `componentSoft`, `componentText`, `outlineHover`, `outlineColumn`, `outlineColumnSelected`, `outlineBody`, `inverse`, `badge`, `overlay`, `checker` | `--mb-color-accent-soft` |
| `font` | `family`, `mono`, `size.xs…xl` (11, 12, 13, 14, 16, 18px), `weight.regular…bold` (400, 500, 600, 600), `lineHeight` | `--mb-font-size-md` |
| `radius` | `xs`, `sm`, `md`, `lg`, `xl`, `full` | `--mb-radius-md` |
| `space` | `1` (4px) to `10` (40px) | `--mb-space-4` |
| `shadow` | `sm`, `md`, `lg`, `xl` | `--mb-shadow-lg` |
| `layout` | `inspectorWidth` (the side panel), `railWidth` (its rail of tabs), `topbarHeight` | `--mb-layout-inspector-width` |
| `control` | `height` (36px), `paddingX`, `paddingY` | `--mb-control-height` |
| `motion` | `fast`, `base`, `slow` | `--mb-motion-base` |

What some colours mean:
- `data` is used for data-bound blocks, repeating groups and merge tags.
- `accentText` and `dataText` are the accent and data colours used as text on panels. In light they follow `accent` and `data`; in dark they are lighter, so text stays at WCAG AA contrast while filled buttons keep white text.
- `borderInput` is the edge of inputs, selects and toggles. Keep it at 3:1 or more against `surfaceRaised` so fields stay visible (WCAG 1.4.11); `border` is for dividers and can be lighter.
- `component` is used for linked central components.
- The `outline*` colours are the canvas selection and hover outlines.

`lightTokens`, `darkTokens` and `compactOverrides` are exported with their full values.

## Icons

The editor ships its own set of small SVG icons, drawn on a 24px grid in `currentColor`, so they follow the text colour around them. Swap any of them through `config.icons` (see [Configuring the editor](./config.md)). The defaults are exported as `DEFAULT_ICONS`.

## Responsive layout

The editor adapts to its own width, not the window's, so it works inside any host layout (a split view, a modal, a narrow side panel). It uses a CSS container query on `.mb-editor`.

| Editor width | Layout |
| --- | --- |
| Any width | One side panel at the end, with a rail of tabs: **Content**, **Rows**, **Layers** and **Body** (the email's own settings). The settings of a selected block, row or column take the panel's place, with Delete, Duplicate and Close at the top. The plus under a selected block opens **Content**, to add the next block below it. The round handle on the panel's edge folds it away and leaves the rail. The top bar sits above the email and drops labels, then moves tools into **More**, as its own width shrinks |
| 1240px or less | Narrower panel |
| 960px or less | The open panel lies over the email instead of squeezing it. Dragging a block out of it folds it away until the drop |
| 720px or less | The email takes the full width. The tabs lie along the bottom, and the panel opens as a sheet above them with the same content. A selected block turns the tabs into a strip: close, add a block below, and one chip per group of settings. Text formatting gets its own line above it. Adding a block closes the sheet. Picking **Desktop** shows the email at its full width, scrolled sideways |

The editor is built for 300px and up; `e2e/widths.spec.ts` checks it from 300 to 1500px.

Text in the interface uses only the font, sizes and weights of these tokens; `e2e/typography.spec.ts` checks it. In a right-to-left interface the whole editor mirrors, while the email on the canvas keeps its own direction.

On touch screens controls grow to 44px so they are easier to tap. Animations are turned off when the system asks for reduced motion.

## Your own UI in the same style

Add `mb-scope` to any element outside the editor, such as your own modal, to give it the editor's tokens. Then the editor's classes (`mb-btn`, `mb-input`, `mb-segmented`, `mb-toggle`) work there too.
