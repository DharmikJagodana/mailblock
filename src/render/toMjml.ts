/**
 * Design JSON (+ optional item data) → MJML markup.
 *
 * Without data, merge tags stay as {{tokens}} and field blocks emit an
 * {{item.<fieldId>}} token (prefix configurable), so a send pipeline that does
 * its own token swap can still fill them in.
 * With data, every token, field, repeater and condition is resolved here.
 */
import { escapeHtml, formatValue, safeUrl } from '../data/format';
import {
  childScope,
  evalCondition,
  formatContext,
  repeatItems,
  replaceTokens,
  replaceTokensText,
  resolvePath,
  rootScope,
  Scope,
} from '../data/scope';
import type { RenderData } from '../data/types';
import { withEmailFormats, withRecipient } from '../data/locale';
import type {
  Block,
  BodyProps,
  Border,
  ButtonProps,
  Column,
  EmailDesign,
  FieldProps,
  RepeaterColumn,
  RepeaterProps,
  RepeatSpec,
  Row,
  TableStyle,
} from '../schema/types';
import { sanitizeRichText, stripDangerous } from './sanitize';
import { rowRuns, RowRun } from '../schema/ops';
import { isolateLtr } from '../data/scope';
import { localTimerLabels, parseEnd, remaining, timerHtml, timerImageUrl } from './timer';
import { conditionTags, endLoop, loopTags, newTemplateState, out, TemplateLanguage, TemplateState, tplTokens, tplVar } from './template';

/** The characters of an HTML string outside its tags, for telling which script a value is in (not for output). */
function textOutsideTags(html: string): string {
  let out = '';
  let inTag = false;
  for (const ch of html) {
    if (ch === '<') inTag = true;
    else if (ch === '>') inTag = false;
    else if (!inTag) out += ch;
  }
  return out;
}

/** The end time as words in the email's language, for the timer image's alt text. */
function endLabel(end: Date, lang: string | undefined, timeZone: string | undefined): string {
  try {
    return new Intl.DateTimeFormat(lang || 'en', { dateStyle: 'long', timeStyle: 'short', ...(timeZone ? { timeZone } : { timeZone: 'UTC' }) }).format(end);
  } catch {
    return end.toUTCString();
  }
}

/** Template-language state for the render in progress (toMjml is synchronous). */
let TPL: TemplateState | null = null;
/** True while rendering a right-to-left email: left-to-right values get set apart. */
let RTL = false;

/** Merge tags in plain text: resolved with data, rewritten in template mode, else left as they are. */
function rText(s: string, scope: Scope | null): string {
  if (scope) return replaceTokensText(s, scope);
  return TPL ? tplTokens(TPL, s) : s;
}

/** Wrap rendered MJML in template tags (raw blocks MJML passes through). */
function wrapTags(inner: string, tags: [string, string] | null): string {
  if (!tags || !inner) return inner;
  return `<mj-raw>${tags[0]}</mj-raw>\n${inner}\n<mj-raw>${tags[1]}</mj-raw>`;
}

export interface ToMjmlOptions {
  /** Item data. Omit to keep {{tokens}} in the output. */
  data?: RenderData | null;
  /** Prefix field blocks use for their token when there is no data. Default "item". */
  tokenPrefix?: string;
  /** Title tag (inbox tab title). */
  title?: string;
  /** Base URL for social icons; defaults to MJML's hosted icons. */
  socialIconBase?: string;
  /** Wrap every block in a data attribute (editor preview click-to-select). */
  annotate?: boolean;
  /** Renderers for custom block kinds registered through the plugin API. */
  customBlocks?: Record<string, CustomBlockRenderer>;
  /**
   * Write Liquid or Handlebars tags (loops, conditions, variables) instead of
   * resolving data. Ignored when `data` is given. Fill with toTemplateData().
   */
  templateLanguage?: TemplateLanguage;
  /** "Now" for countdown timers without an image endpoint. Default: the moment of rendering. */
  now?: Date;
  /** Language of the email (html lang), e.g. "en", "de-CH". Default: the design's body.lang, then the data's locale, else "en". Screen readers use it. */
  lang?: string;
}

export interface CustomBlockContext {
  /** Replace merge tags in a string (plain text, escaped for HTML). */
  resolve: (text: string) => string;
  /** Replace merge tags in an attribute value such as a URL. */
  resolveUrl: (url: string) => string;
  data: RenderData | null;
}

/** How a custom block turns its values into email HTML (inside an mj-text) or raw MJML. */
export interface CustomBlockRenderer {
  toHtml?: (values: Record<string, any>, ctx: CustomBlockContext) => string;
  toMjml?: (values: Record<string, any>, ctx: CustomBlockContext) => string;
}

export interface ToMjmlResult {
  mjml: string;
  warnings: string[];
}

const attr = (name: string, value: unknown) =>
  value === undefined || value === null || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

const px = (n: number | undefined | null) => (n || n === 0 ? `${n}px` : '');

function borderCss(b: Border | null | undefined): string {
  return b && b.width > 0 ? `${b.width}px ${b.style} ${b.color}` : '';
}

interface Ctx {
  design: EmailDesign;
  body: BodyProps;
  scope: Scope | null;
  opts: ToMjmlOptions;
  warnings: string[];
  /** Inner width in px of the column being rendered (for Outlook's fixed-size VML buttons). */
  colPx?: number;
}

const localData = (data: RenderData, body: EmailDesign['body']) => withEmailFormats(withRecipient(data, null), body);

