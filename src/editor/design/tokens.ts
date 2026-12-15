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
  text: string;
  textMuted: string;
  /** Labels in forms. */
  textLabel: string;
  /** Placeholders and empty hints. */
  textSubtle: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  /** Text and icons on accent, data, danger and inverse backgrounds. */
  onAccent: string;
  /** Hover tint on accent-coloured toolbars. */
  onAccentHover: string;
  /** Focus ring. */
  focus: string;
  /** Data-bound blocks, repeating groups, merge tags. */
  data: string;
  dataSoft: string;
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
  shadow: { sm: string; md: string; lg: string; xl: string };
  layout: { sidebarWidth: string; inspectorWidth: string };
  control: { height: string; paddingX: string; paddingY: string };
  motion: { fast: string; base: string; slow: string };
}

/** Deep partial, for themes that only change a few tokens. */
export type EditorTokenOverrides = {
  [K in keyof EditorTokens]?: Partial<{ [P in keyof EditorTokens[K]]: EditorTokens[K][P] extends object ? Partial<EditorTokens[K][P]> : EditorTokens[K][P] }>;
};

const shared = {
  font: {
    family: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
    mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    size: { xs: '10px', sm: '11px', md: '12px', base: '13px', lg: '14px', xl: '16px' },
    weight: { regular: 400, medium: 500, semibold: 600, bold: 700 },
    lineHeight: '1.4',
  },
  radius: { xs: '3px', sm: '4px', md: '6px', lg: '8px', xl: '12px', full: '999px' },
  space: { 1: '4px', 2: '8px', 3: '12px', 4: '16px', 5: '20px', 6: '24px', 8: '32px', 10: '40px' },
  layout: { sidebarWidth: '248px', inspectorWidth: '312px' },
  control: { height: '30px', paddingX: '10px', paddingY: '6px' },
  motion: { fast: '.1s', base: '.15s', slow: '.2s' },
};

export const lightTokens: EditorTokens = {
  ...shared,
  color: {
    bg: '#f4f5f7',
    surface: '#ffffff',
    surfaceRaised: '#ffffff',
    surfaceSunken: '#eef0f3',
    surfaceHover: '#f4f5f7',
    border: '#e3e5e8',
    borderStrong: '#c9ccd1',
    text: '#1f2328',
    textMuted: '#6b7280',
    textLabel: '#4b5563',
    textSubtle: '#9aa3b5',
    accent: '#3b5bdb',
    accentHover: '#2f4bc0',
    accentSoft: '#e8edfd',
    onAccent: '#ffffff',
    onAccentHover: 'rgba(255, 255, 255, .18)',
    focus: 'rgba(59, 91, 219, .28)',
    data: '#0f9d76',
    dataSoft: '#e3f6ef',
    danger: '#d6336c',
    dangerSoft: '#fde8ee',
    dangerText: '#b4234f',
    warning: '#f2a900',
    warningSoft: '#fff4db',
    warningText: '#8a5a00',
    component: '#7c3aed',
    componentSoft: '#f1e9ff',
    componentText: '#6d28d9',
    outlineHover: '#9db0f0',
    outlineColumn: '#c3cdf2',
    outlineColumnSelected: '#7f95e6',
    outlineBody: '#b9c3e8',
    inverse: '#1f2328',
    badge: '#4b5563',
    overlay: 'rgba(17, 24, 39, .55)',
    checker: '#eef0f3',
  },
  shadow: {
    sm: '0 1px 2px rgba(0, 0, 0, .08)',
    md: '0 2px 8px rgba(0, 0, 0, .15)',
    lg: '0 8px 24px rgba(0, 0, 0, .16)',
    xl: '0 20px 60px rgba(0, 0, 0, .3)',
  },
};

export const darkTokens: EditorTokens = {
  ...shared,
  color: {
    bg: '#0f1115',
    surface: '#171a21',
    surfaceRaised: '#1f232c',
    surfaceSunken: '#12151b',
    surfaceHover: '#252a35',
    border: '#2c313c',
    borderStrong: '#3d4452',
    text: '#e6e8ec',
    textMuted: '#9aa1ad',
    textLabel: '#b8bec9',
    textSubtle: '#6b7280',
    accent: '#6d8bff',
    accentHover: '#859dff',
    accentSoft: '#1f2a4d',
    onAccent: '#ffffff',
    onAccentHover: 'rgba(255, 255, 255, .18)',
    focus: 'rgba(109, 139, 255, .35)',
    data: '#2fc596',
    dataSoft: '#12322a',
    danger: '#f0628f',
    dangerSoft: '#3a1622',
    dangerText: '#ff8fb1',
    warning: '#f5b93a',
    warningSoft: '#3a2c0c',
    warningText: '#f5c86a',
    component: '#a78bfa',
    componentSoft: '#2a1f45',
    componentText: '#c4b5fd',
    outlineHover: '#5468b8',
    outlineColumn: '#36427a',
    outlineColumnSelected: '#6d8bff',
    outlineBody: '#4a5699',
    inverse: '#000000',
    badge: '#3d4452',
    overlay: 'rgba(0, 0, 0, .65)',
    checker: '#252a35',
  },
  shadow: {
    sm: '0 1px 2px rgba(0, 0, 0, .4)',
    md: '0 2px 8px rgba(0, 0, 0, .5)',
    lg: '0 8px 24px rgba(0, 0, 0, .55)',
    xl: '0 20px 60px rgba(0, 0, 0, .6)',
  },
};

/** Smaller controls and panels, for dense admin UIs. */
export const compactOverrides: EditorTokenOverrides = {
  font: { size: { xs: '10px', sm: '10.5px', md: '11.5px', base: '12px', lg: '13px', xl: '15px' } },
  control: { height: '26px', paddingX: '8px', paddingY: '4px' },
  layout: { sidebarWidth: '220px', inspectorWidth: '280px' },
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
