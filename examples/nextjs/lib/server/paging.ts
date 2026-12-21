import 'server-only';
import { listPage } from '@mailblock/core/library';

/** ?cursor=&limit= from a request, or null when the caller wants everything. */
export function pageParams(req: Request) {
  const url = new URL(req.url);
  const limit = url.searchParams.get('limit');
  if (!limit) return undefined;
  return { limit: Math.min(100, Math.max(1, Number(limit) || 20)), ...(url.searchParams.get('cursor') ? { cursor: url.searchParams.get('cursor')! } : {}) };
}

/** A real database pages in its query; this sample pages the list it read. */
export const paged = <T,>(all: T[], req: Request) => listPage(all, pageParams(req));