export function toMjml(design: EmailDesign, opts: ToMjmlOptions = {}): ToMjmlResult {
  const body = design.body;
  // Recipient and email format settings fill the data's locale, time zone and formats.
  if (opts.data) opts = { ...opts, data: localData(opts.data, body) };
  const ctx: Ctx = {
    design,
    body,
    scope: opts.data ? rootScope(opts.data) : null,
    opts,
    warnings: [],
  };
  TPL = !ctx.scope && opts.templateLanguage ? newTemplateState(opts.templateLanguage, ['item'], Object.keys(design.meta?.globals ?? {})) : null;
  let rows: string;
  let preheader: string;
  let title = opts.title ?? '';
  RTL = body.direction === 'rtl';
  try {
    rows = rowRuns(design).map((run) => renderRun(run, ctx)).join('\n');
    preheader = rText(body.preheader || '', ctx.scope);
    // The subject is the page title (a browser tab, a webmail "view in browser" page, screen readers).
    if (!title && typeof design.meta?.subject === 'string') title = rText(design.meta.subject, ctx.scope);
    if (TPL) ctx.warnings.push(...Array.from(new Set(TPL.warnings)));
  } finally {
    TPL = null;
    RTL = false;
  }
  const linkDecoration = body.linkUnderline ? 'underline' : 'none';
  const head = `<mj-head>
    ${title ? `<mj-title>${escapeHtml(title)}</mj-title>` : ''}
    ${preheader ? `<mj-preview>${escapeHtml(preheader)}${PREHEADER_FILLER}</mj-preview>` : ''}
    <mj-breakpoint width="480px" />
    <mj-raw><meta name="x-apple-disable-message-reformatting"><meta name="format-detection" content="telephone=no, date=no, address=no, email=no, url=no"></mj-raw>
    ${fontTags(body)}${body.darkMode ? '<mj-raw><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"></mj-raw>' : ''}
    <mj-attributes>
      <mj-all font-family="${escapeHtml(body.fontFamily)}" />
      <mj-text font-size="${body.fontSize}px" color="${escapeHtml(body.textColor)}" line-height="1.5" padding="10px"${body.direction === 'rtl' ? ' align="right"' : ''} />
      <mj-section padding="0px"${body.direction === 'rtl' ? ' direction="rtl"' : ''} />
      <mj-column padding="0px"${body.direction === 'rtl' ? ' direction="rtl"' : ''} />${body.direction === 'rtl' ? '\n      <mj-group direction="rtl" />\n      <mj-wrapper direction="rtl" />' : ''}
      <mj-table font-size="${body.fontSize}px" color="${escapeHtml(body.textColor)}" />
    </mj-attributes>
    <mj-style>
      a { color: ${escapeHtml(body.linkColor)}; text-decoration: ${linkDecoration}; }
      p { margin: 0; }
      h1, h2, h3, h4 { margin: 0; }
      a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important; font-size: inherit !important; font-family: inherit !important; font-weight: inherit !important; line-height: inherit !important; }
      .eb-hide-desktop { display: none; mso-hide: all; max-height: 0; overflow: hidden; }
      .eb-dk { max-height: none !important; }
      @media only screen and (max-width: 480px) {
        .eb-hide-mobile { display: none !important; max-height: 0 !important; overflow: hidden !important; }
        .eb-hide-desktop { display: block !important; max-height: none !important; overflow: visible !important; }
        td.eb-hide-mobile, th.eb-hide-mobile { display: none !important; }
        .eb-tbl td, .eb-tbl th { padding-left: 4px !important; padding-right: 4px !important; }
        td.eb-tbl { padding-left: 0 !important; padding-right: 0 !important; }
        .eb-tbl td span, .eb-tbl th span { white-space: normal !important; }
        td.eb-timer-u { padding-left: 2px !important; padding-right: 2px !important; }
        td.eb-timer-l { font-size: 11px !important; letter-spacing: 0 !important; }
      }
      ${darkCss(body)}
      ${stripDangerous(body.customCss || '').replace(/<\/?[^>]+>/g, '')}
    </mj-style>
  </mj-head>`;
  const lang = safeLang(opts.lang ?? (body.lang?.trim() || undefined) ?? opts.data?.locale ?? 'en');
  const mjml = `<mjml lang="${lang}" dir="${body.direction === 'rtl' ? 'rtl' : 'ltr'}">
  ${head}
  <mj-body width="${body.width}px" background-color="${escapeHtml(body.backgroundColor)}" css-class="eb-body">
${rows}
  </mj-body>
</mjml>`;
  return { mjml, warnings: ctx.warnings };
}

/**
 * Invisible characters after the preheader so inbox previews don't pull in
 * the first lines of the body after it.
 */
const PREHEADER_FILLER = '&#847;&zwnj;&nbsp;'.repeat(60);

/** A BCP 47 language tag, or "en" when the value isn't one. */
export function safeLang(v: string): string {
  const t = String(v || '').trim().replace('_', '-');
  return /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/.test(t) ? t : 'en';
}

function fontTags(body: BodyProps): string {
  return (body.webFonts ?? [])
    .filter((f) => f.name && safeUrl(f.url))
    .map((f) => `<mj-font name="${escapeHtml(f.name)}" href="${escapeHtml(safeUrl(f.url))}" />`)
    .join('');
}

/** Dark mode overrides for clients that honour prefers-color-scheme, plus Outlook's [data-ogsc] hooks. */
export function darkCss(body: BodyProps): string {
  const d = body.darkMode;
  if (!d) return '';
  const raised = mixHex(d.contentBackgroundColor, '#ffffff', 0.06);
  const muted = mixHex(d.textColor, d.contentBackgroundColor, 0.25);
  const rules = (pre: string) => `
      ${pre}.eb-body, ${pre}.eb-body > div { background-color: ${d.backgroundColor} !important; }
      ${pre}.eb-c, ${pre}.eb-c > table { background: ${d.contentBackgroundColor} !important; background-color: ${d.contentBackgroundColor} !important; }
      ${pre}.eb-c2, ${pre}.eb-c2 > table { background: ${raised} !important; background-color: ${raised} !important; }
      ${pre}.eb-w2, ${pre}.eb-w2 > table { background: ${d.backgroundColor} !important; background-color: ${d.backgroundColor} !important; }
      ${pre}.eb-t div:not([style*="background"]), ${pre}.eb-t p, ${pre}.eb-t li, ${pre}.eb-t td:not([style*="background"]), ${pre}.eb-t th:not([style*="background"]), ${pre}.eb-t h1, ${pre}.eb-t h2, ${pre}.eb-t h3, ${pre}.eb-t h4, ${pre}.eb-t span:not([style*="background"]) { color: ${d.textColor} !important; }
      ${pre}.eb-t a { color: ${d.linkColor} !important; }
      ${pre}.eb-tbl td, ${pre}.eb-tbl th { color: ${d.textColor} !important; border-color: rgba(255,255,255,.14) !important; }
      ${pre}.eb-tbl div, ${pre}.eb-tbl li, ${pre}.eb-tbl p { color: ${d.textColor} !important; }
      ${pre}.eb-m div, ${pre}.eb-m p, ${pre}.eb-m li, ${pre}.eb-m span:not([style*="background"]) { color: ${muted} !important; }
      ${pre}.eb-m a { color: ${d.linkColor} !important; }
      ${pre}.eb-tbl tr[style*="background"], ${pre}.eb-tbl td[style*="background"], ${pre}.eb-tbl th[style*="background"] { background: ${d.contentBackgroundColor} !important; background-color: ${d.contentBackgroundColor} !important; }
      ${pre}.eb-tbl a { color: ${d.linkColor} !important; }
      ${pre}td.eb-k, ${pre}.eb-k > table, ${pre}.eb-k > table > tbody > tr > td { background: ${raised} !important; background-color: ${raised} !important; }`;
  return `:root { color-scheme: light dark; supported-color-schemes: light dark; }
      @media (prefers-color-scheme: dark) {${rules('')}
        body { background-color: ${d.backgroundColor} !important; }
      }${rules('[data-ogsc] ')}`;
}

