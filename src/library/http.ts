import type { EmailDesign } from '../types/design';
import type { VersionPage, VersionSource } from '../types/editor';
import type { ComponentCatalog, ComponentInfo, ComponentVersion, HttpCatalog, HttpCatalogOptions, Page, PageRequest, SaveComponentRequest, ThemeCatalog, ThemeInfo, ThemeVersion, VersionInfo } from '../types/library';
import { ErrorText } from '../catalog';

/**
 * Catalogs and a version source over your own HTTP API, so the editor can run
 * in a browser while your data stays on your server. Your API answers:
 *
 *   GET  {baseUrl}/components?cursor=&limit=            → ComponentInfo[] or { items, next }
 *   GET  {baseUrl}/components/:id                       → ComponentInfo (404 or null when missing)
 *   GET  {baseUrl}/components/:id/versions?cursor=&limit= → VersionInfo[] or { items, next }, newest first
 *   GET  {baseUrl}/components/:id/versions/:version     → ComponentVersion (404 or null when missing)
 *   POST {baseUrl}/components                           ← SaveComponentRequest → { componentId, version }
 *   GET  {baseUrl}/themes…                              the same four reads for themes (ThemeInfo, ThemeVersion)
 *   GET  {baseUrl}/templates/:id/versions?cursor=&limit= → { items, next } (or VersionInfo[])
 *   GET  {baseUrl}/templates/:id/versions/:version      → the EmailDesign saved as that version
 *
 * Any other non-2xx answer throws, with `{ "error": "..." }` from the body as
 * the message when there is one. Works with plain fetch, so it needs no React.
 */
export function httpCatalog(options: HttpCatalogOptions): HttpCatalog {
  // A scan, not /\/+$/, so a long run of slashes can't make the match slow.
  let end = options.baseUrl.length;
  while (end > 0 && options.baseUrl[end - 1] === '/') end--;
  const base = options.baseUrl.slice(0, end);
  const doFetch = options.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const enc = encodeURIComponent;

  async function call<T>(path: string, init: RequestInit = {}, missingIsNull = false): Promise<T> {
    const extra = typeof options.headers === 'function' ? await options.headers() : options.headers;
    const res = await doFetch(`${base}${path}`, {
      ...init,
      ...(options.credentials ? { credentials: options.credentials } : {}),
      headers: { accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}), ...(extra as Record<string, string> | undefined) },
    });
    if (missingIsNull && res.status === 404) return null as T;
    const text = await res.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    if (!res.ok) {
      const msg = body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string' ? (body as { error: string }).error : ErrorText.httpFailed(init.method ?? 'GET', `${base}${path}`, res.status);
      throw new Error(msg);
    }
    return body as T;
  }
  const qs = (p?: PageRequest) => (p ? `?limit=${p.limit}${p.cursor ? `&cursor=${enc(p.cursor)}` : ''}` : '');

  const components: ComponentCatalog = {
    listComponents: (p) => call<ComponentInfo[] | Page<ComponentInfo>>(`/components${qs(p)}`),
    getComponent: (id) => call<ComponentInfo | null>(`/components/${enc(id)}`, {}, true),
    listComponentVersions: (id, p) => call<VersionInfo[] | Page<VersionInfo>>(`/components/${enc(id)}/versions${qs(p)}`),
    getComponentVersion: (id, v) => call<ComponentVersion | null>(`/components/${enc(id)}/versions/${v}`, {}, true),
  };
  const themes: ThemeCatalog = {
    listThemes: (p) => call<ThemeInfo[] | Page<ThemeInfo>>(`/themes${qs(p)}`),
    getTheme: (id) => call<ThemeInfo | null>(`/themes/${enc(id)}`, {}, true),
    listThemeVersions: (id, p) => call<VersionInfo[] | Page<VersionInfo>>(`/themes/${enc(id)}/versions${qs(p)}`),
    getThemeVersion: (id, v) => call<ThemeVersion | null>(`/themes/${enc(id)}/versions/${v}`, {}, true),
  };
  return {
    components,
    themes,
    versions: (templateId: string): VersionSource => ({
      list: (p) => call<VersionInfo[] | VersionPage>(`/templates/${enc(templateId)}/versions${qs(p)}`),
      get: (v) => call<EmailDesign | null>(`/templates/${enc(templateId)}/versions/${v}`, {}, true),
    }),
    saveComponent: (request: SaveComponentRequest) => call<{ componentId: string; version: number }>('/components', { method: 'POST', body: JSON.stringify(request) }),
  };
}

