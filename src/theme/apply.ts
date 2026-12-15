/**
 * Theme resolution: theme + design → a design with every style value filled
 * in and every token swapped for its value. The renderer then works on plain
 * values, so the HTML that goes out has no theme logic in it.
 *
 * For each style prop the first of these that gives a value wins:
 *   1. the node's own value (a fixed value or a token reference)
 *   2. the node's variant         theme.elements.button.outline
 *   3. the surface it sits on     nearest column, row or group surface (colours only)
 *   4. the element's default      theme.elements.button.default
 * A prop counts as "own value" unless it is missing, "" or still the
 * builder's default, so existing designs keep every value they changed.
 */
import { defaultBody, defaultColumnProps, defaultProps, defaultRowProps } from '../schema/defaults';
import type { Block, BlockType, BodyProps, Column, EmailDesign, Row, RowGroup, WebFont } from '../schema/types';
import { BASE_THEME } from './base';
import { BODY_STYLE_KEYS_PUBLIC, CONTENT_KEYS } from './keys';
import { hasTokenRef, tokenResolver, TokenResolver } from './tokens';
import type { ElementStyle, ResolvedTheme, Surface, ThemeContent, ThemeElements, ThemeTokens, TokenValue } from './types';

const BODY_STYLE_KEYS = BODY_STYLE_KEYS_PUBLIC;

/** Which surface colour fills which prop, per element. */
const SURFACE_MAP: Record<string, Record<string, keyof Surface>> = {
  row: { contentBackgroundColor: 'background' },
  column: { backgroundColor: 'background' },
  text: { color: 'text' },
  heading: { color: 'heading' },
  field: { color: 'text', labelColor: 'muted' },
  menu: { color: 'link' },
  divider: { color: 'border' },
  table: { color: 'text', headerColor: 'heading', borderColor: 'border' },
  repeater: { color: 'text', headerColor: 'heading', borderColor: 'border' },
  timer: { labelColor: 'muted' },
};

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Deep merge for theme parts: objects merge key by key, everything else is replaced. */
function deepMerge<T>(a: T, b: unknown): T {
  if (b === undefined) return a;
  if (!isObj(a) || !isObj(b)) return clone(b) as T;
  const out: Record<string, any> = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = k in out ? deepMerge(out[k], v) : clone(v);
  return out as T;
}

/** Put a child theme on top of a parent: tokens, surfaces and variants merge; web fonts add up. */
export function mergeThemes(parent: ThemeContent, child: ThemeContent): ThemeContent {
  const fonts = new Map<string, WebFont>();
  for (const f of [...(parent.webFonts ?? []), ...(child.webFonts ?? [])]) fonts.set(f.name, f);
  return {
    name: child.name ?? parent.name,
    tokens: deepMerge(parent.tokens ?? {}, child.tokens),
    dark: child.dark === null ? null : deepMerge(parent.dark ?? null, child.dark) ?? null,
    surfaces: deepMerge(parent.surfaces ?? {}, child.surfaces),
    elements: mergeElements(parent.elements ?? {}, child.elements ?? {}),
    webFonts: [...fonts.values()],
  };
}

/** Variants replace keys one by one, except that a variant set to {} in the child clears nothing. */
function mergeElements(a: ThemeElements, b: ThemeElements): ThemeElements {
  const out: ThemeElements = clone(a);
  for (const [el, variants] of Object.entries(b)) {
    out[el] = out[el] ?? {};
    for (const [name, style] of Object.entries(variants ?? {})) out[el][name] = { ...(out[el][name] ?? {}), ...clone(style) };
  }
  return out;
}

/**
 * Turn theme content (already merged with its parents) into a theme ready to
 * apply: the base theme underneath, template overrides on top.
 */
export function resolveTheme(
  theme: ThemeContent | null | undefined,
  opts: { id?: string; overrides?: Record<string, Record<string, TokenValue>> | null; sources?: { themeId: string; version: number }[] } = {}
): ResolvedTheme {
  let merged = mergeThemes(BASE_THEME, theme ?? {});
  if (opts.overrides) merged = { ...merged, tokens: deepMerge(merged.tokens ?? {}, opts.overrides) };
  const tokens = merged.tokens as ThemeTokens;
  const r = tokenResolver(tokens);
  const surfaces: Record<string, Surface> = {};
  const fallback = (BASE_THEME.surfaces.default ?? {}) as Surface;
  for (const [name, s] of Object.entries(merged.surfaces ?? {})) surfaces[name] = r.value({ ...fallback, ...s }) as Surface;
  return {
    id: opts.id ?? 'base',
    name: merged.name ?? 'Theme',
    tokens,
    dark: merged.dark?.color ? { ...merged.dark.color } : null,
    surfaces,
    surfaceRefs: Object.fromEntries(Object.entries(merged.surfaces ?? {}).map(([k, v]) => [k, { ...fallback, ...v }])),
    elements: merged.elements ?? {},
    webFonts: merged.webFonts ?? [],
    sources: opts.sources ?? [],
  };
}