const rgbOf = (c: string): [number, number, number] | null => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, (x) => x + x) : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
};

/** A light colour (a pale card or band) that dark mode should darken. */
/** WCAG contrast ratio of two hex colours; 21 when either can't be read, so nothing is faded by mistake. */
function contrastOf(a: string, b: string): number {
  const lum = (c: string) => {
    const rgb = rgbOf(c);
    if (!rgb) return null;
    const [r, g, bl] = rgb.map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const x = lum(a);
  const y = lum(b);
  if (x === null || y === null) return 21;
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function isLightColor(c: string): boolean {
  const rgb = rgbOf(c);
  if (!rgb) return false;
  const [r, g, b] = rgb.map((v) => v / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6;
}

/** A dark grey (little colour, not light): muted text that needs a lighter grey on dark backgrounds. */
function isDarkNeutral(c: string): boolean {
  const rgb = rgbOf(c);
  if (!rgb) return false;
  return Math.max(...rgb) - Math.min(...rgb) < 48 && !isLightColor(c) && rgb.reduce((a, v) => a + v, 0) / 3 < 160;
}

/** Blend two hex colours (amount of b, 0 to 1). */
function mixHex(a: string, b: string, amount: number): string {
  const x = rgbOf(a);
  const y = rgbOf(b);
  if (!x || !y) return a;
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * amount).toString(16).padStart(2, '0')).join('')}`;
}

/** Class for a theme surface; the theme's CSS sets link and dark-mode colours on it. */
function surfaceClass(surface: string | null | undefined): string {
  return surface ? `eb-s-${surface.replace(/[^\w-]/g, '')}` : '';
}

function hideClass(hideOn: string | null | undefined): string {
  // eb-dk marks desktop-only content; finalizeHtml also hides it with inline styles for apps that drop <style>.
  return hideOn === 'mobile' ? 'eb-hide-mobile eb-dk' : hideOn === 'desktop' ? 'eb-hide-desktop' : '';
}

function renderRun(run: RowRun, ctx: Ctx): string {
  const scope = ctx.scope;
  const group = run.group ? ctx.design.groups?.[run.group] : null;
  if (!group) return run.rows.map((r) => renderRow(r, ctx, scope)).join('\n');
  if (TPL) {
    const cond = conditionTags(TPL, group.condition);
    if (!group.repeat) return wrapTags(run.rows.map((r) => renderRow(withGroupHide(r, group.hideOn), ctx, null)).join('\n'), cond);
    const loop = loopTags(TPL, group.repeat);
    const body = run.rows.map((r) => renderRow(withGroupHide(r, group.hideOn), ctx, null)).join('\n');
    endLoop(TPL);
    return wrapTags(wrapTags(body, loop), cond);
  }
  if (scope && !evalCondition(scope, group.condition)) return '';
  const once = (s: Scope | null) => run.rows.map((r) => renderRow(withGroupHide(r, group.hideOn), ctx, s)).join('\n');
  if (!group.repeat || !scope) return once(scope);
  const { items, total } = repeatItems(scope, group.repeat);
  const gap = group.gap > 0 ? `<mj-section padding="0px"><mj-column><mj-spacer height="${group.gap}px" /></mj-column></mj-section>` : '';
  const parts = items.map((it, i) => once(childScope(scope, it, i)));
  const more = moreLine(ctx, group.repeat.moreText, total - items.length);
  if (more) parts.push(more);
  return parts.join(`\n${gap}\n`);
}

/** The "and {{count}} more" line under a cut repeat, shared by repeated rows and groups. */
function moreLine(ctx: Ctx, text: string, more: number): string {
  if (more <= 0 || !text) return '';
  return `<mj-section padding="0px"${attr('background-color', ctx.body.contentBackgroundColor)} css-class="eb-c"><mj-column><mj-text align="center" color="#6b7280" font-size="12px" css-class="eb-m">${escapeHtml(
    text.replace(/\{\{\s*count\s*\}\}/g, String(more))
  )}</mj-text></mj-column></mj-section>`;
}

function withGroupHide(row: Row, hideOn: Row['hideOn']): Row {
  return hideOn && !row.hideOn ? { ...row, hideOn } : row;
}

function renderRow(row: Row, ctx: Ctx, scope: Scope | null): string {
  if (row.component) {
    ctx.warnings.push(`Linked component "${row.component.componentId}" was not resolved and is left out. Pass the components option to render it.`);
    return '';
  }
  if (TPL && !scope) {
    const cond = conditionTags(TPL, row.condition);
    if (!row.repeat) return wrapTags(renderRowOnce(row, ctx, null), cond);
    const loop = loopTags(TPL, row.repeat);
    const body = renderRowOnce(row, ctx, null);
    endLoop(TPL);
    return wrapTags(wrapTags(body, loop), cond);
  }
  if (scope && !evalCondition(scope, row.condition)) return '';
  if (row.repeat && scope) {
    const { items, total } = repeatItems(scope, row.repeat);
    const parts = items.map((it, i) => renderRowOnce(row, ctx, childScope(scope, it, i)));
    const more = moreLine(ctx, row.repeat.moreText, total - items.length);
    return (more ? [...parts, more] : parts).join('\n');
  }
  return renderRowOnce(row, ctx, scope);
}

function renderRowOnce(row: Row, ctx: Ctx, scope: Scope | null): string {
  const p = row.props;
  const sum = row.cells.reduce((a, b) => a + b, 0) || 1;
  const rowInner = ctx.body.width - padSides(p.padding)[1] - padSides(p.padding)[3];
  const cols = row.columns
    .map((c, i) => renderColumn(c, (row.cells[i] / sum) * 100, ctx, scope, rowInner))
    .join('\n');
  const inner = p.stackOnMobile === false ? `<mj-group>${cols}</mj-group>` : cols;
  // A row with its own light colour (a card, a footer band) gets a raised dark surface in dark mode, so its light text stays readable.
  const lightCard = !!p.contentBackgroundColor && !p.backgroundImage && isLightColor(p.contentBackgroundColor);
  const classes = [hideClass(row.hideOn), ctx.opts.annotate ? `eb-row-${row.id}` : '', !p.contentBackgroundColor ? 'eb-c' : lightCard ? 'eb-c2' : '', surfaceClass(row.surface)].filter(Boolean).join(' ');
  const sectionBg = p.contentBackgroundColor || ctx.body.contentBackgroundColor;
  const section = `<mj-section${attr('background-color', sectionBg)}${attr('padding', p.padding)}${attr(
    'background-url',
    safeUrl(p.backgroundImage)
  )}${p.backgroundImage ? ' background-size="cover" background-repeat="no-repeat"' : ''}${attr(
    'border-radius',
    p.borderRadius ? px(p.borderRadius) : ''
  )}${attr('css-class', classes)}${p.fullWidth && !p.backgroundColor ? ' full-width="full-width"' : ''}>
${inner}
</mj-section>`;
  if (p.backgroundColor) {
    // Outer colour band: a full-width wrapper around the content section.
    return notInOutlook(`<mj-wrapper full-width="full-width" padding="0px"${attr('background-color', p.backgroundColor)}${isLightColor(p.backgroundColor) ? ' css-class="eb-w2"' : ''}>${section}</mj-wrapper>`, row.hideOn);
  }
  return notInOutlook(section, row.hideOn);
}

function renderColumn(col: Column, widthPct: number, ctx: Ctx, scope: Scope | null, rowInner = ctx.body.width): string {
  const p = col.props;
  const pad = padSides(p.padding);
  ctx.colPx = Math.max(40, (rowInner * widthPct) / 100 - pad[1] - pad[3] - 2 * (p.border?.width ?? 0));
  const blocks = col.blocks.map((b) => renderBlock(b, ctx, scope)).join('\n');
  return `<mj-column width="${+widthPct.toFixed(4)}%"${attr('background-color', p.backgroundColor)}${attr(
    'padding',
    p.padding
  )}${attr('border', borderCss(p.border))}${attr('border-radius', p.borderRadius ? px(p.borderRadius) : '')}${attr(
    'vertical-align',
    p.verticalAlign
  )}${attr('css-class', [surfaceClass(col.surface), isLightColor(p.backgroundColor) ? 'eb-k' : ''].filter(Boolean).join(' '))}>
${blocks || '<mj-spacer height="1px" />'}
</mj-column>`;
}

function commonAttrs(b: Block, ctx: Ctx): string {
  const usesBodyText = ['text', 'heading', 'menu', 'field', 'html', 'table', 'repeater', 'timer', 'custom'].includes(b.type) && !(b.props as { color?: string }).color;
  // Grey text someone picked (a muted footer) turns a lighter grey in dark mode instead of staying dark on dark.
  const own = (b.props as { color?: string }).color;
  const mutedText = !usesBodyText && !!own && isDarkNeutral(own);
  // A light box someone coloured (a note, a card) turns into a raised dark box in dark mode, so its light text stays readable.
  const lightBox = isLightColor((b.props as { backgroundColor?: string }).backgroundColor ?? '');
  const classes = [hideClass(b.hideOn), ctx.opts.annotate ? `eb-block-${b.id}` : '', usesBodyText ? 'eb-t' : '', mutedText ? 'eb-m' : '', b.type === 'table' || b.type === 'repeater' ? 'eb-tbl' : '', lightBox ? 'eb-k' : ''].filter(Boolean).join(' ');
  const p = b.props as { padding?: string; backgroundColor?: string };
  return `${attr('padding', p.padding)}${attr('container-background-color', p.backgroundColor)}${attr('css-class', classes)}`;
}

function textAttrs(p: { fontFamily?: string; fontSize?: number; color?: string; lineHeight?: number; letterSpacing?: number; align?: string }) {
  return `${attr('font-family', p.fontFamily)}${attr('font-size', px(p.fontSize))}${attr('color', p.color)}${attr(
    'line-height',
    p.lineHeight ? String(p.lineHeight) : ''
  )}${attr('letter-spacing', p.letterSpacing ? px(p.letterSpacing) : '')}${attr('align', p.align)}`;
}

/** Resolve tokens inside user HTML: attributes (href/src) get raw text, content gets escaped text. */
function resolveHtml(html: string, scope: Scope | null): string {
  if (!scope) return TPL ? tplTokens(TPL, html) : html;
  // Attributes first (href="{{item.url}}"), then the rest.
  const withAttrs = html.replace(/(\s(?:href|src|alt|title)\s*=\s*")([^"]*)(")/gi, (_m, a, v, z) =>
    `${a}${replaceTokens(v, scope, { inAttribute: true })}${z}`
  );
  return replaceTokens(withAttrs, scope, { isolate: RTL });
}

function resolveUrl(url: string, scope: Scope | null): string {
  const resolved = rText(url, scope);
  return safeUrl(resolved);
}

/** Mobile-only content stays out of Outlook for Windows entirely: it can't hide nested tables with CSS. */
function notInOutlook(mjml: string, hideOn: string | null | undefined): string {
  return hideOn === 'desktop' && mjml ? `<mj-raw><!--[if !mso]><!--></mj-raw>${mjml}<mj-raw><!--<![endif]--></mj-raw>` : mjml;
}

function renderBlock(b: Block, ctx: Ctx, scope: Scope | null): string {
  return notInOutlook(renderBlockOnce(b, ctx, scope), b.hideOn);
}

function renderBlockOnce(b: Block, ctx: Ctx, scope: Scope | null): string {
  if (TPL && !scope && b.condition?.rules?.length) {
    const tags = conditionTags(TPL, b.condition);
    return wrapTags(renderBlockOnce({ ...b, condition: null } as Block, ctx, null), tags);
  }
  if (scope && !evalCondition(scope, b.condition)) return '';
  const c = commonAttrs(b, ctx);
  switch (b.type) {
    case 'text': {
      const html = resolveHtml(sanitizeRichText(b.props.html), scope);
      return `<mj-text${c}${textAttrs(b.props)}>${html}</mj-text>`;
    }
    case 'heading': {
      const p = b.props;
      const html = resolveHtml(sanitizeRichText(p.html), scope);
      // Font and colour on the heading itself: Outlook for Windows doesn't reliably pass them down from the cell.
      const style = `margin:0;font-family:${escapeHtml(p.fontFamily || ctx.body.fontFamily)};font-size:${p.fontSize}px;font-weight:${p.fontWeight};line-height:${p.lineHeight};color:${escapeHtml(p.color || ctx.body.textColor)};`;
      return `<mj-text${c}${textAttrs(p)}><h${p.level} style="${style}">${html}</h${p.level}></mj-text>`;
    }
    case 'image': {
      const p = b.props;
      const src = resolveUrl(p.src, scope);
      if (!src) return `<mj-text${c} align="center" color="#6b7280">[image]</mj-text>`;
      return `<mj-image${c}${attr('src', src)} alt="${p.decorative ? '' : escapeHtml(rText(p.alt, scope))}"${attr(
        'href',
        resolveUrl(p.href, scope)
      )}${attr('width', p.width ? px(p.width) : '')}${attr('align', p.align)}${attr(
        'border-radius',
        p.borderRadius ? px(p.borderRadius) : ''
      )} />`;
    }
    case 'button': {
      const p = b.props;
      const label = escapeHtml(rText(p.text, scope));
      const link = resolveUrl(p.href, scope) || '#';
      const mjButton = `<mj-button${c}${attr('href', link)}${attr('background-color', p.buttonColor)}${attr(
        'color',
        p.textColor
      )}${attr('font-size', px(p.fontSize))}${attr('font-weight', String(p.fontWeight))}${attr(
        'inner-padding',
        p.innerPadding
      )}${attr('border-radius', px(p.borderRadius))}${attr('align', p.align)}${attr('border', borderCss(p.border) || 'none')}${
        p.fullWidth ? ' width="100%"' : ''
      }>${label}</mj-button>`;
      // Phone-only buttons are left out of Outlook already (renderBlock wraps them).
      if (b.hideOn === 'desktop') return mjButton;
      // Classic Outlook: a VML rounded rectangle, so corners stay round and the whole button is a link.
      // Everyone else gets the normal button.
      return `<mj-raw><!--[if !mso]><!--></mj-raw>${mjButton}<mj-raw><!--<![endif]--></mj-raw><mj-raw>${vmlButton(p, label, link, ctx)}</mj-raw>`;
    }
    case 'divider': {
      const p = b.props;
      return `<mj-divider${c}${attr('border-color', p.color)}${attr('border-width', px(p.thickness))}${attr(
        'border-style',
        p.style
      )}${attr('width', `${p.widthPercent}%`)}${attr('align', p.align)} />`;
    }
    case 'spacer':
      return `<mj-spacer${attr('height', px(b.props.height))}${attr('container-background-color', b.props.backgroundColor)}${attr(
        'css-class',
        hideClass(b.hideOn)
      )} />`;
    case 'html':
      return `<mj-text${c}>${resolveHtml(stripDangerous(b.props.html), scope)}</mj-text>`;
    case 'social': {
      const p = b.props;
      const base = ctx.opts.socialIconBase;
      const els = p.icons
        .filter((i) => safeUrl(i.href) || i.network === 'email')
        .map((i) => {
          const builtIn = ['facebook', 'x', 'instagram', 'linkedin', 'youtube', 'pinterest', 'github'].includes(i.network);
          const href = i.network === 'email' && !/^mailto:/.test(i.href) ? `mailto:${i.href}` : resolveUrl(i.href, scope);
          const name = builtIn ? `${i.network}-noshare` : 'web-noshare';
          const extra = base ? attr('src', `${base}${i.network}.png`) : '';
          return `<mj-social-element name="${name}"${attr('href', href)}${extra} alt="${escapeHtml(NETWORK_NAMES[i.network] ?? i.network)}"></mj-social-element>`;
        })
        .join('');
      const radius = p.shape === 'circle' ? `${p.iconSize / 2}px` : p.shape === 'rounded' ? '6px' : '0px';
      return `<mj-social${c} mode="horizontal"${attr('align', p.align)}${attr('icon-size', px(p.iconSize))}${attr(
        'inner-padding',
        `0 ${p.spacing / 2}px`
      )}${attr('border-radius', radius)}>${els}</mj-social>`;
    }
    case 'menu': {
      const p = b.props;
      const color = p.color || ctx.body.linkColor;
      const links = p.items.map(
        (it) =>
          `<a href="${escapeHtml(resolveUrl(it.href, scope) || '#')}" target="_blank" style="color:${escapeHtml(
            color
          )};text-decoration:none;padding:${escapeHtml(p.itemPadding)};display:inline-block;">${escapeHtml(
            rText(it.text, scope)
          )}</a>`
      );
      if (p.layout === 'vertical') return `<mj-text${c}${attr('align', p.align)}${attr('font-size', px(p.fontSize))}>${links.join('<br>')}</mj-text>`;
      // A faded separator: a mixed colour (Outlook for Windows ignores opacity), faded only as far as it stays readable.
      const bg = (b.props as { backgroundColor?: string }).backgroundColor || ctx.body.contentBackgroundColor || '#ffffff';
      const sepColor = p.separatorColor || ([0.5, 0.4, 0.3, 0.2, 0.1].map((t) => mixHex(color, bg, t)).find((m) => contrastOf(m, bg) >= 3) ?? color);
      const sep = p.separator ? `<span aria-hidden="true" style="color:${escapeHtml(sepColor)};">${escapeHtml(p.separator)}</span>` : '';
      // Outlook for Windows ignores padding on links: there each item and separator sits in its own padded cell.
      const cell = (html: string) => `<!--[if mso]><td style="padding:${escapeHtml(p.itemPadding)};"><![endif]-->${html}<!--[if mso]></td><![endif]-->`;
      const parts = links.flatMap((l, i) => (i && sep ? [`<!--[if mso]><td style="padding:0;"><![endif]-->${sep}<!--[if mso]></td><![endif]-->`, cell(l)] : [cell(l)]));
      const align = p.align === 'right' ? 'right' : p.align === 'left' ? 'left' : 'center';
      const html = `<!--[if mso]><table role="presentation" border="0" cellpadding="0" cellspacing="0" align="${align}"><tr><![endif]-->${parts.join('')}<!--[if mso]></tr></table><![endif]-->`;
      return `<mj-text${c}${attr('align', p.align)}${attr('font-size', px(p.fontSize))}>${html}</mj-text>`;
    }
    case 'video': {
      const p = b.props;
      const url = resolveUrl(p.url, scope);
      const thumb = safeUrl(p.thumbnail) || videoThumbnail(url);
      if (!thumb) return `<mj-text${c} align="center" color="#6b7280">[video]</mj-text>`;
      return `<mj-image${c}${attr('src', thumb)}${attr('href', url)} alt="${escapeHtml(p.alt || 'Play video')}"${attr(
        'width',
        p.width ? px(p.width) : ''
      )}${attr('align', p.align)} />`;
    }
    case 'table': {
      const p = b.props;
      const head = p.showHeader ? p.headers.map((h) => resolveHtml(sanitizeRichText(h), scope)) : null;
      const rows = p.rows.map((r) => r.map((cell) => resolveHtml(sanitizeRichText(cell), scope)));
      return `<mj-table${c}>${tableHtml(p, head, rows, [], null)}</mj-table>`;
    }
    case 'field':
      return renderField(b.props, c, scope, ctx);
    case 'repeater':
      return renderRepeater(b.props, c, scope, ctx);
    case 'timer': {
      const p = { ...b.props, labels: localTimerLabels(b.props.labels, ctx.body.lang) };
      const single = /^\s*\{\{\s*([a-zA-Z0-9_.\-]+)\s*(?:\|[^{}]*)?\}\}\s*$/.exec(p.endAt);
      const fv = scope && single ? resolvePath(scope, single[1]) : undefined;
      const endText = fv ? (fv.date ? (fv.time ? `${fv.date}T${fv.time}` : fv.date) : fv.to ?? fv.at ?? fv.text) : rText(p.endAt, scope);
      const hasToken = /\{\{/.test(endText);
      const end = hasToken ? null : parseEnd(endText, p.timezone);
      if (p.imageUrl && !hasToken) {
        const src = safeUrl(timerImageUrl(p, end));
        if (src) return `<mj-image${c}${attr('src', src)} alt="${escapeHtml(end ? endLabel(end, ctx.body.lang, p.timezone) : 'Countdown')}"${attr('width', p.width ? px(p.width) : '')}${attr('align', p.align)} />`;
      }
      if (!endText) ctx.warnings.push('Countdown timer has no end time.');
      const r = end ? remaining(end, ctx.opts.now) : null;
      return `<mj-text${c}${attr('align', p.align)}>${timerHtml(p, r)}</mj-text>`;
    }
    case 'custom': {
      const r = ctx.opts.customBlocks?.[b.props.kind];
      if (!r) {
        ctx.warnings.push(`No renderer for custom block "${b.props.kind}".`);
        return '';
      }
      const cctx: CustomBlockContext = {
        resolve: (t) => escapeHtml(rText(t, scope)),
        resolveUrl: (u) => escapeHtml(resolveUrl(u, scope)),
        data: ctx.opts.data ?? null,
      };
      if (r.toMjml) return r.toMjml(b.props.values, cctx);
      return `<mj-text${c}>${stripDangerous(r.toHtml?.(b.props.values, cctx) ?? '')}</mj-text>`;
    }
    default:
      ctx.warnings.push(`Unknown block type ${(b as Block).type}`);
      return '';
  }
}

/** [top, right, bottom, left] in px of a CSS padding shorthand. */
function padSides(padding: string | undefined | null): [number, number, number, number] {
  const v = String(padding || '').trim().split(/\s+/).map((x) => parseFloat(x) || 0);
  if (!v.length) return [0, 0, 0, 0];
  const [t, r = t, b = t, l = r] = v;
  return [t, r, b, l];
}

/** Rough width in px of text in a sans-serif font: Outlook's VML needs a fixed size, so this errs a little wide. */
export function textWidth(text: string, fontSize: number, fontWeight = 400, fontFamily = ''): number {
  // Verdana and Tahoma run about 15% wider than Arial, Georgia and Trebuchet about 5%.
  const wide = /verdana|tahoma/i.test(fontFamily) ? 1.15 : /georgia|trebuchet/i.test(fontFamily) ? 1.05 : 1;
  let em = 0;
  for (const ch of text) {
    if (/[ilj.,:;'!|\s]/.test(ch)) em += 0.3;
    else if (/[mwMW@]/.test(ch)) em += 0.86;
    else if (/[A-Z0-9]/.test(ch)) em += 0.68;
    else if (/[\u0590-\u06FF]/.test(ch)) em += 0.55;
    else if (/[\u3000-\u9FFF\uAC00-\uD7AF]/.test(ch)) em += 1;
    else em += 0.52;
  }
  return Math.ceil(em * fontSize * wide * (fontWeight >= 600 ? 1.08 : 1)) + 4;
}

/** The button again for classic Outlook, as VML: rounded, filled, and a link from edge to edge. */
function vmlButton(p: ButtonProps, label: string, href: string, ctx: Ctx): string {
  const [pt, pr, pb, pl] = padSides(p.innerPadding);
  const borderW = p.border?.width ?? 0;
  const block = padSides((p as { padding?: string }).padding ?? '10px');
  const avail = Math.max(40, Math.floor((ctx.colPx ?? ctx.body.width) - block[1] - block[3]));
  // Unescaped only to measure it; &amp; goes last so "&amp;lt;" stays "&lt;".
  const plain = label.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  const width = p.fullWidth ? avail : Math.min(avail, textWidth(plain, p.fontSize, p.fontWeight, (ctx.body.fontFamily.split(',')[0] || '')) + pl + pr + 2 * borderW);
  const height = Math.round(p.fontSize * 1.2 + pt + pb + 2 * borderW);
  const arc = Math.min(50, Math.round(((p.borderRadius || 0) / height) * 100));
  const stroke = borderW ? `strokecolor="${escapeHtml(p.border!.color)}" strokeweight="${borderW}px"` : 'stroke="f"';
  const align = p.align === 'left' ? 'left' : p.align === 'right' ? 'right' : 'center';
  const bg = (p as { backgroundColor?: string }).backgroundColor;
  const font = escapeHtml(ctx.body.fontFamily);
  return `<!--[if mso]><tr><td align="${align}"${bg ? ` bgcolor="${escapeHtml(bg)}"` : ''} style="padding:${block.map((n) => `${n}px`).join(' ')};">` +
    `<v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${escapeHtml(href)}" style="height:${height}px;v-text-anchor:middle;width:${width}px;" arcsize="${arc}%" ${stroke} fillcolor="${escapeHtml(p.buttonColor)}">` +
    `<w:anchorlock/><center style="color:${escapeHtml(p.textColor)};font-family:${font};font-size:${p.fontSize}px;font-weight:${p.fontWeight >= 600 ? 'bold' : 'normal'};">${label}</center></v:roundrect></td></tr><![endif]-->`;
}

