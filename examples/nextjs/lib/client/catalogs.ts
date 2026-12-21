/**
 * mailblock reads the host's data through small interfaces. httpCatalog from
 * @mailblock/core/library implements them over this app's API routes (the REST
 * shape is in its docs), so the browser never sees the database.
 */
import { httpCatalog } from '@mailblock/core/library';
import type { EmailDesign } from '@mailblock/core/schema';

/** Counts requests per path, so the sample can show how chatty the editor is. */
export const requestLog = new Map<string, number>();
const listeners = new Set<() => void>();
export const onRequest = (fn: () => void) => (listeners.add(fn), () => listeners.delete(fn));

const countingFetch: typeof fetch = (input, init) => {
  const key = `${init?.method ?? 'GET'} ${String(input).replace(/\?.*/, '')}`;
  requestLog.set(key, (requestLog.get(key) ?? 0) + 1);
  listeners.forEach((l) => l());
  return fetch(input, init);
};

/** Components, themes, template versions and the component save, all over /api. */
export const catalog = httpCatalog({ baseUrl: '/api', fetch: countingFetch });

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Saving a template is the host's own call: mailblock only hands over the design. */
export async function saveTemplate(id: string, design: EmailDesign, opts: { expected: number; note?: string; simulateFailure?: boolean }) {
  const res = await countingFetch(`/api/templates/${encodeURIComponent(id)}/versions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(opts.simulateFailure ? { 'x-simulate-failure': '1' } : {}) },
    body: JSON.stringify({ design, note: opts.note, expected: opts.expected }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, body?.error ?? `${res.status} ${res.statusText}`);
  return body as { version: number; createdAt: string; warnings: string[] };
}
