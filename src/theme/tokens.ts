import type { ThemeTokens, TokenValue } from './types';

/** "{color.primary}" — single braces, so it never clashes with {{merge tags}}. */
const REF = /(?<!\{)\{([a-zA-Z][\w-]*)\.([\w-]+)\}(?!\})/g;
const WHOLE = /^\s*\{([a-zA-Z][\w-]*)\.([\w-]+)\}\s*$/;

export function isTokenRef(v: unknown): v is string {
  return typeof v === 'string' && WHOLE.test(v);
}

/** True when the value is, or contains, a token reference. */
export function hasTokenRef(v: unknown): boolean {
  if (typeof v === 'string') {
    REF.lastIndex = 0;
    return REF.test(v);
  }
  if (Array.isArray(v)) return v.some(hasTokenRef);
  if (v && typeof v === 'object') return Object.values(v).some(hasTokenRef);
  return false;
}

/** "{color.primary}" for a group and name. */
export const tokenRef = (group: string, name: string) => `{${group}.${name}}`;

export interface TokenResolver {
  /** Swap every token reference in a value (deep) for its value. */
  value: <T>(v: T) => T;
  /** One token, or undefined when the theme has none. */
  get: (group: string, name: string) => TokenValue | undefined;
  /** Token references that had no value. */
  missing: Set<string>;
}

export function tokenResolver(tokens: ThemeTokens | Record<string, Record<string, TokenValue>>): TokenResolver {
  const missing = new Set<string>();
  const lookup = (group: string, name: string, depth: number): TokenValue | undefined => {
    const v = tokens[group]?.[name];
    if (v === undefined) {
      missing.add(`{${group}.${name}}`);
      return undefined;
    }
    if (typeof v === 'string' && depth < 6 && v.includes('{')) return str(v, depth + 1);
    return v;
  };
  const str = (s: string, depth: number): TokenValue => {
    const whole = WHOLE.exec(s);
    if (whole) {
      const v = lookup(whole[1], whole[2], depth);
      return v === undefined ? s : v;
    }
    return s.replace(REF, (m, g: string, n: string) => {
      const v = lookup(g, n, depth);
      if (v === undefined) return m;
      return typeof v === 'number' ? `${v}px` : v;
    });
  };
  const value = (v: any): any => {
    if (typeof v === 'string') return v.includes('{') ? str(v, 0) : v;
    if (Array.isArray(v)) return v.map(value);
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) out[k] = value(x);
      return out;
    }
    return v;
  };
  return { value, get: (g, n) => lookup(g, n, 0), missing };
}

/** Every token as a flat list, e.g. for pickers: { group: "color", name: "primary", ref: "{color.primary}", value: "#0a66c2" }. */
export function listTokens(tokens: ThemeTokens): { group: string; name: string; ref: string; value: TokenValue }[] {
  const r = tokenResolver(tokens);
  const out: { group: string; name: string; ref: string; value: TokenValue }[] = [];
  for (const [group, entries] of Object.entries(tokens)) {
    for (const name of Object.keys(entries ?? {})) out.push({ group, name, ref: tokenRef(group, name), value: r.get(group, name) as TokenValue });
  }
  return out;
}
