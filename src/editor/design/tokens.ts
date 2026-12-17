/**
 * The editor's design system. Every colour, size, radius, shadow and timing the
 * editor UI uses is a token here, exposed as a CSS custom property (--mb-*).
 * styles.css only reads tokens, so a theme is just a set of token values:
 * pass one to <EmailEditor appearance={{ theme }}>, or set the variables in your
 * own CSS on .mb-editor (or [data-mb-theme="your-name"]).
 *
 * These tokens style the editor's chrome, not the email. The email's look comes
 * from email themes (@mailblock/core/theme).
 */

export interface EditorColorTokens {
  /** Workspace behind the canvas. */
  bg: string;
  /** Panels: top bar, sidebar, inspector, modals. */
  surface: string;
  /** Inputs, cards, buttons. */
  surfaceRaised: string;
  /** Wells: segmented controls, table headers, number steppers. */
  surfaceSunken: string;
  /** Hover background for rows, list items and ghost buttons. */
  surfaceHover: string;
  border: string;
  borderStrong: string;
  /** Edge of inputs, selects and toggles: at least 3:1 against the surface (WCAG 1.4.11). */
  borderInput: string;
  text: string;
  textMuted: string;
  /** Labels in forms. */
  textLabel: string;
  /** Placeholders and empty hints. */
  textSubtle: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  /** Accent used as text or icon colour on surfaces (links, active tabs). */
  accentText: string;
  /** Text and icons on accent, data, danger and inverse backgrounds. */
  onAccent: string;
  /** Hover tint on accent-coloured toolbars. */
  onAccentHover: string;
  /** Focus ring. */
  focus: string;
  /** Data-bound blocks, repeating groups, merge tags. */
  data: string;
  dataSoft: string;
  /** Data colour used as text on surfaces and dataSoft. */
  dataText: string;
  danger: string;
  dangerSoft: string;
  dangerText: string;
  warning: string;
  warningSoft: string;
  warningText: string;
  /** Linked central components. */
  component: string;
  componentSoft: string;
  componentText: string;
  /** Canvas outlines. */
  outlineHover: string;
  outlineColumn: string;
  outlineColumnSelected: string;
  outlineBody: string;
  /** Dark floating toolbars (rich text). */
  inverse: string;
  /** Neutral badges on the canvas. */
  badge: string;
  /** Modal backdrop. */
  overlay: string;
  /** Tile pattern behind transparent images. */
  checker: string;
}

export interface EditorTokens {
  color: EditorColorTokens;
  font: {
    family: string;
    mono: string;
    /** 10px badges, 11px hints, 12px controls, 13px base, 14px headings, 16px titles. */
    size: { xs: string; sm: string; md: string; base: string; lg: string; xl: string };
    weight: { regular: number; medium: number; semibold: number; bold: number };
    lineHeight: string;
  };
  radius: { xs: string; sm: string; md: string; lg: string; xl: string; full: string };
  /** 4px grid. */
  space: { 1: string; 2: string; 3: string; 4: string; 5: string; 6: string; 8: string; 10: string };
  /** sm: controls; md: floating toolbars; lg: menus and drawers; xl: modals. */
  shadow: { sm: string; md: string; lg: string; xl: string };
  layout: {
    sidebarWidth: string;
    inspectorWidth: string;
    topbarHeight: string;
    /** Width of the sidebar and inspector when they slide over the canvas on narrow screens. */
    drawerWidth: string;
  };
  control: { height: string; paddingX: string; paddingY: string };
  motion: { fast: string; base: string; slow: string };
}

/** Deep partial, for themes that only change a few tokens. */
export type EditorTokenOverrides = {
  [K in keyof EditorTokens]?: Partial<{ [P in keyof EditorTokens[K]]: EditorTokens[K][P] extends object ? Partial<EditorTokens[K][P]> : EditorTokens[K][P] }>;
};

