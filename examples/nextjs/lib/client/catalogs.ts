/**
 * Where the host's data comes from, decided once:
 *
 * - NEXT_PUBLIC_MAILBLOCK_API_URL set (e.g. "/api", or another server's URL):
 *   every read and write is an HTTP call to that API.
 * - Not set: local mode. The same API runs inside the browser over IndexedDB
 *   (lib/client/local.ts), so the app needs no server and can be hosted as
 *   static files, e.g. on GitHub Pages.
 *
 * Either way mailblock reads through httpCatalog, and the rest of the app
 * doesn't know which mode it is in.
 */
import { httpCatalog } from '@mailblock/core/library';
import type { EmailDesign } from '@mailblock/core/schema';
import type { TemplateInfo } from '../data/types';
import { LOCAL_BASE, localFetch } from './local';

const API_URL = process.env.NEXT_PUBLIC_MAILBLOCK_API_URL?.trim().replace(/\/$/, '') || null;

export const mode: 'api' | 'local' = API_URL ? 'api' : 'local';
export const apiUrl = API_URL;
const base = API_URL ?? LOCAL_BASE;
const transport: typeof fetch = API_URL ? (input, init) => fetch(input, init) : localFetch;

/** Counts requests per path, so the sample can show how chatty the editor is. */
export const requestLog = new Map<string, number>();
const listeners = new Set<() => void>();
export const onRequest = (fn: () => void) => (listeners.add(fn), () => listeners.delete(fn));

const countingFetch: typeof fetch = (input, init) => {
  const key = `${init?.method ?? 'GET'} ${String(input).replace(/\?.*/, '')}`;
  requestLog.set(key, (requestLog.get(key) ?? 0) + 1);
  listeners.forEach((l) => l());
  return transport(input, init);
};

/** Components, themes, template versions and the component save. */
export const catalog = httpCatalog({ baseUrl: base, fetch: countingFetch });

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await countingFetch(`${base}${path}`, init);
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, body?.error ?? `${res.status} ${res.statusText}`);
  return body as T;
}

export const listTemplates = () => call<TemplateInfo[]>('/templates');

export async function loadTemplate(id: string) {
  try {
    return await call<{ info: TemplateInfo; design: EmailDesign }>(`/templates/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

/** Saving a template is the host's own call: mailblock only hands over the design. */
export function saveTemplate(id: string, design: EmailDesign, opts: { expected: number; note?: string; simulateFailure?: boolean }) {
  return call<{ version: number; createdAt: string; warnings: string[] }>(`/templates/${encodeURIComponent(id)}/versions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(opts.simulateFailure ? { 'x-simulate-failure': '1' } : {}) },
    body: JSON.stringify({ design, note: opts.note, expected: opts.expected }),
  });
}

/** The send-path HTML for a stored version, rendered by the host API with no editor. */
export async function renderedHtml(id: string, version: number, language: string | null) {
  const q = new URLSearchParams({ template: id, version: String(version), ...(language ? { language } : {}) });
  const res = await countingFetch(`${base}/render?${q}`);
  if (!res.ok) throw new ApiError(res.status, ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? res.statusText);
  return res.text();
}
