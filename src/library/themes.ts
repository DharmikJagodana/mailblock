/**
 * Theme versions on top of your ThemeStore: get a theme at a version or tag,
 * publish, tag, follow `extends`, and find which templates use a theme.
 */
import { MailblocksError } from '../api/functions';
import type { EmailDesign, ThemeRef, VersionSpec } from '../schema/types';
import { mergeThemes, resolveTheme } from '../theme/apply';
import type { ResolvedTheme, ThemeContent } from '../theme/types';
import { validateTheme } from '../theme/zod';
import type { SaveInfo, TemplateStore, ThemeSource, ThemeStore, ThemeVersion } from './types';
import { checkTagName, resolveVersion } from './versions';

async function themeInfo(store: Pick<ThemeStore, 'getTheme'>, id: string) {
  const t = await store.getTheme(id);
  if (!t) throw new MailblocksError('not_found', `No theme "${id}".`);
  return t;
}

/** A theme at "latest", a number, "v3" or a tag. */
export async function getThemeAt(store: ThemeSource, id: string, spec: VersionSpec = 'latest'): Promise<ThemeVersion> {
  const n = resolveVersion(await themeInfo(store, id), spec);
  const v = await store.getThemeVersion(id, n);
  if (!v) throw new MailblocksError('not_found', `Theme "${id}" version ${n} was not found.`);
  return v;
}

/** Save a new theme version after checking it. */
export async function publishTheme(store: ThemeStore, id: string, theme: ThemeContent, info: SaveInfo = {}): Promise<ThemeVersion> {
  const check = validateTheme(theme);
  if (!check.ok) throw new MailblocksError('invalid_input', `Theme is not valid: ${check.issues.map((i) => `${i.path || '(root)'}: ${i.message}`).join('; ')}`);
  if (theme.extends?.themeId === id) throw new MailblocksError('invalid_input', 'A theme cannot extend itself.');
  return store.createThemeVersion(id, theme, info);
}

export async function tagThemeVersion(store: ThemeStore, id: string, tag: string, spec: VersionSpec | null): Promise<number | null> {
  checkTagName(tag);
  const n = spec === null ? null : resolveVersion(await themeInfo(store, id), spec);
  await store.setThemeTag(id, tag, n);
  return n;
}

/**
 * Load a theme at a version, follow `extends` (up to 3 levels), apply the
 * template's token overrides and return it ready for applyTheme or render.
 */
export async function loadTheme(store: ThemeSource, ref: Pick<ThemeRef, 'themeId'> & Partial<Pick<ThemeRef, 'version' | 'overrides'>>): Promise<ResolvedTheme> {
  const chain: ThemeVersion[] = [];
  let next: { themeId: string; version?: VersionSpec } | null | undefined = { themeId: ref.themeId, version: ref.version ?? 'latest' };
  while (next) {
    if (chain.length > 3) throw new MailblocksError('not_allowed', `Theme "${ref.themeId}" extends too many levels (3 at most).`);
    if (chain.some((c) => c.themeId === next!.themeId)) throw new MailblocksError('not_allowed', `Theme "${next.themeId}" extends itself through another theme.`);
    const v = await getThemeAt(store, next.themeId, next.version ?? 'latest');
    chain.push(v);
    next = v.theme.extends;
  }
  const merged = chain.reverse().reduce<ThemeContent>((acc, v) => mergeThemes(acc, v.theme), {});
  return resolveTheme(merged, { id: ref.themeId, overrides: ref.overrides ?? null, sources: chain.map((v) => ({ themeId: v.themeId, version: v.version })) });
}

/** Load the theme a design points at, or null when it has none. */
export function loadDesignTheme(store: ThemeSource, design: EmailDesign): Promise<ResolvedTheme | null> {
  return design.theme?.themeId ? loadTheme(store, design.theme) : Promise.resolve(null);
}

export interface ThemeUsage {
  templateId: string;
  templateVersion: number;
  requested: VersionSpec;
  resolvesTo: number | null;
  /** True when the template changes some tokens locally. */
  hasOverrides: boolean;
}

/** Which templates use a theme (latest version of each, or every version), and which theme version each gets. */
export async function findThemeUsages(templates: TemplateStore, themes: Pick<ThemeStore, 'getTheme'>, themeId: string, opts: { allVersions?: boolean } = {}): Promise<ThemeUsage[]> {
  const meta = await themes.getTheme(themeId);
  const out: ThemeUsage[] = [];
  for (const t of await templates.listTemplates()) {
    const versions = opts.allVersions ? Array.from({ length: t.latestVersion }, (_, i) => i + 1) : [t.latestVersion];
    for (const n of versions) {
      const tv = await templates.getTemplateVersion(t.id, n);
      const ref = tv?.design.theme;
      if (!ref || ref.themeId !== themeId) continue;
      let resolvesTo: number | null = null;
      try {
        resolvesTo = meta ? resolveVersion(meta, ref.version) : null;
      } catch {
        resolvesTo = null;
      }
      out.push({ templateId: t.id, templateVersion: n, requested: ref.version, resolvesTo, hasOverrides: !!ref.overrides && Object.keys(ref.overrides).length > 0 });
    }
  }
  return out;
}