export interface ApplyThemeResult {
  design: EmailDesign;
  warnings: string[];
  theme: ResolvedTheme;
}

const safeName = (s: string) => s.replace(/[^\w-]/g, '');

/**
 * Fill a design's style values from a theme and swap tokens for values. The
 * result is a plain design for the renderer (or a canvas); ids are kept.
 * Pass a ResolvedTheme, theme content, or nothing for the base theme. The
 * design's own theme overrides are applied when theme content is passed.
 */
export function applyTheme(design: EmailDesign, theme?: ResolvedTheme | ThemeContent | null): ApplyThemeResult {
  const t: ResolvedTheme = theme && 'sources' in theme && 'surfaces' in theme && (theme as ResolvedTheme).tokens?.color
    ? (theme as ResolvedTheme)
    : resolveTheme(theme as ThemeContent | null, { id: design.theme?.themeId, overrides: design.theme?.overrides ?? null });
  const r = tokenResolver(t.tokens);
  const warnings: string[] = [];
  const missingVariants = new Set<string>();
  const usedSurfaces = new Set<string>();

  const variantStyle = (el: string, name: string | null | undefined, implicit?: string): ElementStyle | undefined => {
    const variants = t.elements[el] ?? {};
    if (name) {
      if (variants[name]) return variants[name];
      missingVariants.add(`${el}.${name}`);
    }
    return implicit ? variants[implicit] : undefined;
  };
  const surfaceOf = (name: string | null | undefined): Surface | null => {
    if (!name) return null;
    const s = t.surfaces[name];
    if (!s) {
      warnings.push(`Theme has no surface "${name}"; the default colours are used.`);
      return null;
    }
    usedSurfaces.add(name);
    return s;
  };

  /** The cascade for one node's props. */
  const style = <P extends Record<string, any>>(el: string, props: P, defaults: Record<string, any>, variant: ElementStyle | undefined, surface: Surface | null, keys?: string[]): P => {
    const base = t.elements[el]?.default ?? {};
    const out: Record<string, any> = { ...props };
    const all = keys ?? Object.keys({ ...defaults, ...props }).filter((k) => !CONTENT_KEYS.has(k));
    for (const k of all) {
      const own = props[k];
      const unset = own === undefined || own === '' || (k in defaults && same(own, defaults[k]));
      let v: unknown = own;
      if (unset) {
        if (variant && k in variant) v = variant[k];
        else if (surface && SURFACE_MAP[el]?.[k]) v = surface[SURFACE_MAP[el][k]];
        else if (k in base) v = base[k];
        else if (own === undefined) v = defaults[k];
      }
      out[k] = coerce(r.value(v), defaults[k]);
    }
    return out as P;
  };

  // Body.
  const bodyDefaults = defaultBody() as unknown as Record<string, any>;
  const body = style('body', design.body as unknown as Record<string, any>, bodyDefaults, undefined, null, BODY_STYLE_KEYS) as unknown as BodyProps;
  if (t.webFonts.length) {
    const fonts = new Map((body.webFonts ?? []).map((f) => [f.name, f]));
    for (const f of t.webFonts) if (!fonts.has(f.name)) fonts.set(f.name, f);
    body.webFonts = [...fonts.values()];
  }
  if (!body.darkMode && t.dark) {
    const dr = tokenResolver({ ...t.tokens, color: { ...t.tokens.color, ...t.dark } });
    body.darkMode = {
      backgroundColor: String(dr.get('color', 'background') ?? '#0f1420'),
      contentBackgroundColor: String(dr.get('color', 'surface') ?? '#1a2133'),
      textColor: String(dr.get('color', 'text') ?? '#e6e9f0'),
      linkColor: String(dr.get('color', 'link') ?? '#8ab4f8'),
    };
  }

  // Groups.
  const groups: Record<string, RowGroup> = {};
  const groupSurface: Record<string, string | null> = {};
  for (const [id, g] of Object.entries(design.groups ?? {})) {
    const v = variantStyle('group', g.variant, 'default');
    const name = g.surface ?? (v?.surface as string | undefined) ?? null;
    groupSurface[id] = name;
    const gap = g.variant && v && 'gap' in v ? v.gap : g.gap;
    groups[id] = { ...g, gap: Number(r.value(gap)) || 0 };
  }

  const blockOut = (b: Block, surface: Surface | null): Block => {
    const implicit = b.type === 'heading' ? `h${(b.props as { level?: number }).level ?? 1}` : 'default';
    const v = variantStyle(b.type, b.variant, implicit === 'default' ? undefined : implicit);
    const props = style(b.type, b.props as Record<string, any>, defaultProps(b.type as BlockType) as Record<string, any>, v, surface);
    return { ...b, props } as Block;
  };

  const rows: Row[] = design.rows.map((row) => {
    if (row.component) return row;
    const v = variantStyle('row', row.variant, 'default');
    const surfaceName = row.surface ?? (v?.surface as string | undefined) ?? (row.group ? groupSurface[row.group] : null) ?? null;
    const rowSurface = surfaceOf(surfaceName);
    const props = style('row', row.props as unknown as Record<string, any>, defaultRowProps() as unknown as Record<string, any>, v, rowSurface);
    const columns: Column[] = row.columns.map((c) => {
      const cv = variantStyle('column', c.variant, 'default');
      const cName = c.surface ?? (cv?.surface as string | undefined) ?? null;
      const cSurface = surfaceOf(cName);
      const cprops = style('column', c.props as unknown as Record<string, any>, defaultColumnProps() as unknown as Record<string, any>, cv, cSurface);
      const inner = cSurface ?? rowSurface;
      return { ...c, surface: cName, props: cprops as unknown as Column['props'], blocks: c.blocks.map((b) => blockOut(b, inner)) };
    });
    return { ...row, surface: surfaceName, props: props as unknown as Row['props'], columns };
  });

  for (const m of missingVariants) warnings.push(`Theme has no variant "${m}"; its default style is used.`);
  for (const m of r.missing) warnings.push(`Theme has no token ${m}.`);
  const css = surfaceCss(t, usedSurfaces);
  if (css) body.customCss = `${css}\n${body.customCss ?? ''}`.trim();
  return { design: { ...design, body, rows, ...(design.groups ? { groups } : {}) }, warnings, theme: t };
}

