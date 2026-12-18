/** Rendering: options, results and the render request. */

import type { CompatReport } from './compat';
import type { ComponentSource, ResolvedUse, ThemeSource } from './library';
import type { DataIssue, RecipientLocale, RenderData } from './data';
import type { MissingComponentPolicy, TemplateLanguage } from './enums';
import type { RenderRequestSchema } from '../render/request';
import type { ResolvedTheme, ThemeContent } from './theme';
import type { z } from 'zod';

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
  onMissingComponent?: MissingComponentPolicy;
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

export type RenderRequest = z.infer<typeof RenderRequestSchema>;

export interface RenderEnv {
  components?: ComponentSource;
  themes?: ThemeSource;
  customBlocks?: Record<string, CustomBlockRenderer>;
  /** Merge tags your pipeline fills later (e.g. unsubscribe_url) when no data is given. */
  tokenPrefix?: string;
}

export interface RenderResponse {
  ok: boolean;
  /** The language version rendered ("de"), and the locale dates and numbers used ("de-AT"). */
  language: string;
  locale?: string;
  subject: string;
  preheader: string;
  html: string;
  text?: string;
  mjml?: string;
  sizeKb: number;
  /** What went in: component versions, theme versions. */
  versions: {
    components: RenderResult['components'];
    theme: RenderResult['theme'];
  };
  compatibility?: CompatReport;
  /** Content fields that were written, with any warnings about them. */
  contentWarnings: { key: string; message: string }[];
  /** Data checked against what the template needs (missing required values, wrong kinds of value). */
  dataIssues?: DataIssue[];
  warnings: string[];
  errors: string[];
}

export interface TemplateDataOptions {
  locale?: string;
  timezone?: string;
  dateFormat?: string;
}

export interface Remaining {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
}