const shared = {
  font: {
    family: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
    mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    size: { xs: '11px', sm: '12px', md: '13px', base: '14px', lg: '16px', xl: '18px' },
    weight: { regular: 400, medium: 500, semibold: 600, bold: 600 },
    lineHeight: '1.5',
  },
  radius: { xs: '4px', sm: '6px', md: '8px', lg: '10px', xl: '14px', full: '999px' },
  space: { 1: '4px', 2: '8px', 3: '12px', 4: '16px', 5: '20px', 6: '24px', 8: '32px', 10: '40px' },
  layout: { sidebarWidth: '272px', inspectorWidth: '336px', topbarHeight: '52px', drawerWidth: '340px' },
  control: { height: '36px', paddingX: '12px', paddingY: '6px' },
  motion: { fast: '.12s', base: '.18s', slow: '.26s' },
};

export const lightTokens: EditorTokens = {
  ...shared,
  color: {
    bg: '#eceef2',
    surface: '#ffffff',
    surfaceRaised: '#ffffff',
    surfaceSunken: '#f1f3f6',
    surfaceHover: '#f4f5f8',
    border: '#e4e7ec',
    borderStrong: '#cfd4dc',
    borderInput: '#8a94a6',
    text: '#111827',
    textMuted: '#556070',
    textLabel: '#344054',
    textSubtle: '#6b7586',
    accent: '#4f46e5',
    accentHover: '#4338ca',
    accentSoft: '#eef0ff',
    accentText: 'var(--mb-color-accent)',
    onAccent: '#ffffff',
    onAccentHover: 'rgba(255, 255, 255, .18)',
    focus: 'rgba(79, 70, 229, .22)',
    data: '#0f766e',
    dataSoft: '#e6f6f4',
    dataText: 'var(--mb-color-data)',
    danger: '#e11d48',
    dangerSoft: '#ffe9ee',
    dangerText: '#be123c',
    warning: '#f59e0b',
    warningSoft: '#fff5e0',
    warningText: '#92570a',
    component: '#7c3aed',
    componentSoft: '#f3edff',
    componentText: '#6d28d9',
    outlineHover: '#a5abf5',
    outlineColumn: '#c9ccf8',
    outlineColumnSelected: '#8b8ff0',
    outlineBody: '#b9bdf3',
    inverse: '#111827',
    badge: '#475467',
    overlay: 'rgba(16, 24, 40, .5)',
    checker: '#eef0f3',
  },
  shadow: {
    sm: '0 1px 2px rgba(16, 24, 40, .06)',
    md: '0 1px 2px rgba(16, 24, 40, .06), 0 4px 10px rgba(16, 24, 40, .10)',
    lg: '0 2px 6px rgba(16, 24, 40, .06), 0 12px 28px rgba(16, 24, 40, .14)',
    xl: '0 8px 16px rgba(16, 24, 40, .08), 0 24px 64px rgba(16, 24, 40, .24)',
  },
};

export const darkTokens: EditorTokens = {
  ...shared,
  color: {
    bg: '#0b0d12',
    surface: '#14171e',
    surfaceRaised: '#1b1f28',
    surfaceSunken: '#0f1218',
    surfaceHover: '#232836',
    border: '#262b37',
    borderStrong: '#363d4d',
    borderInput: '#6b7385',
    text: '#e7e9ee',
    textMuted: '#98a0b0',
    textLabel: '#c1c7d2',
    textSubtle: '#7d8698',
    accent: '#5b5ff0',
    accentHover: '#6d72f6',
    accentSoft: '#22254d',
    accentText: '#a5b4fc',
    onAccent: '#ffffff',
    onAccentHover: 'rgba(255, 255, 255, .18)',
    focus: 'rgba(129, 140, 248, .32)',
    data: '#0d7d72',
    dataSoft: '#0f2e2b',
    dataText: '#5eead4',
    danger: '#e11d48',
    dangerSoft: '#3a1520',
    dangerText: '#fda4af',
    warning: '#fbbf24',
    warningSoft: '#352a0c',
    warningText: '#fcd34d',
    component: '#a78bfa',
    componentSoft: '#2a1f45',
    componentText: '#c4b5fd',
    outlineHover: '#5a62b8',
    outlineColumn: '#353a73',
    outlineColumnSelected: '#818cf8',
    outlineBody: '#4b5199',
    inverse: '#000000',
    badge: '#363d4d',
    overlay: 'rgba(0, 0, 0, .62)',
    checker: '#232836',
  },
  shadow: {
    sm: '0 1px 2px rgba(0, 0, 0, .4)',
    md: '0 1px 2px rgba(0, 0, 0, .4), 0 4px 12px rgba(0, 0, 0, .45)',
    lg: '0 2px 6px rgba(0, 0, 0, .4), 0 12px 28px rgba(0, 0, 0, .55)',
    xl: '0 8px 16px rgba(0, 0, 0, .45), 0 24px 64px rgba(0, 0, 0, .65)',
  },
};