/** What screen readers say for each social icon (brand names stay as they are in every language). */
const NETWORK_NAMES: Record<string, string> = { facebook: 'Facebook', x: 'X', instagram: 'Instagram', linkedin: 'LinkedIn', youtube: 'YouTube', pinterest: 'Pinterest', github: 'GitHub', whatsapp: 'WhatsApp', tiktok: 'TikTok', email: 'Email', website: 'Website', web: 'Website' };

export function videoThumbnail(url: string): string {
  const yt = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/.exec(url);
  if (yt) return `https://img.youtube.com/vi/${yt[1]}/hqdefault.jpg`;
  return '';
}

function renderField(p: FieldProps, c: string, scope: Scope | null, ctx: Ctx): string {
  let valueHtml: string;
  if (!scope) {
    if (TPL) {
      const v = tplVar(TPL, p.path);
      valueHtml = out(TPL, p.renderer === 'text' ? v : `${v}_html`, true);
    } else {
      // No data: emit a token for the caller's own merge step.
      const key = p.path.includes(".") ? p.path : `${ctx.opts.tokenPrefix || "item"}.${p.path}`;
      valueHtml = `{{${key}}}`;
    }
  } else {
    const cv = resolvePath(scope, p.path);
    const f = formatValue(cv, p.renderer, p.format, formatContext(scope));
    if (f.empty) {
      if (!p.fallback) return '';
      valueHtml = escapeHtml(p.fallback);
    } else {
      valueHtml = RTL ? isolateLtr(f.html, f.text) : f.html;
    }
  }
  const content = `${escapeHtml(p.prefix)}${valueHtml}${escapeHtml(p.suffix)}`;
  const label = p.label && p.labelPosition !== 'none'
    ? `<span style="color:${escapeHtml(p.labelColor)};font-weight:600;">${escapeHtml(p.label)}</span>`
    : '';
  const html = label
    ? p.labelPosition === 'top'
      ? `<div style="font-size:12px;">${label}</div><div style="font-weight:${p.fontWeight};">${content}</div>`
      : `${label}&nbsp; <span style="font-weight:${p.fontWeight};">${content}</span>`
    : `<span style="font-weight:${p.fontWeight};">${content}</span>`;
  return `<mj-text${c}${textAttrs(p)}>${html}</mj-text>`;
}

