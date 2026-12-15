/**
 * React hooks over your component and template stores. They only read and
 * write through the store you pass, so data stays in your system.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentStore, ComponentVersion, TemplateStore, TemplateVersion, ThemeStore, ThemeVersion, VersionSpec } from '../library/types';
import { getThemeAt, loadTheme } from '../library/themes';
import type { ResolvedTheme } from '../theme/types';
import { getComponentAt, getTemplateAt } from '../library/manage';

export interface AsyncState<T> {
  data: T | undefined;
  loading: boolean;
  error: Error | null;
  /** Load again, e.g. after saving a new version. */
  reload: () => void;
}

/** Run an async loader and keep its result; reloads when deps change. */
export function useAsync<T>(load: (() => Promise<T>) | null, deps: unknown[]): AsyncState<T> {
  const [state, setState] = useState<{ data: T | undefined; loading: boolean; error: Error | null }>({ data: undefined, loading: !!load, error: null });
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;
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
      (error) => live && setState({ data: undefined, loading: false, error: error instanceof Error ? error : new Error(String(error)) })
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}

export const useComponents = (store: ComponentStore | null | undefined) => useAsync(store ? () => store.listComponents() : null, [store]);
export const useComponent = (store: ComponentStore | null | undefined, id: string | null | undefined) => useAsync(store && id ? () => store.getComponent(id) : null, [store, id]);
export const useComponentVersions = (store: ComponentStore | null | undefined, id: string | null | undefined) =>
  useAsync(store && id ? () => store.listComponentVersions(id) : null, [store, id]);
/** A component's content at "latest", a number, "v3" or a tag. */
export const useComponentVersion = (store: ComponentStore | null | undefined, id: string | null | undefined, spec: VersionSpec = 'latest') =>
  useAsync<ComponentVersion>(store && id ? () => getComponentAt(store, id, spec) : null, [store, id, spec]);

export const useTemplates = (store: TemplateStore | null | undefined) => useAsync(store ? () => store.listTemplates() : null, [store]);
export const useTemplate = (store: TemplateStore | null | undefined, id: string | null | undefined) => useAsync(store && id ? () => store.getTemplate(id) : null, [store, id]);
export const useTemplateVersions = (store: TemplateStore | null | undefined, id: string | null | undefined) =>
  useAsync(store && id ? () => store.listTemplateVersions(id) : null, [store, id]);
export const useTemplateVersion = (store: TemplateStore | null | undefined, id: string | null | undefined, spec: VersionSpec = 'latest') =>
  useAsync<TemplateVersion>(store && id ? () => getTemplateAt(store, id, spec) : null, [store, id, spec]);

export const useThemes = (store: ThemeStore | null | undefined) => useAsync(store ? () => store.listThemes() : null, [store]);
export const useTheme = (store: ThemeStore | null | undefined, id: string | null | undefined) => useAsync(store && id ? () => store.getTheme(id) : null, [store, id]);
export const useThemeVersions = (store: ThemeStore | null | undefined, id: string | null | undefined) =>
  useAsync(store && id ? () => store.listThemeVersions(id) : null, [store, id]);
/** A theme's stored content at "latest", a number, "v3" or a tag. */
export const useThemeVersion = (store: ThemeStore | null | undefined, id: string | null | undefined, spec: VersionSpec = 'latest') =>
  useAsync<ThemeVersion>(store && id ? () => getThemeAt(store, id, spec) : null, [store, id, spec]);
/** A theme ready to apply: extends followed, overrides merged. */
export const useResolvedTheme = (store: ThemeStore | null | undefined, ref: { themeId: string; version?: VersionSpec; overrides?: Record<string, Record<string, string | number>> } | null | undefined) =>
  useAsync<ResolvedTheme>(store && ref?.themeId ? () => loadTheme(store, ref) : null, [store, ref?.themeId, ref?.version, JSON.stringify(ref?.overrides ?? null)]);