/** Smaller controls and panels, for dense admin UIs. */
export const compactOverrides: EditorTokenOverrides = {
  font: { size: { xs: '11px', sm: '11.5px', md: '12px', base: '13px', lg: '14px', xl: '16px' } },
  control: { height: '28px', paddingX: '8px', paddingY: '4px' },
  layout: { sidebarWidth: '232px', inspectorWidth: '288px', topbarHeight: '44px' },
};

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** Flatten tokens to CSS custom properties: color.accentSoft → --mb-color-accent-soft. */
export function tokensToCssVars(tokens: EditorTokenOverrides | EditorTokens): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (obj: Record<string, unknown>, path: string[]) => {
    for (const [k, v] of Object.entries(obj)) {
      if (v === undefined || v === null) continue;
      if (typeof v === 'object') walk(v as Record<string, unknown>, [...path, kebab(k)]);
      else out[`--mb-${[...path, kebab(k)].join('-')}`] = String(v);
    }
  };
  walk(tokens as Record<string, unknown>, []);
  return out;
}

/** Merge overrides onto a base token set. */
export function mergeTokens(base: EditorTokens, ...overrides: (EditorTokenOverrides | undefined | null)[]): EditorTokens {
  const out = JSON.parse(JSON.stringify(base)) as EditorTokens;
  for (const o of overrides) {
    if (!o) continue;
    for (const [group, values] of Object.entries(o)) {
      if (!values) continue;
      const target = (out as any)[group];
      for (const [k, v] of Object.entries(values)) {
        if (v && typeof v === 'object' && !Array.isArray(v)) target[k] = { ...target[k], ...v };
        else if (v !== undefined) target[k] = v;
      }
    }
  }
  return out;
}

/** CSS text for a token set on a selector, e.g. for a self-hosted stylesheet. */
export function tokensToCss(tokens: EditorTokenOverrides | EditorTokens, selector = '.mb-editor'): string {
  const vars = tokensToCssVars(tokens);
  return `${selector} {\n${Object.entries(vars).map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}\n`;
}

const SCOPE = ':where(.mb-editor, .mb-scope)';

function block(selector: string, vars: Record<string, string>, indent = '  '): string {
  return `${indent}${selector} {\n${Object.entries(vars).map(([k, v]) => `${indent}  ${k}: ${v};`).join('\n')}\n${indent}}`;
}

/**
 * The stylesheet's token layer: light by default, [data-mb-theme="dark"],
 * [data-mb-theme="system"] (follows the OS) and [data-mb-density="compact"].
 */
export function buildTokenCss(): string {
  const light = { ...tokensToCssVars(lightTokens), '--mb-color-scheme': 'light' };
  const dark = { ...tokensToCssVars({ color: darkTokens.color, shadow: darkTokens.shadow }), '--mb-color-scheme': 'dark' };
  return [
    '@layer mb.tokens {',
    block(SCOPE, light),
    block(`${SCOPE}[data-mb-theme="dark"]`, dark),
    '  @media (prefers-color-scheme: dark) {',
    block(`${SCOPE}[data-mb-theme="system"]`, dark, '    '),
    '  }',
    block(`${SCOPE}[data-mb-density="compact"]`, tokensToCssVars(compactOverrides)),
    '}',
  ].join('\n');
}
