/** Design functions: inputs, results, outlines and the operation registry. */

import type { BlockType, ContentKind, Edge } from './enums';
import type { Condition, EmailDesign, RepeatSpec, RowProps, Visibility } from './design';
import type { Text } from './text';
import type { z } from 'zod';

export type Position = Edge | number | { before: string } | { after: string };

export interface Result {
  design: EmailDesign;
}

export interface CreateResult extends Result {
  /** Id of the row, column, block or group that was created. */
  id: string;
}

/** A block to create: its type plus only the props you want to change from the defaults. */
export interface BlockInput extends Visibility {
  type: BlockType;
  props?: Record<string, unknown>;
  locked?: boolean;
  /** Theme variant, e.g. "outline" or "h2". */
  variant?: string | null;
}

/** A row to create. `columns` is the ratio list ([1,1] = two halves) or a count. */
export interface RowInput extends Visibility {
  columns?: number[] | number;
  /** Blocks per column, left to right. */
  blocks?: BlockInput[][];
  props?: Partial<RowProps>;
  name?: string;
  repeat?: RepeatSpec | null;
  locked?: boolean;
  /** Theme variant ("hero", "padded") and surface ("muted", "inverse", "brand"). */
  variant?: string | null;
  surface?: string | null;
}

export interface OutlineBlock {
  id: string;
  type: string;
  summary: string;
  locked?: boolean;
}

export interface OutlineRow {
  id: string;
  name?: string;
  group?: string | null;
  columns: { id: string; width: number; blocks: OutlineBlock[] }[];
  repeats?: string;
  conditional?: boolean;
  locked?: boolean;
}

export interface Operation<I = any> {
  name: string;
  description: string;
  input: z.ZodType<I>;
  /** True for reads that return data and leave the design alone. */
  readOnly?: boolean;
  /** Needs no design (e.g. creating one, describing a block type). */
  noDesign?: boolean;
  run: (design: EmailDesign, input: I) => unknown;
}

export type OpOutcome = { ok: true; result: unknown } | { ok: false; error: { code: string; message: string } };

export interface BatchStep {
  op: string;
  input?: unknown;
}

/** One writable piece of content. */
export interface ContentField {
  /** Key in the content object: "email.subject", or "<blockId>.<prop>". */
  key: string;
  blockId?: string;
  blockType?: BlockType;
  prop: string;
  kind: ContentKind;
  /** Where it sits, for a writer: "Row 2 (Hero) › column 1 › heading (h1)". */
  where: string;
  /** The same place as a translatable template, for the editor. */
  whereText?: Text;
  /** Suggested limit in characters (plain text). */
  maxLength?: number;
  required?: boolean;
  hint: string;
  value: unknown;
}

export interface ContentWarning {
  key: string;
  message: string;
}
