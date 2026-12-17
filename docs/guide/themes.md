# Themes

A theme is a versioned JSON file with three layers, stored in your own `ThemeStore` like components:

- **Tokens**: brand values (`color.primary`, `font.heading`, `size.lg`, `space.md`, `radius.md`, `layout.width`). Any style prop can hold a token reference such as `"{color.primary}"` or `"{space.lg} {layout.gutter}"`.
- **Surfaces**: `default`, `muted`, `inverse`, `brand` (or your own). Rows, columns and groups pick one; blocks inside take its text, heading, link and border colours.
- **Element styles**: defaults and named variants per level and block type (`row.hero`, `column.card`, `group.cards`, `button.outline`, `heading.h2`, `text.lead`).

For each style prop the first of these wins: the node's own value, its variant, the surface it sits on (colours), the element default. A value still equal to the builder default counts as "not set", so existing designs keep every value they changed. Themes can `extend` another theme, and `dark.color` tokens become the dark-mode CSS.

```ts
import { publishTheme, tagThemeVersion } from '@mailblock/core/library';
import { setTheme, setThemeOverrides, setVariant, setSurface } from '@mailblock/core/api';
import { renderEmail } from '@mailblock/core/render/node';

await publishTheme(store, 'acme', { extends: { themeId: 'agency-base' }, tokens: { color: { primary: '#5b21b6' } } }, { name: 'Acme' });
await tagThemeVersion(store, 'acme', 'stable', 1);

let d = setTheme(design, { themeId: 'acme', version: 'stable' }).design;
d = setThemeOverrides(d, { overrides: { color: { primary: '#0f766e' } } }).design; // this template only
d = setSurface(d, { id: heroRowId, surface: 'brand' }).design;
d = setVariant(d, { id: buttonId, variant: 'outline' }).design;

const { html, theme } = await renderEmail(d, { themes: store }); // theme = versions used
```

In the editor, Email settings has one **Colours** section: the theme picker and version, then the email's background, content background, text and link colours, plus the theme's primary and accent colours. Each colour says whether it comes from the theme or was changed for this email, with "Use theme colour" to undo a change. A change is saved as a theme override (`design.theme.overrides.color`), so it also reaches the blocks and surfaces that use that colour. Without a theme, the same fields edit the email's own colours. Older designs load as they are: an email-level colour saved before shows as "Changed for this email" until it is changed or reset.

Also: `applyTheme`, `resolveTheme`, `tokenizeDesign` ("convert to theme"), `validateTheme` and `BASE_THEME` from `@mailblock/core/theme`; `loadTheme`, `getThemeAt`, `findThemeUsages` from `@mailblock/core/library`; `useThemes`, `useThemeVersions`, `useResolvedTheme` hooks; registry operations `set_theme`, `set_theme_overrides`, `set_variant`, `set_surface`, `reset_style`, `validate_theme`. Pass `themes={store}` to `<EmailEditor>` for the theme picker, variant and surface pickers and token colour swatches.
