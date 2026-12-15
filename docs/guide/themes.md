# Themes

A theme is a versioned JSON file with three layers, stored in your own `ThemeStore` like components:

- **Tokens**: brand values (`color.primary`, `font.heading`, `size.lg`, `space.md`, `radius.md`, `layout.width`). Any style prop can hold a token reference such as `"{color.primary}"` or `"{space.lg} {layout.gutter}"`.
- **Surfaces**: `default`, `muted`, `inverse`, `brand` (or your own). Rows, columns and groups pick one; blocks inside take its text, heading, link and border colours.
- **Element styles**: defaults and named variants per level and block type (`row.hero`, `column.card`, `group.cards`, `button.outline`, `heading.h2`, `text.lead`).

For each style prop the first of these wins: the node's own value, its variant, the surface it sits on (colours), the element default. A value still equal to the builder default counts as "not set", so existing designs keep every value they changed. Themes can `extend` another theme, and `dark.color` tokens become the dark-mode CSS.

```ts
import { publishTheme, tagThemeVersion } from '@mailblocks/core/library';
import { setTheme, setThemeOverrides, setVariant, setSurface } from '@mailblocks/core/api';
import { renderEmail } from '@mailblocks/core/render/node';

await publishTheme(store, 'acme', { extends: { themeId: 'agency-base' }, tokens: { color: { primary: '#5b21b6' } } }, { name: 'Acme' });
await tagThemeVersion(store, 'acme', 'stable', 1);

let d = setTheme(design, { themeId: 'acme', version: 'stable' }).design;
d = setThemeOverrides(d, { overrides: { color: { primary: '#0f766e' } } }).design; // this template only
d = setSurface(d, { id: heroRowId, surface: 'brand' }).design;
d = setVariant(d, { id: buttonId, variant: 'outline' }).design;

const { html, theme } = await renderEmail(d, { themes: store }); // theme = versions used
```

Also: `applyTheme`, `resolveTheme`, `tokenizeDesign` ("convert to theme"), `validateTheme` and `BASE_THEME` from `@mailblocks/core/theme`; `loadTheme`, `getThemeAt`, `findThemeUsages` from `@mailblocks/core/library`; `useThemes`, `useThemeVersions`, `useResolvedTheme` hooks; registry operations `set_theme`, `set_theme_overrides`, `set_variant`, `set_surface`, `reset_style`, `validate_theme`. Pass `themes={store}` to `<EmailEditor>` for the theme picker, variant and surface pickers and token colour swatches.
