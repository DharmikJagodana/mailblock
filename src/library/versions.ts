import type { VersionSpec } from "../types/design";
import type { Tags, VersionInfo } from "../types/library";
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
