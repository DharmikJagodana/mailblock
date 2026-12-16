import { resolveDesign, type ResolvedUse } from '../library/resolve';
import type { ComponentSource, ThemeSource } from '../library/types';
import { loadTheme } from '../library/themes';
import { applyTheme, designUsesTokens } from '../theme/apply';
import type { ResolvedTheme, ThemeContent } from '../theme/types';
import type { RenderData } from '../data/types';
import type { EmailDesign } from '../schema/types';
import { toMjml, ToMjmlOptions } from './toMjml';
import { htmlToText } from './text';
import { localizeDesign } from '../api/translations';
import { pickLanguage, withEmailFormats, withRecipient, type RecipientLocale } from '../data/locale';

/** An MJML compiler: `mjml` on the server, `mjml-browser` in the editor. */
export type MjmlCompiler = (
  mjml: string,
  options?: Record<string, unknown>
) => Promise<{ html: string; errors?: { message?: string; formattedMessage?: string }[] }> | { html: string; errors?: unknown[] };

export interface RenderOptions extends ToMjmlOptions {
  data?: RenderData | null;
  /**
   * Render this language version (a key of design.translations). Missing
   * translations keep the default text. Default: the design's own language.
   */
  language?: string | null;
  /**
   * The person the email goes to: locale, time zone, calendar, digits,
   * currency, date format and language. Picks the language version that fits
   * their locale (unless language is given) and formats dates and numbers
   * for them. Wins over the data's and the email's own settings.
   */
  recipient?: RecipientLocale | null;
  /**
   * Strip indentation and line breaks between tags (default true). Cuts the
   * HTML by about a quarter without changing how it looks.
   */
  compact?: boolean;
  /** Where linked components are loaded from. Without it, linked rows are left out with a warning. */
  components?: ComponentSource;
  /** What to do when a linked component or version is missing. Default "error". */
  onMissingComponent?: 'error' | 'skip';
  /** Where themes are loaded from, for designs that point at one (design.theme). */
  themes?: ThemeSource;
  /** Subject line. Also used as the HTML title when no title is given. */
  subject?: string;
  /** Use this theme instead of loading design.theme (e.g. a preview of another theme). */
  theme?: ResolvedTheme | ThemeContent | null;
}

export interface RenderResult {
  /** Linked components that went into the email, with the version each one used. */
  components: ResolvedUse[];
  /** The theme versions that styled the email, base first. Empty without a theme. */
  theme: { themeId: string; version: number }[];
  html: string;
  /** Plain-text version for the text/plain part. */
  text: string;
  mjml: string;
  warnings: string[];
  errors: string[];
  /** Size of the HTML in KB. Gmail clips messages over ~102 KB. */
  sizeKb: number;
  /** The language version rendered ("de"), and the locale dates and numbers used ("de-AT"). */
  language: string;
  locale?: string;
}

export const GMAIL_CLIP_KB = 102;

