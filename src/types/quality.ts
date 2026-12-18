/** Checks: quality issues and email client compatibility. */

import type { DataSchema } from './data';
import type { IssueCode, IssueLevel, NodeKind } from './enums';
import type { Text } from './text';

export interface Issue {
  level: IssueLevel;
  code:
    IssueCode;
  message: string;
  /** The message as a translatable template; the editor shows this in its own language. */
  text?: Text;
  /** A one-click fix the editor can offer, when there is an obvious one. */
  fix?: IssueFix;
  /** The row or block the issue is about, for click-to-select. */
  nodeId?: string;
  nodeKind?: typeof NodeKind.Row | typeof NodeKind.Block | typeof NodeKind.Body;
}

export interface IssueFix {
  /** Button text, e.g. "Mark as decorative". */
  label: string;
  /** The button text as a translatable template. */
  labelText?: Text;
  /** Props to merge into the block (block issues). */
  patch?: Record<string, unknown>;
  /** Remove the row or block. */
  remove?: boolean;
}

export interface CheckOptions {
  /** Rendered HTML; enables the size check. */
  html?: string;
  /** Data schema; enables the unknown merge tag check. */
  schema?: DataSchema | null;
  /** Merge tag prefix for item fields. Default "item". */
  tokenPrefix?: string;
  /** Tags your send pipeline fills, e.g. ["unsubscribe_url"]. */
  knownTags?: string[];
  /** The language you render with (renderEmail's `lang`); counts as set for the language check. */
  lang?: string;
}
