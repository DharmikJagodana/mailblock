import { MailblocksError } from '../api/functions';
import type { Tags, VersionSpec } from './types';

/** Reserved names that can't be used as tags. */
export function isReservedTag(tag: string): boolean {
  return tag === 'latest' || /^v?\d+$/i.test(tag);
}

export function checkTagName(tag: string): void {
  if (!/^[a-zA-Z][\w.-]{0,63}$/.test(tag)) throw new MailblocksError('invalid_input', `Tag "${tag}" must start with a letter and use letters, digits, "_", "-" or ".".`);
  if (isReservedTag(tag)) throw new MailblocksError('invalid_input', `"${tag}" is reserved. "latest", numbers and v1, v2... always mean versions.`);
}

/**
 * Turn "latest", 3, "3", "v3" or a tag into a version number for a component
 * or template with the given latest version and tags.
 */
export function resolveVersion(what: { id: string; latestVersion: number; tags: Tags }, spec: VersionSpec = 'latest'): number {
  if (what.latestVersion < 1) throw new MailblocksError('not_found', `"${what.id}" has no versions yet.`);
  let n: number | undefined;
  if (spec === 'latest' || spec === '' || spec == null) n = what.latestVersion;
  else if (typeof spec === 'number') n = spec;
  else if (/^v?\d+$/i.test(spec)) n = Number(spec.replace(/^v/i, ''));
  else {
    n = what.tags[spec];
    if (n === undefined) throw new MailblocksError('not_found', `"${what.id}" has no tag "${spec}". Tags: ${Object.keys(what.tags).join(', ') || 'none'}.`);
  }
  if (!Number.isInteger(n) || n < 1 || n > what.latestVersion) throw new MailblocksError('not_found', `"${what.id}" has no version ${spec} (latest is ${what.latestVersion}).`);
  return n;
}

/** "v3" style label for a version number. */
export const versionLabel = (n: number) => `v${n}`;