export async function renderWith(compile: MjmlCompiler, design: EmailDesign, opts: RenderOptions = {}): Promise<RenderResult> {
  let resolveWarnings: string[] = [];
  if (opts.language && !design.translations?.[opts.language] && opts.language !== (design.body.lang || 'en')) resolveWarnings.push(`No "${opts.language}" version of this email; rendered the default language.`);
  const language = pickLanguage(design, opts.language, opts.data, opts.recipient);
  design = localizeDesign(design, language);
  if (opts.data) opts = { ...opts, data: withEmailFormats(withRecipient(opts.data, opts.recipient, design.body.lang), design.body) };
  let components: ResolvedUse[] = [];
  if (opts.components && design.rows.some((r) => r.component)) {
    const r = await resolveDesign(design, opts.components, { onMissing: opts.onMissingComponent });
    design = r.design;
    resolveWarnings = r.warnings;
    components = r.used;
  }
  let theme: ResolvedTheme | ThemeContent | null = opts.theme ?? null;
  if (!theme && design.theme?.themeId) {
    if (opts.themes) theme = await loadTheme(opts.themes, design.theme);
    else resolveWarnings.push(`The design uses theme "${design.theme.themeId}" but no themes option was given; the base theme is used.`);
  }
  let themeUsed: { themeId: string; version: number }[] = [];
  if (theme || design.theme || designUsesTokens(design)) {
    const t = applyTheme(design, theme);
    design = t.design;
    resolveWarnings.push(...t.warnings);
    themeUsed = t.theme.sources;
  }
  const { mjml, warnings: mjmlWarnings } = toMjml(design, { ...opts, title: opts.title ?? opts.subject });
  const warnings = [...resolveWarnings, ...mjmlWarnings];
  const out = await compile(mjml, { validationLevel: 'soft', keepComments: false });
  out.html = finalizeHtml(out.html, design);
  if (opts.compact !== false) out.html = compactHtml(out.html);
  const errors = ((out.errors ?? []) as { formattedMessage?: string; message?: string }[]).map(
    (e) => e.formattedMessage || e.message || String(e)
  );
  const sizeKb = Math.round((byteLength(out.html) / 1024) * 10) / 10;
  if (sizeKb > GMAIL_CLIP_KB * 0.9) {
    warnings.push(`Email is ${sizeKb} KB; Gmail clips messages over ${GMAIL_CLIP_KB} KB. Lower repeater limits or remove content.`);
  }
  return {
    html: out.html,
    text: htmlToText(out.html),
    mjml,
    warnings,
    errors,
    sizeKb,
    components,
    theme: themeUsed,
    language: design.body.lang || 'en',
    ...(opts.data?.locale ? { locale: opts.data.locale } : {}),
  };
}

function byteLength(s: string): number {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).length;
  return s.length;
}

/**
 * Remove whitespace that only exists for readability: line breaks and
 * indentation between tags, empty style attributes. Text inside <pre> and
 * <textarea> is left alone, and runs of spaces inside text become one space,
 * as browsers would show them anyway.
 */
export function compactHtml(html: string): string {
  const keep: string[] = [];
  const masked = html.replace(/<(pre|textarea)\b[\s\S]*?<\/\1>/gi, (m) => {
    keep.push(m);
    return `\u0000${keep.length - 1}\u0000`;
  });
  const out = masked
    .replace(/>\s*\n\s*</g, '><')
    .replace(/\n\s*/g, ' ')
    .replace(/\sstyle=""/g, '')
    .replace(/[ \t]{2,}/g, ' ');
  return out.replace(/\u0000(\d+)\u0000/g, (_m, i) => keep[Number(i)]);
}

const WEB_SAFE = /^(arial|helvetica|verdana|tahoma|trebuchet ms|georgia|times new roman|times|courier new|courier|lucida sans unicode|lucida grande|segoe ui|sans-serif|serif|monospace|system-ui)$/i;

/**
 * Last touches MJML doesn't make:
 * - Outlook on Windows shows Times New Roman when a font stack starts with a
 *   web font, so it gets the stack without web fonts.
 * - Outlook gets exact line heights.
 */
const MSO_OPEN = '<!--[if mso | IE]>';
const MSO_CLOSE = '<![endif]-->';

/** dir="rtl" on every table inside Outlook-only comments that has no dir yet (a plain scan, no backtracking). */
function outlookTablesRtl(html: string): string {
  let out = '';
  let at = 0;
  for (;;) {
    const open = html.indexOf(MSO_OPEN, at);
    if (open < 0) break;
    const close = html.indexOf(MSO_CLOSE, open + MSO_OPEN.length);
    if (close < 0) break;
    const inner = html
      .slice(open, close)
      .split('<table ')
      .map((part, i) => (i === 0 || part.slice(0, part.indexOf('>') >>> 0).includes('dir=') ? part : `dir="rtl" ${part}`))
      .join('<table ');
    out += html.slice(at, open) + inner;
    at = close;
  }
  return out + html.slice(at);
}

/** Add mso-hide:all to the preheader, the hidden div that opens the body. */
function hidePreheaderInOutlook(html: string): string {
  const body = html.indexOf('<body');
  if (body < 0) return html;
  const end = html.indexOf('>', body);
  if (end < 0) return html;
  let i = end + 1;
  while (i < html.length && /\s/.test(html[i])) i++;
  const lead = '<div style="display:none;font-size:1px;';
  if (!html.startsWith(lead, i)) return html;
  const at = i + lead.length;
  return `${html.slice(0, at)}mso-hide:all;visibility:hidden;${html.slice(at)}`;
}

