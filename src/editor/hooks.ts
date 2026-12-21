import type { VersionSpec } from "../types/design";
import type { AsyncState } from "../types/editor";
import type { ComponentCatalog, ComponentInfo, ComponentVersion, ListResult, PageRequest, ThemeCatalog, ThemeVersion } from "../types/library";
import type { ResolvedTheme } from "../types/theme";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { EditorContext } from './context';
import { EditorErrorSource } from '../types/enums';
import { getThemeAt, loadTheme } from '../library/themes';
import { getComponentAt } from '../library/manage';
import { allPages, asPage } from '../library/versions';

/** Run an async loader and keep its result; reloads when deps change. */
export function useAsync<T>(load: (() => Promise<T>) | null, deps: unknown[]): AsyncState<T> {
  const [state, setState] = useState<{ data: T | undefined; loading: boolean; error: Error | null }>({ data: undefined, loading: !!load, error: null });
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  // Inside the editor, a failed load from your catalog or version source also goes to onError.
  const reportError = useContext(EditorContext)?.reportError;
  const report = useRef(reportError);
  report.current = reportError;
  useEffect(() => {
    const fn = loadRef.current;
    if (!fn) {
      setState({ data: undefined, loading: false, error: null });
      return;
    }
    let live = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    fn().then(
      (data) => live && setState({ data, loading: false, error: null }),
      (error) => {
        if (!live) return;
        report.current?.(EditorErrorSource.Load, error);
        setState({ data: undefined, loading: false, error: error instanceof Error ? error : new Error(String(error)) });
      }
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}

/**
 * A list loaded a page at a time: `data` holds every item loaded so far,
 * `loadMore()` asks for the next page. A source that returns an array has one page.
 */
export function usePagedList<T>(list: ((page: PageRequest) => ListResult<T>) | null, deps: unknown[], pageSize = 50) {
  const reportError = useContext(EditorContext)?.reportError;
  const first = useAsync(list ? () => list({ limit: pageSize }).then(asPage) : null, [...deps, pageSize]);
  const [more, setMore] = useState<{ items: T[]; next?: string | null; loading: boolean; failed: boolean }>({ items: [], loading: false, failed: false });
  useEffect(() => setMore({ items: [], loading: false, failed: false }), [first.data]);
  const next = more.next === undefined ? first.data?.next : more.next;
  const loadMore = useCallback(async () => {
    if (!list || !next || more.loading) return;
    setMore((m) => ({ ...m, loading: true, failed: false }));
    try {
      const page = asPage(await list({ cursor: next, limit: pageSize }));
      setMore((m) => ({ items: [...m.items, ...page.items], next: page.next ?? null, loading: false, failed: false }));
    } catch (e) {
      reportError?.(EditorErrorSource.Load, e);
      setMore((m) => ({ ...m, loading: false, failed: true }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next, more.loading, pageSize, ...deps]);
  const data = useMemo(() => (first.data ? [...first.data.items, ...more.items] : undefined), [first.data, more.items]);
  return { ...first, data, hasMore: !!next, loadMore, loadingMore: more.loading, moreFailed: more.failed };
}

/** Your components, 50 at a time. */
export const useComponents = (store: ComponentCatalog | null | undefined) => usePagedList<ComponentInfo>(store ? (p) => store.listComponents(p) : null, [store]);
export const useComponent = (store: ComponentCatalog | null | undefined, id: string | null | undefined) => useAsync(store && id ? () => store.getComponent(id) : null, [store, id]);
export const useComponentVersions = (store: ComponentCatalog | null | undefined, id: string | null | undefined) =>
  useAsync(store && id ? () => store.listComponentVersions(id, { limit: 50 }).then((r) => asPage(r).items) : null, [store, id]);
/** A component's content at "latest", a number, "v3" or a tag. */
export const useComponentVersion = (store: ComponentCatalog | null | undefined, id: string | null | undefined, spec: VersionSpec = 'latest') =>
  useAsync<ComponentVersion>(store && id ? () => getComponentAt(store, id, spec) : null, [store, id, spec]);

/** Every theme (the picker is a plain select), loaded page by page. */
export const useThemes = (store: ThemeCatalog | null | undefined) => useAsync(store ? () => allPages((p) => store.listThemes(p)) : null, [store]);
export const useTheme = (store: ThemeCatalog | null | undefined, id: string | null | undefined) => useAsync(store && id ? () => store.getTheme(id) : null, [store, id]);
export const useThemeVersions = (store: ThemeCatalog | null | undefined, id: string | null | undefined) =>
  useAsync(store && id ? () => store.listThemeVersions(id, { limit: 50 }).then((r) => asPage(r).items) : null, [store, id]);
/** A theme's stored content at "latest", a number, "v3" or a tag. */
export const useThemeVersion = (store: ThemeCatalog | null | undefined, id: string | null | undefined, spec: VersionSpec = 'latest') =>
  useAsync<ThemeVersion>(store && id ? () => getThemeAt(store, id, spec) : null, [store, id, spec]);
/** A theme ready to apply: extends followed, overrides merged. */
export const useResolvedTheme = (store: ThemeCatalog | null | undefined, ref: { themeId: string; version?: VersionSpec; overrides?: Record<string, Record<string, string | number>> } | null | undefined) =>
  useAsync<ResolvedTheme>(store && ref?.themeId ? () => loadTheme(store, ref) : null, [store, ref?.themeId, ref?.version, JSON.stringify(ref?.overrides ?? null)]);
