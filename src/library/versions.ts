import type { VersionSpec } from "../types/design";
import type { Tags } from "../types/library";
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