/** List indent as a margin on the start side: Outlook for Windows ignores padding on lists and can drop the bullets. */
function listIndent(): string {
  return RTL ? 'margin:0 20px 0 0;padding:0;' : 'margin:0 0 0 20px;padding:0;';
}

function aggregate(values: number[], fn: RepeaterColumn['aggregate']): number | null {
  if (!fn) return null;
  if (fn === 'count') return values.length;
  const nums = values.filter((n) => isFinite(n));
  if (!nums.length) return null;
  if (fn === 'sum') return nums.reduce((a, b) => a + b, 0);
  if (fn === 'avg') return nums.reduce((a, b) => a + b, 0) / nums.length;
  if (fn === 'min') return Math.min(...nums);
  if (fn === 'max') return Math.max(...nums);
  return null;
}

function renderRepeater(p: RepeaterProps, c: string, scope: Scope | null, ctx: Ctx): string {
  if (!scope && TPL) {
    const t = TPL;
    const [open, close] = loopTags(t, p);
    let html: string;
    if (p.layout === 'list') {
      const line = tplTokens(t, escapeHtml(p.listTemplate));
      endLoop(t);
      const tag = p.listStyle === 'numbers' ? 'ol' : 'ul';
      html = p.listStyle === 'plain'
        ? `${open}<div style="margin:2px 0;">${line}</div>${close}`
        : `<${tag} style="${listIndent()}">${open}<li style="padding:2px 0;">${line}</li>${close}</${tag}>`;
      return `<mj-text${c}${attr('align', p.align)}${attr('font-size', px(p.fontSize))}${attr('color', p.color)}>${html}</mj-text>`;
    }
    const cells = p.columns.map((col) => {
      const v = tplVar(t, col.path);
      return out(t, col.renderer === 'text' ? v : `${v}_html`, true);
    });
    endLoop(t);
    let totals: string[] | null = null;
    if (p.showTotals && p.columns.some((col) => col.aggregate)) {
      if (t.lang === 'handlebars') t.warnings.push('Handlebars output has no totals row.');
      else {
        const coll = tplVar(t, '__src').replace(/\.__src$/, '');
        const src = p.source.kind === 'children' ? `${coll}.children` : p.source.kind === 'updates' ? `${coll}.updates` : `${coll}.${p.source.kind === 'related' ? 'related' : 'lists'}.${p.source.field}`;
        totals = p.columns.map((col, i) => {
          if (col.aggregate === 'sum') return `{{ ${src}_sum.${col.path} }}`;
          if (col.aggregate === 'count') return `{{ ${src} | size }}`;
          return i === 0 ? escapeHtml(p.totalsLabel) : '';
        });
        if (p.columns.some((col) => col.aggregate && !['sum', 'count'].includes(col.aggregate))) t.warnings.push('Liquid output supports only sum and count totals.');
        if (p.filter?.rules?.length) t.warnings.push('Liquid output: totals add up all items, including ones the filter hides.');
      }
    }
    const head = p.showHeader ? p.columns.map((col) => escapeHtml(col.header)) : null;
    const table = tableHtml(p, head, [cells], p.columns, totals);
    // Put the loop around the body row only.
    const rowStart = head ? table.indexOf('</tr>') + 5 : 0;
    const rowEnd = table.indexOf('</tr>', rowStart) + 5;
    html = `${table.slice(0, rowStart)}${open}${table.slice(rowStart, rowEnd)}${close}${table.slice(rowEnd)}`;
    return `<mj-table${c}>${html}</mj-table>`;
  }
  if (!scope) {
    ctx.warnings.push('Repeater blocks need item data; rendered as a placeholder.');
    const head = p.columns.map((col) => escapeHtml(col.header));
    const row = p.columns.map(() => '&mdash;');
    return p.layout === 'list'
      ? `<mj-text${c}>&bull; ${escapeHtml(p.listTemplate)}</mj-text>`
      : `<mj-table${c}>${tableHtml(p, p.showHeader ? head : null, [row], p.columns, null)}</mj-table>`;
  }
  const { items, total } = repeatItems(scope, p);
  const more = total - items.length;
  const moreHtml = more > 0 && p.moreText
    ? `<div style="margin-top:6px;color:#6b7280;font-size:12px;">${escapeHtml(p.moreText.replace(/\{\{\s*count\s*\}\}/g, String(more)))}</div>`
    : '';
  if (!items.length) {
    return p.emptyText ? `<mj-text${c}${attr('align', p.align)}><span style="color:#6b7280;">${escapeHtml(p.emptyText)}</span></mj-text>` : '';
  }
  if (p.layout === 'list') {
    const lines = items.map((it, i) => replaceTokens(escapeHtml(p.listTemplate), childScope(scope, it, i), { rich: true }));
    const list = p.listStyle === 'plain'
      ? lines.map((l) => `<div style="margin:2px 0;">${l}</div>`).join('')
      : `<${p.listStyle === 'numbers' ? 'ol' : 'ul'} style="${listIndent()}">${lines
          .map((l) => `<li style="padding:2px 0;">${l}</li>`)
          .join('')}</${p.listStyle === 'numbers' ? 'ol' : 'ul'}>`;
    return `<mj-text${c}${attr('align', p.align)}${attr('font-size', px(p.fontSize))}${attr('color', p.color)}>${list}${moreHtml}</mj-text>`;
  }
  const fctx = formatContext(scope);
  const numbers: number[][] = p.columns.map(() => []);
  const bodyRows = items.map((it, i) => {
    const s = childScope(scope, it, i);
    return p.columns.map((col, ci) => {
      const cv = resolvePath(s, col.path);
      const f = formatValue(cv, col.renderer, col.format, fctx);
      if (typeof f.number === 'number') numbers[ci].push(f.number);
      else if (col.aggregate === 'count') numbers[ci].push(1);
      return f.empty ? '' : f.html;
    });
  });
  let totals: string[] | null = null;
  if (p.showTotals && p.columns.some((col) => col.aggregate)) {
    totals = p.columns.map((col, ci) => {
      const v = aggregate(numbers[ci], col.aggregate);
      if (v === null) return ci === 0 ? escapeHtml(p.totalsLabel) : '';
      if (col.aggregate === 'count') return String(v);
      const sample = items.map((it) => resolvePath(childScope(scope, it, 0), col.path)).find(Boolean);
      return escapeHtml(formatValue({ id: 't', type: sample?.type === 'number' ? 'number' : 'text', text: String(v), number: v, symbol: sample?.symbol, direction: sample?.direction }, 'number', col.format, fctx).text);
    });
    if (totals[0] === '' ) totals[0] = escapeHtml(p.totalsLabel);
  }
  const head = p.showHeader ? p.columns.map((col) => escapeHtml(col.header)) : null;
  return `<mj-table${c}>${tableHtml(p, head, bodyRows, p.columns, totals)}</mj-table>${moreHtml ? `<mj-text padding="0 10px 10px 10px">${moreHtml}</mj-text>` : ''}`;
}

