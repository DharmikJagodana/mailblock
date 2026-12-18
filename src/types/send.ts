import type { LinkKind, MissingTagPolicy, TagWhere, UnsafeLinkReason } from './enums';

export interface TagContext {
  /** The tag as written, e.g. "item.name". */
  name: string;
  /** The name split on dots. */
  path: string[];
  where: TagWhere;
  /** For url and attribute: the attribute's name. */
  attribute?: string;
  /** The element the tag sits in or on, when known (lower case), e.g. "a". */
  element?: string;
  /** The text after "|" in `{{name | fallback}}`, if any. */
  fallback?: string;
}

/**
 * What a tag function returns:
 * - a string or number: escaped for where the tag sits;
 * - `{ html }`: HTML put in as is (text only; trusted markup such as a link you built);
 * - `{ url, track: false }`: a link address that click tracking must leave
 *   alone, such as an unsubscribe link (the element gets `data-notrack`);
 * - null or undefined: the tag counts as missing.
 */
export type TagResult = string | number | boolean | null | undefined | { html: string } | { url: string; track?: boolean };

export type TagFunction = (ctx: TagContext) => TagResult;

export interface FillTagsOptions {
  /**
   * A tag with no value: 'keep' leaves `{{tag}}` in place, 'remove' (default)
   * drops it, or a function decides. `{{tag | fallback}}` uses its fallback first.
   */
  missing?: MissingTagPolicy | TagFunction;
}

export interface FoundLink {
  /** The URL as a browser reads it (entities decoded, whitespace trimmed). */
  url: string;
  kind: LinkKind;
  /** What the reader sees: the link's text, an image map's alt text, or the URL itself. */
  text: string;
  /** Position among the links passed to the callback, in document order, from 0. */
  index: number;
  /** The link element's attributes (names lower-cased, values decoded); empty for a URL in the text. */
  attributes: Record<string, string>;
  /**
   * True when the link is marked `data-notrack` (or `notrack`). rewriteLinks
   * skips these unless `includeNoTrack` is set; findLinks lists them.
   */
  noTrack: boolean;
}

/** Return the new URL, or nothing to leave the link as it is. */
export type LinkRewriter = (link: FoundLink) => string | null | undefined | void | false;

export interface LinkOptions {
  /**
   * Also pass links that are not web pages: mailto:, tel:, sms:, #fragments
   * and links that still hold an unfilled merge tag ({{…}}).
   * Default false: those are never tracked or tagged.
   */
  allLinks?: boolean;
  /** Bare URLs in the text. Default true. */
  textUrls?: boolean;
  /** Also pass links marked `data-notrack` or `notrack`. Default false. */
  includeNoTrack?: boolean;
}

export interface UnsafeLink {
  /** The attribute value as written. */
  url: string;
  tag: string;
  attribute: string;
  reason: UnsafeLinkReason;
}

export interface UtmOptions {
  /** Replace parameters the link already has. Default false: the link's own values win. */
  override?: boolean;
}

export interface PreheaderOptions {
  /** Invisible characters after the text so the preview stops there. Default true. */
  filler?: boolean;
}
