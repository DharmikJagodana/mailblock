import * as z from 'zod';
import { VersionSpecSchema, WebFontSchema } from '../schema/zod';

const tokenValue = z.union([z.string(), z.number()]);
const group = z.record(z.string(), tokenValue);

export const SurfaceSchema = z
  .strictObject({
    background: z.string(),
    text: z.string(),
    heading: z.string(),
    link: z.string(),
    border: z.string(),
    muted: z.string(),
  })
  .partial()
  .describe('A background and the colours that read well on it; values may be tokens such as {color.primary}');

export const ThemeContentSchema = z
  .strictObject({
    name: z.string().optional(),
    extends: z.strictObject({ themeId: z.string().min(1), version: VersionSpecSchema.optional() }).nullable().optional().describe('Start from another theme'),
    tokens: z
      .strictObject({
        color: z.record(z.string(), z.string()).optional().describe('primary, secondary, accent, text, heading, muted, link, background, surface, surfaceMuted, inverse, border, success, warning, danger, or your own'),
        font: z.record(z.string(), z.string()).optional().describe('body, heading, mono: full CSS font stacks'),
        size: z.record(z.string(), tokenValue).optional().describe('xs sm md lg xl 2xl 3xl in px'),
        weight: z.record(z.string(), tokenValue).optional(),
        lineHeight: z.record(z.string(), tokenValue).optional(),
        space: z.record(z.string(), tokenValue).optional().describe('none xs sm md lg xl in px'),
        radius: z.record(z.string(), tokenValue).optional().describe('none sm md lg pill in px'),
        layout: z.record(z.string(), tokenValue).optional().describe('width (content width) and gutter (side padding) in px'),
      })
      .catchall(group)
      .optional(),
    dark: z.strictObject({ color: z.record(z.string(), z.string()).optional() }).nullable().optional().describe('Colour tokens for dark mode; only the ones that change'),
    surfaces: z.record(z.string(), SurfaceSchema).optional(),
    elements: z
      .record(z.string(), z.record(z.string(), z.record(z.string(), z.unknown())))
      .optional()
      .describe('Styles per element and variant: { button: { default: {...}, outline: {...} }, row: { hero: { surface: "brand", padding: "{space.xl} {layout.gutter}" } } }'),
    webFonts: z.array(WebFontSchema).optional(),
  })
  .describe('A theme: tokens, surfaces and element styles');

/** Check theme content. Returns readable issues. */
export function validateTheme(theme: unknown): { ok: boolean; issues: { path: string; message: string }[] } {
  const r = ThemeContentSchema.safeParse(theme);
  if (r.success) return { ok: true, issues: [] };
  return { ok: false, issues: r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) };
}