function tableHtml(
  s: TableStyle,
  head: string[] | null,
  rows: string[][],
  cols: RepeaterColumn[],
  totals: string[] | null
): string {
  const border = s.borderWidth ? `${s.borderWidth}px solid ${s.borderColor}` : 'none';
  const cell = (align = 'left') =>
    `padding:${s.cellPadding};border-bottom:${border};text-align:${align};vertical-align:top;word-break:normal;overflow-wrap:break-word;font-size:${s.fontSize}px;color:${s.color};`;
  const iso = (v: string) => (RTL ? isolateLtr(v, textOutsideTags(v)) : v);
  const cls = (i: number) => (cols[i]?.hideOnMobile ? ' class="eb-hide-mobile"' : '');
  const width = (i: number) => (cols[i]?.width ? ` width="${cols[i].width}%"` : '');
  const thead = head
    ? `<tr style="background-color:${s.headerBackground};">${head
        .map(
          (h, i) =>
            `<th${cls(i)}${width(i)} style="${cell(cols[i]?.align)}color:${s.headerColor};font-weight:${s.headerFontWeight};">${h}</th>`
        )
        .join('')}</tr>`
    : '';
  const tbody = rows
    .map(
      (r, ri) =>
        `<tr${s.stripe && ri % 2 === 1 ? ` style="background-color:${s.stripeColor};"` : ''}>${r
          .map((v, i) => `<td${cls(i)} style="${cell(cols[i]?.align)}">${iso(v)}</td>`)
          .join('')}</tr>`
    )
    .join('');
  const tfoot = totals
    ? `<tr>${totals.map((v, i) => `<td${cls(i)} style="${cell(cols[i]?.align)}font-weight:700;border-bottom:none;">${iso(v)}</td>`).join('')}</tr>`
    : '';
  return `${thead}${tbody}${tfoot}`;
}

