import type { Cached, ComponentCatalog, PageRequest, ThemeCatalog } from '../types/library';
import type { CacheEntry } from '../types/internal';

/** How long the cache keeps reads that can change (lists, info with tags and latest version). */
export const CATALOG_CACHE_MS = 30_000;

const pageKey = (p?: PageRequest) => (p ? `${p.cursor ?? ''}:${p.limit}` : 'all');

function memo(ttl: number, now: () => number) {
  const entries = new Map<string, CacheEntry>();
  return {
    /** Same key while a read is running or still fresh: the same promise. A failed read is not kept. */
    get<T>(key: string, load: () => Promise<T>, forever = false): Promise<T> {
      const hit = entries.get(key);
      if (hit && (forever || now() - hit.at < ttl)) return hit.value as Promise<T>;
      const value = load();
      entries.set(key, { at: now(), value });
      value.catch(() => entries.get(key)?.value === value && entries.delete(key));
      return value;
    },
    clear(id?: string) {
      if (id === undefined) return entries.clear();
      for (const k of [...entries.keys()]) if (k.startsWith('list|') || k.split('|')[1] === id) entries.delete(k);
    },
  };
}

/**
 * Wraps your component catalog so the same read isn't asked for twice.
 * Versions never change, so they are kept for good; component info and lists
 * for `ttlMs` (default 30 seconds). Calls already running are shared.
 * The editor wraps the catalog you pass it with this.
 */
export function cachedComponents(catalog: ComponentCatalog, opts: { ttlMs?: number; now?: () => number } = {}): Cached<ComponentCatalog> {
  const m = memo(opts.ttlMs ?? CATALOG_CACHE_MS, opts.now ?? Date.now);
  return {
    listComponents: (page) => m.get(`list||${pageKey(page)}`, () => catalog.listComponents(page)),
    getComponent: (id) => m.get(`info|${id}`, () => catalog.getComponent(id)),
    listComponentVersions: (id, page) => m.get(`versions|${id}|${pageKey(page)}`, () => catalog.listComponentVersions(id, page)),
    getComponentVersion: (id, version) => m.get(`version|${id}|${version}`, () => catalog.getComponentVersion(id, version), true),
    clear: (id) => m.clear(id),
  };
}

/** The same for themes. */
export function cachedThemes(catalog: ThemeCatalog, opts: { ttlMs?: number; now?: () => number } = {}): Cached<ThemeCatalog> {
  const m = memo(opts.ttlMs ?? CATALOG_CACHE_MS, opts.now ?? Date.now);
  return {
    listThemes: (page) => m.get(`list||${pageKey(page)}`, () => catalog.listThemes(page)),
    getTheme: (id) => m.get(`info|${id}`, () => catalog.getTheme(id)),
    listThemeVersions: (id, page) => m.get(`versions|${id}|${pageKey(page)}`, () => catalog.listThemeVersions(id, page)),
    getThemeVersion: (id, version) => m.get(`version|${id}|${version}`, () => catalog.getThemeVersion(id, version), true),
    clear: (id) => m.clear(id),
  };
}
