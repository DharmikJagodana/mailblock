/**
 * "Convert to theme": swap fixed values in a design for the theme tokens that
 * hold the same value, so the design follows the theme from then on. Useful
 * for older designs and Unlayer imports.
 */
import type { EmailDesign } from '../schema/types';
import { BODY_STYLE_KEYS_PUBLIC, isContentKey } from './keys';
import { tokenRef, tokenResolver } from './tokens';
import type { ResolvedTheme } from './types';

/** Preferred colour token per prop name, when several tokens hold the same value. */
const PREFER: Record<string, string[]> = {
  linkColor: ['link', 'primary'],
  textColor: ['text'],
  color: ['text', 'heading', 'muted', 'link', 'border'],
  headerColor: ['heading', 'text'],
  labelColor: ['muted'],
  backgroundColor: ['background', 'surface', 'surfaceMuted'],
  contentBackgroundColor: ['surface', 'surfaceMuted'],
  buttonColor: ['primary', 'secondary', 'accent'],
  borderColor: ['border'],
  headerBackground: ['surfaceMuted', 'surface'],
  stripeColor: ['surfaceMuted'],
};

const GROUP_FOR: Record<string, string> = {
  fontFamily: 'font',
  fontSize: 'size',
  borderRadius: 'radius',
  fontWeight: 'weight',
  lineHeight: 'lineHeight',
};

export interface TokenizeOptions {
  /** Which kinds of values to convert. Default colours and fonts. */
  include?: ('color' | 'font' | 'size' | 'radius' | 'weight' | 'lineHeight')[];
}

export function tokenizeDesign(design: EmailDesign, theme: ResolvedTheme, opts: TokenizeOptions = {}): { design: EmailDesign; replaced: number } {
  const include = new Set(opts.include ?? ['color', 'font']);
  const r = tokenResolver(theme.tokens);
  const index: Record<string, Map<string, string[]>> = {};
  for (const [group, entries] of Object.entries(theme.tokens)) {
    const m = new Map<string, string[]>();
    for (const name of Object.keys(entries)) {
      const v = r.get(group, name);
      if (v === undefined) continue;
      const key = String(v).toLowerCase();
      m.set(key, [...(m.get(key) ?? []), name]);
    }
    index[group] = m;
  }
  let replaced = 0;
  const swap = (key: string, value: unknown): unknown => {
    if (value === '' || value === null || value === undefined) return value;
    const group = /color|background/i.test(key) && typeof value === 'string' ? 'color' : GROUP_FOR[key];
    if (!group || !include.has(group as never)) return value;
    const names = index[group]?.get(String(value).toLowerCase());
    if (!names?.length) return value;
    const pick = (PREFER[key] ?? []).find((n) => names.includes(n)) ?? names[0];
    replaced++;
    return tokenRef(group, pick);
  };
  const props = <P extends Record<string, any>>(p: P, keys?: string[]): P => {
    const out: Record<string, any> = { ...p };
    for (const k of keys ?? Object.keys(p)) {
      if (!keys && isContentKey(k)) continue;
      if (k === 'border' && out.border && typeof out.border === 'object') out.border = { ...out.border, color: swap('borderColor', out.border.color) };
      else out[k] = swap(k, out[k]);
    }
    return out as P;
  };
  const next: EmailDesign = {
    ...design,
    body: props(design.body as unknown as Record<string, any>, BODY_STYLE_KEYS_PUBLIC) as unknown as EmailDesign['body'],
    rows: design.rows.map((row) => ({
      ...row,
      props: props(row.props as unknown as Record<string, any>) as unknown as typeof row.props,
      columns: row.columns.map((c) => ({
        ...c,
        props: props(c.props as unknown as Record<string, any>) as unknown as typeof c.props,
        blocks: c.blocks.map((b) => ({ ...b, props: props(b.props as Record<string, any>) }) as typeof b),
      })),
    })),
  };
  return { design: next, replaced };
}