/**
 * Plain HTML for one block, for editor canvases. Covers the blocks whose
 * output is HTML inside mj-text / mj-table (text, heading, html, menu, table,
 * field, repeater). Returns null for the rest, which editors draw themselves.
 */
export function blockPreviewHtml(block: Block, design: EmailDesign, data?: RenderData | null, within: RepeatSpec[] = [], extra: Pick<ToMjmlOptions, 'customBlocks' | 'now'> = {}): string | null {
  if (!['text', 'heading', 'html', 'menu', 'table', 'field', 'repeater', 'timer', 'custom'].includes(block.type)) return null;
  if (data) data = localData(data, design.body);
  const ctx: Ctx = { design, body: design.body, scope: data ? rootScope(data) : null, opts: { data, ...extra }, warnings: [] };
  // Inside repeated groups/rows, preview with the first item of each level.
  for (const spec of within) {
    if (!ctx.scope) break;
    const first = repeatItems(ctx.scope, spec).items[0];
    ctx.scope = first ? childScope(ctx.scope, first, 0) : null;
  }
  const clone = { ...block, condition: null, hideOn: null } as Block;
  let out: string;
  RTL = design.body.direction === 'rtl';
  try {
    out = renderBlock(clone, ctx, ctx.scope);
  } finally {
    RTL = false;
  }
  const styleOf = (attrs: string) => {
    const a: Record<string, string> = {};
    attrs.replace(/([a-z-]+)="([^"]*)"/g, (_m, k: string, v: string) => ((a[k] = v), ''));
    const css: string[] = [];
    if (a.padding) css.push(`padding:${a.padding}`);
    if (a['container-background-color']) css.push(`background-color:${a['container-background-color']}`);
    if (a.align) css.push(`text-align:${a.align}`);
    if (a['font-size']) css.push(`font-size:${a['font-size']}`);
    if (a['font-family']) css.push(`font-family:${a['font-family']}`);
    if (a.color) css.push(`color:${a.color}`);
    if (a['line-height']) css.push(`line-height:${a['line-height']}`);
    if (a['letter-spacing']) css.push(`letter-spacing:${a['letter-spacing']}`);
    return css.join(';');
  };
  return out
    .replace(/<mj-text([^>]*)>/g, (_m, a: string) => `<div style="${styleOf(a)}">`)
    .replace(/<\/mj-text>/g, '</div>')
    .replace(/<mj-table([^>]*)>/g, (_m, a: string) => `<div style="${styleOf(a)}"><table cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;">`)
    .replace(/<\/mj-table>/g, '</table></div>');
}
