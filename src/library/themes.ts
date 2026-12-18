/**
 * Reading themes from the catalog your app provides: get a theme at a
 * version or tag and follow `extends`. Nothing here saves.
 */
import type { EmailDesign, ResolvedTheme, ThemeContent, ThemeRef, ThemeSource, ThemeVersion, VersionSpec } from '../types';
import { MailblocksError } from '../api/functions';
import { mergeThemes, resolveTheme } from '../theme/apply';
import { resolveVersion } from './versions';
import { ErrorText } from '../catalog';
import { ErrorCode } from '../types/enums';

async function themeInfo(store: Pick<ThemeSource, 'getTheme'>, id: string) {
  const t = await store.getTheme(id);
  if (!t) throw new MailblocksError(ErrorCode.NotFound, ErrorText.noTheme(id));
  return t;
}

/** A theme at "latest", a number, "v3" or a tag. */
export async function getThemeAt(store: ThemeSource, id: string, spec: VersionSpec = 'latest'): Promise<ThemeVersion> {
  const n = resolveVersion(await themeInfo(store, id), spec);
  const v = await store.getThemeVersion(id, n);
  if (!v) throw new MailblocksError(ErrorCode.NotFound, ErrorText.noThemeVersion(id, n));
  return v;
}

/**
 * Load a theme at a version, follow `extends` (up to 3 levels), apply the
 * template's token overrides and return it ready for applyTheme or render.
 */
export async function loadTheme(store: ThemeSource, ref: Pick<ThemeRef, 'themeId'> & Partial<Pick<ThemeRef, 'version' | 'overrides'>>): Promise<ResolvedTheme> {
  const chain: ThemeVersion[] = [];
  let next: { themeId: string; version?: VersionSpec } | null | undefined = { themeId: ref.themeId, version: ref.version ?? 'latest' };
  while (next) {
    if (chain.length > 3) throw new MailblocksError(ErrorCode.NotAllowed, ErrorText.themeTooDeep(ref.themeId));
    if (chain.some((c) => c.themeId === next!.themeId)) throw new MailblocksError(ErrorCode.NotAllowed, ErrorText.themeExtendsItself(next.themeId));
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