export function finalizeHtml(html: string, design: EmailDesign): string {
  const extra: string[] = ['table, td, div, p, a, h1, h2, h3, h4, li { mso-line-height-rule: exactly; }'];
  const webFonts = (design.body.webFonts ?? []).map((f) => f.name.toLowerCase());
  if (webFonts.length) {
    const stack = design.body.fontFamily
      .split(',')
      .map((f) => f.trim())
      .filter((f) => f && !webFonts.includes(f.replace(/['"]/g, '').toLowerCase()) && WEB_SAFE.test(f.replace(/['"]/g, '')));
    const safe = stack.length ? stack.join(', ') : 'Arial, Helvetica, sans-serif';
    extra.push(`body, table, td, th, div, p, a, span, li, h1, h2, h3, h4 { font-family: ${safe} !important; }`);
  }
  const block = `<!--[if mso]><style type="text/css">${extra.join(' ')}</style><![endif]-->`;
  // Outlook for Windows lays out its own column tables and ignores the page's direction: give them dir too.
  if (design.body.direction === 'rtl') html = outlookTablesRtl(html);
  // The preheader: Outlook for Windows can show display:none text unless it is also mso-hide:all.
  html = hidePreheaderInOutlook(html);
  // Desktop-only content: the Gmail apps with non-Google accounts drop <style>, so hide it inline there.
  html = hideDesktopOnlyWithoutCss(html);
  return html.includes('</head>') ? html.replace('</head>', `${block}</head>`) : html;
}

const HIDDEN_INLINE = 'max-height:0;overflow:hidden;';

/**
 * Desktop-only content is hidden on phones by a media query. Apps that drop <style> (the Gmail apps with
 * non-Google accounts) are phones, but would show it. So it is also hidden inline with max-height:0 and
 * overflow:hidden, and the stylesheet's `.eb-dk { max-height: none !important }` shows it again wherever
 * <style> works. Classic Outlook ignores max-height and overflow, so it keeps showing the content.
 * Divs get the inline style; a block's cell and a full-width table get a wrapping div, since max-height
 * does nothing on a table or cell.
 */
export function hideDesktopOnlyWithoutCss(html: string): string {
  const open = /<(div|td|table)\b([^>]*?)\bclass="([^"]*)"([^>]*)>/g;
  let out = '';
  let last = 0;
  let m: RegExpExecArray | null;
  const edits: { from: number; to: number; text: string }[] = [];
  while ((m = open.exec(html))) {
    if (!/(^|\s)eb-dk(\s|$)/.test(m[3])) continue;
    const tag = m[1];
    const start = m.index;
    const end = start + m[0].length;
    if (tag === 'div') {
      const withStyle = /\bstyle="/.test(m[0])
        ? m[0].replace(/\bstyle="/, `style="${HIDDEN_INLINE}`)
        : m[0].replace(/>$/, ` style="${HIDDEN_INLINE}">`);
      edits.push({ from: start, to: end, text: withStyle });
      continue;
    }
    const close = matchingClose(html, tag, end);
    if (close < 0) continue;
    const wrap = `<div class="eb-dk" style="${HIDDEN_INLINE}">`;
    if (tag === 'td') {
      edits.push({ from: end, to: end, text: wrap });
      edits.push({ from: close, to: close, text: '</div>' });
    } else {
      edits.push({ from: start, to: start, text: wrap });
      edits.push({ from: close + '</table>'.length, to: close + '</table>'.length, text: '</div>' });
    }
  }
  edits.sort((a, b) => a.from - b.from || (a.text.startsWith('</') ? -1 : 1));
  for (const e of edits) {
    out += html.slice(last, e.from) + e.text;
    last = e.to;
  }
  return edits.length ? out + html.slice(last) : html;
}

/** Index of the closing tag that matches an element opened just before `from`. */
function matchingClose(html: string, tag: string, from: number): number {
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
  re.lastIndex = from;
  let depth = 1;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return m.index;
  }
  return -1;
}
