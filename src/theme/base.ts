import type { ThemeContent } from "../types/theme";
import { DEFAULT_FONT } from '../schema/defaults';
/**
 * The built-in base theme. Every theme sits on top of it, so a theme only
 * needs the values that differ. Its tokens match the builder's own defaults,
 * so a design keeps its look when it first gets a theme.
 */
export const BASE_THEME: Required<Pick<ThemeContent, 'tokens' | 'surfaces' | 'elements'>> & ThemeContent = {
  name: 'Base',
  tokens: {
    color: {
      primary: '#0a66c2',
      secondary: '#1f2328',
      accent: '#f59e0b',
      text: '#1f2328',
      heading: '#1f2328',
      muted: '#6b7280',
      link: '#0a66c2',
      background: '#f2f3f5',
      surface: '#ffffff',
      surfaceMuted: '#f2f3f5',
      inverse: '#1e2a4a',
      border: '#d9dce1',
      success: '#16a34a',
      warning: '#d97706',
      danger: '#dc2626',
    },
    font: {
      body: DEFAULT_FONT,
      heading: '{font.body}',
      mono: "'Courier New', Courier, monospace",
    },
    size: { xs: 12, sm: 13, md: 14, lg: 18, xl: 22, '2xl': 26, '3xl': 32 },
    weight: { regular: 400, medium: 600, bold: 700 },
    lineHeight: { tight: 1.3, normal: 1.5, relaxed: 1.7 },
    space: { none: 0, xs: 4, sm: 8, md: 16, lg: 24, xl: 40 },
    radius: { none: 0, sm: 4, md: 6, lg: 12, pill: 999 },
    layout: { width: 600, gutter: 24 },
  },
  surfaces: {
    default: { background: '{color.surface}', text: '{color.text}', heading: '{color.heading}', link: '{color.link}', border: '{color.border}', muted: '{color.muted}' },
    muted: { background: '{color.surfaceMuted}', text: '{color.text}', heading: '{color.heading}', link: '{color.link}', border: '{color.border}', muted: '{color.muted}' },
    inverse: { background: '{color.inverse}', text: '#ffffff', heading: '#ffffff', link: '{color.accent}', border: 'rgba(255,255,255,0.2)', muted: 'rgba(255,255,255,0.7)' },
    brand: { background: '{color.primary}', text: '#ffffff', heading: '#ffffff', link: '#ffffff', border: 'rgba(255,255,255,0.3)', muted: 'rgba(255,255,255,0.8)' },
  },
  elements: {
    body: {
      default: {
        width: '{layout.width}',
        backgroundColor: '{color.background}',
        contentBackgroundColor: '{color.surface}',
        fontFamily: '{font.body}',
        fontSize: '{size.md}',
        textColor: '{color.text}',
        linkColor: '{color.link}',
      },
    },
    row: {
      default: {},
      muted: { surface: 'muted' },
      inverse: { surface: 'inverse' },
      brand: { surface: 'brand' },
      padded: { padding: '{space.lg} {layout.gutter}' },
      hero: { surface: 'brand', padding: '{space.xl} {layout.gutter}' },
      tight: { padding: '0px' },
    },
    column: {
      default: {},
      plain: {},
      card: { surface: 'muted', padding: '{space.md}', borderRadius: '{radius.md}', border: { width: 1, style: 'solid', color: '{color.border}' } },
    },
    group: {
      default: {},
      stack: { gap: '{space.md}' },
      cards: { gap: '{space.md}', surface: 'muted' },
    },
    heading: {
      default: { fontFamily: '{font.heading}', fontWeight: '{weight.bold}', lineHeight: '{lineHeight.tight}' },
      h1: { fontSize: '{size.2xl}' },
      h2: { fontSize: '{size.xl}' },
      h3: { fontSize: '{size.lg}' },
      h4: { fontSize: '{size.md}' },
      eyebrow: { fontSize: '{size.xs}', letterSpacing: 1, color: '{color.muted}' },
    },
    text: {
      default: { lineHeight: '{lineHeight.normal}' },
      body: {},
      lead: { fontSize: '{size.lg}' },
      small: { fontSize: '{size.sm}', color: '{color.muted}' },
      caption: { fontSize: '{size.xs}', color: '{color.muted}' },
    },
    button: {
      default: { buttonColor: '{color.primary}', textColor: '#ffffff', borderRadius: '{radius.md}', fontWeight: '{weight.medium}' },
      primary: {},
      secondary: { buttonColor: '{color.secondary}' },
      outline: { buttonColor: 'transparent', textColor: '{color.primary}', border: { width: 2, style: 'solid', color: '{color.primary}' } },
      link: { buttonColor: 'transparent', textColor: '{color.link}', innerPadding: '0px', border: null },
    },
    divider: {
      default: { color: '{color.border}' },
      subtle: { thickness: 1 },
      strong: { thickness: 2, color: '{color.text}' },
    },
    image: {
      default: {},
      rounded: { borderRadius: '{radius.lg}' },
      circle: { borderRadius: '{radius.pill}' },
    },
    table: {
      default: { headerBackground: '{color.surfaceMuted}', headerColor: '{color.text}', borderColor: '{color.border}' },
      lines: { stripe: false },
      striped: { stripe: true },
      plain: { stripe: false, borderWidth: 0, headerBackground: '' },
    },
    repeater: {
      default: { headerBackground: '{color.surfaceMuted}', headerColor: '{color.text}', borderColor: '{color.border}' },
      lines: { stripe: false },
      striped: { stripe: true },
      plain: { stripe: false, borderWidth: 0, headerBackground: '' },
    },
    field: {
      default: { labelColor: '{color.muted}' },
      stacked: { labelPosition: 'top' },
      inline: { labelPosition: 'left' },
    },
    timer: {
      default: { digitBackground: '{color.text}', digitColor: '#ffffff', labelColor: '{color.muted}' },
    },
  },
};
