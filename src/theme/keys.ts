/** Props that hold content, not style. Themes never fill them. */
export const CONTENT_KEYS = new Set([
  'html', 'text', 'href', 'src', 'alt', 'url', 'thumbnail', 'icons', 'items', 'headers', 'rows', 'path', 'renderer', 'format', 'label',
  'prefix', 'suffix', 'fallback', 'source', 'filter', 'sort', 'limit', 'moreText', 'columns', 'totalsLabel', 'emptyText', 'listTemplate',
  'endAt', 'timezone', 'imageUrl', 'labels', 'expiredText', 'kind', 'values', 'level', 'showHeader', 'showTotals', 'showDays', 'showSeconds',
  'layout', 'preheader', 'direction', 'customCss', 'webFonts', 'darkMode', 'backgroundImage', 'width',
]);
export const isContentKey = (k: string) => CONTENT_KEYS.has(k);
/** Body props a theme sets. */
export const BODY_STYLE_KEYS_PUBLIC = ['width', 'backgroundColor', 'contentBackgroundColor', 'fontFamily', 'fontSize', 'textColor', 'linkColor', 'linkUnderline'];
