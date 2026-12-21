import type { VersionSpec } from "../types/design";
import type { ListResult, Page, PageRequest, Tags, VersionInfo } from "../types/library";
import type { VersionPage, VersionPageRequest } from "../types/editor";
import { MailblocksError } from '../api/functions';
import { ErrorText } from '../catalog';
import { ErrorCode } from '../types/enums';

/**
 * Turn "latest", 3, "3", "v3" or a tag into a version number for a component
 * or theme with the given latest version and tags.
 */
export function resolveVersion(what: { id: string; latestVersion: number; tags: Tags }, spec: VersionSpec = 'latest'): number {
  if (what.latestVersion < 1) throw new MailblocksError(ErrorCode.NotFound, ErrorText.noVersionsYet(what.id));
  let n: number | undefined;
  if (spec === 'latest' || spec === '' || spec == null) n = what.latestVersion;
  else if (typeof spec === 'number') n = spec;
  else if (/^v?\d+$/i.test(spec)) n = Number(spec.replace(/^v/i, ''));
  else {
    n = what.tags[spec];
    if (n === undefined) throw new MailblocksError(ErrorCode.NotFound, ErrorText.noTag(what.id, String(spec), Object.keys(what.tags)));
  }
  if (!Number.isInteger(n) || n < 1 || n > what.latestVersion) throw new MailblocksError(ErrorCode.NotFound, ErrorText.noVersion(what.id, spec, what.latestVersion));
  return n;
}

/** "v3" style label for a version number. */
export const versionLabel = (n: number) => `v${n}`;

/**
 * One page of a version list, newest first: what a VersionSource returns when
 * your store hands back every version at once. The cursor is the version
 * number to continue below.
 */
export function versionPage(versions: VersionInfo[], request: VersionPageRequest): VersionPage {
  const sorted = [...versions].sort((a, b) => b.version - a.version);
  const below = request.cursor ? Number(request.cursor) : Infinity;
  const rest = sorted.filter((v) => v.version < below);
  const items = rest.slice(0, Math.max(1, request.limit));
  return { items, next: rest.length > items.length ? String(items[items.length - 1].version) : null };
}

/**
 * The version a new link should ask for: `preferred` when the component or
 * theme has it (a tag it carries, a number, "latest"), otherwise "latest".
 */
export function linkVersion(info: { tags: Record<string, number>; latestVersion: number } | null | undefined, preferred: VersionSpec = 'latest'): VersionSpec {
  if (preferred === 'latest' || !info) return 'latest';
  if (typeof preferred === 'number') return preferred >= 1 && preferred <= info.latestVersion ? preferred : 'latest';
  const n = /^v(\d+)$/i.exec(preferred);
  if (n) return Number(n[1]) >= 1 && Number(n[1]) <= info.latestVersion ? preferred : 'latest';
  return preferred in info.tags ? preferred : 'latest';
}

/** A list method's result as a page: an array is one page with nothing after it. */
export function asPage<T>(result: T[] | Page<T>): Page<T> {
  return Array.isArray(result) ? { items: result, next: null } : { items: result.items ?? [], next: result.next ?? null };
}

/** Every item of a paged list (at most `maxPages` pages, default 50). */
export async function allPages<T>(list: (page: PageRequest) => ListResult<T>, limit = 100, maxPages = 50): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const page = asPage(await list(cursor ? { cursor, limit } : { limit }));
    out.push(...page.items);
    if (!page.next) break;
    cursor = page.next;
  }
  return out;
}

/** Turn a full list into pages, for a store with no paging of its own (like versionPage, for any list). Cursor = offset. */
export function listPage<T>(all: T[], request: PageRequest | undefined): Page<T> {
  if (!request) return { items: all, next: null };
  const start = request.cursor ? Number(request.cursor) || 0 : 0;
  const end = start + request.limit;
  return { items: all.slice(start, end), next: end < all.length ? String(end) : null };
}
