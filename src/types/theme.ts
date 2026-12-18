/** Themes: tokens, surfaces, elements and how they apply. */

import type { EmailDesign, VersionSpec, WebFont } from './design';
import type { TokenGroup } from './enums';

export type TokenValue = string | number;

/**
 * Raw brand values. Everything else in a theme, and any prop in a design,
 * refers to them by name: "{color.primary}", "{size.lg}", "{space.md}".
 */
export interface ThemeTokens {
  color: Record<string, string>;
  font: Record<string, string>;
  /** Font sizes in px. */
  size: Record<string, number>;
  weight: Record<string, number>;
  lineHeight: Record<string, number>;
  /** Spacing in px, for paddings and gaps. */
  space: Record<string, number>;
  /** Corner radius in px. */
  radius: Record<string, number>;
  /** width (content width) and gutter (side padding), in px. */
  layout: Record<string, number>;
  /** Themes may add their own groups. */
  [group: string]: Record<string, TokenValue>;
}

/** A background plus the colours that read well on it. Values may be token references. */
export interface Surface {
  background: string;
  text: string;
  heading: string;
  link: string;
  border: string;
  /** Secondary text: labels, captions. */
  muted: string;
}

/**
 * Default props for one element, as a partial props object. Values may be
 * token references. Rows, columns and groups may also name a surface.
 */
export type ElementStyle = Record<string, unknown> & { surface?: string };

/**
 * Styles per element and variant: elements.button.outline, elements.row.hero.
 * The "default" variant applies when a node names none. Keys are "body",
 * "row", "column", "group" and the block types.
 */
export type ThemeElements = Record<string, Record<string, ElementStyle>>;

/** What a theme version holds. Every part is optional: missing values come from the built-in base theme. */
export interface ThemeContent {
  name?: string;
  /** Start from another theme and change only what differs. */
  extends?: { themeId: string; version?: VersionSpec } | null;
  tokens?: { [group: string]: Record<string, TokenValue> };
  /** Colour tokens for dark mode. Only the ones that change; the rest fall back to the light set. */
  dark?: { color?: Record<string, string> } | null;
  surfaces?: Record<string, Partial<Surface>>;
  elements?: ThemeElements;
  /** Web fonts loaded with the theme. */
  webFonts?: WebFont[];
}

/** A theme after extends, the base theme and template overrides are merged in. Ready to apply. */
export interface ResolvedTheme {
  id: string;
  name: string;
  tokens: ThemeTokens;
  dark: Record<string, string> | null;
  surfaces: Record<string, Surface>;
  /** Surfaces as written, with token references (used to build their dark-mode colours). */
  surfaceRefs: Record<string, Partial<Surface>>;
  elements: ThemeElements;
  webFonts: WebFont[];
  /** The theme versions merged into this one, base first. */
  sources: { themeId: string; version: number }[];
}

export interface ApplyThemeResult {
  design: EmailDesign;
  warnings: string[];
  theme: ResolvedTheme;
}

export interface TokenResolver {
  /** Swap every token reference in a value (deep) for its value. */
  value: <T>(v: T) => T;
  /** One token, or undefined when the theme has none. */
  get: (group: string, name: string) => TokenValue | undefined;
  /** Token references that had no value. */
  missing: Set<string>;
}

export interface TokenizeOptions {
  /** Which kinds of values to convert. Default colours and fonts. */
  include?: (TokenGroup)[];
}
