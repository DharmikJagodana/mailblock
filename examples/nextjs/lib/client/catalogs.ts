/**
 * mailblock reads the host's data through small interfaces. In the browser
 * they are thin fetch wrappers over this app's API routes; mailblock never
 * sees the database.
 */
import type { ComponentCatalog, ComponentInfo, ComponentVersion, SaveComponentRequest, ThemeCatalog, ThemeInfo, ThemeVersion, VersionInfo } from '@mailblock/core/library';
import type { VersionSource } from '@mailblock/core/editor';
import type { EmailDesign } from '@mailblock/core/schema';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Counts requests per path, so the sample can show how chatty the editor is. */
export const requestLog = new Map<string, number>();
const listeners = new Set<() => void>();
export const onRequest = (fn: () => void) => (listeners.add(fn), () => listeners.delete(fn));

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const key = `${init?.method ?? 'GET'} ${path.replace(/\?.*/, '')}`;
  requestLog.set(key, (requestLog.get(key) ?? 0) + 1);
  listeners.forEach((l) => l());
  const res = await fetch(path, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, body?.error ?? `${res.status} ${res.statusText}`);
  return body as T;
}

const enc = encodeURIComponent;

export const componentCatalog: ComponentCatalog = {
  listComponents: () => api<ComponentInfo[]>('/api/components'),
  getComponent: (id) => api<ComponentInfo | null>(`/api/components/${enc(id)}`),
  listComponentVersions: (id) => api<VersionInfo[]>(`/api/components/${enc(id)}/versions`),
  getComponentVersion: (id, v) => api<ComponentVersion | null>(`/api/components/${enc(id)}/versions/${v}`),
};

export const themeCatalog: ThemeCatalog = {
  listThemes: () => api<ThemeInfo[]>('/api/themes'),
  getTheme: (id) => api<ThemeInfo | null>(`/api/themes/${enc(id)}`),
  listThemeVersions: (id) => api<VersionInfo[]>(`/api/themes/${enc(id)}/versions`),
  getThemeVersion: (id, v) => api<ThemeVersion | null>(`/api/themes/${enc(id)}/versions/${v}`),
};

/** The History panel's source: real server-side paging with a cursor. */
export function templateVersions(templateId: string): VersionSource {
  return {
    list: ({ cursor, limit }) =>
      api<{ items: VersionInfo[]; next: string | null }>(`/api/templates/${enc(templateId)}/versions?limit=${limit}${cursor ? `&cursor=${enc(cursor)}` : ''}`),
    get: (v) => api<EmailDesign>(`/api/templates/${enc(templateId)}/versions/${v}`),
  };
}

export async function saveComponent(req: SaveComponentRequest) {
  return api<{ componentId: string; version: number }>('/api/components', { method: 'POST', body: JSON.stringify(req) });
}

export async function saveTemplate(id: string, design: EmailDesign, opts: { expected: number; note?: string; simulateFailure?: boolean }) {
  return api<{ version: number; createdAt: string; warnings: string[] }>(`/api/templates/${enc(id)}/versions`, {
    method: 'POST',
    headers: opts.simulateFailure ? { 'x-simulate-failure': '1' } : {},
    body: JSON.stringify({ design, note: opts.note, expected: opts.expected }),
  });
}