/** Link colours per surface, and surface colours for dark mode. */
function surfaceCss(t: ResolvedTheme, used: Set<string>): string {
  if (!used.size) return '';
  const light: string[] = [];
  const dark: string[] = [];
  const dr = t.dark ? tokenResolver({ ...t.tokens, color: { ...t.tokens.color, ...t.dark } }) : null;
  for (const name of used) {
    const s = t.surfaces[name];
    const cls = `.eb-s-${safeName(name)}`;
    light.push(`${cls} a { color: ${s.link}; }`);
    if (dr && t.dark) {
      // Only surfaces built from tokens change in dark mode; fixed colours (brand, inverse) stay.
      const raw = { ...(t.surfaceRefs[name] ?? {}) } as Partial<Surface>;
      const ds = dr.value(raw) as Partial<Surface>;
      if (ds.background && ds.background !== s.background) {
        const rule = (pre: string) =>
          `${pre}${cls}, ${pre}${cls} > table { background: ${ds.background} !important; background-color: ${ds.background} !important; }
        ${pre}${cls} div, ${pre}${cls} p, ${pre}${cls} li, ${pre}${cls} td, ${pre}${cls} h1, ${pre}${cls} h2, ${pre}${cls} h3, ${pre}${cls} h4 { color: ${ds.text} !important; }
        ${pre}${cls} a { color: ${ds.link} !important; }`;
        dark.push(rule(''), rule('[data-ogsc] '));
      }
    }
  }
  const darkCss = dark.length ? `@media (prefers-color-scheme: dark) { ${dark.filter((_, i) => i % 2 === 0).join('\n')} }\n${dark.filter((_, i) => i % 2 === 1).join('\n')}` : '';
  return [light.join('\n'), darkCss].filter(Boolean).join('\n');
}

/** Match the type the prop expects: 16 → "16px" for paddings, "18" → 18 for sizes. */
function coerce(v: unknown, def: unknown): unknown {
  if (typeof def === 'string' && typeof v === 'number') return `${v}px`;
  if (typeof def === 'number' && typeof v === 'string' && /^-?\d+(\.\d+)?(px)?$/.test(v.trim())) return parseFloat(v);
  return v;
}

/** True when anything in the design refers to a theme token. */
export function designUsesTokens(design: EmailDesign): boolean {
  return hasTokenRef(design.body) || design.rows.some((r) => hasTokenRef(r.props) || r.columns.some((c) => hasTokenRef(c.props) || c.blocks.some((b) => hasTokenRef(stylePart(b.props as unknown as Record<string, unknown>)))));
}

function stylePart(props: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props)) if (!CONTENT_KEYS.has(k)) out[k] = v;
  return out;
}

/** The style keys a theme may set for an element ("button", "row", "body"...). */
export function styleKeys(el: string): string[] {
  if (el === 'body') return [...BODY_STYLE_KEYS];
  if (el === 'row') return Object.keys(defaultRowProps()).filter((k) => !CONTENT_KEYS.has(k));
  if (el === 'column') return Object.keys(defaultColumnProps()).filter((k) => !CONTENT_KEYS.has(k));
  if (el === 'group') return ['gap'];
  return Object.keys(defaultProps(el as BlockType) ?? {}).filter((k) => !CONTENT_KEYS.has(k));
}

export type { TokenResolver };
