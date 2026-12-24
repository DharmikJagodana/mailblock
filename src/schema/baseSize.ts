import type { Block, EmailDesign } from '../types/design';
import { BlockType } from '../types/enums';
import { defaultBody } from './defaults';

/** Blocks whose text is plain body text. Headings, tables and countdowns have sizes of their own. */
const BODY_TEXT: readonly BlockType[] = [BlockType.Text, BlockType.Button, BlockType.Menu, BlockType.Field];

const sizeOf = (b: Block): unknown => (b.props as { fontSize?: unknown }).fontSize;
const withSize = (b: Block, fontSize: number): Block => ({ ...b, props: { ...b.props, fontSize } }) as Block;

/** Ids of the blocks that use the email's base size. A size taken from a theme already follows the theme. */
export function baseSizeBlocks(design: EmailDesign): string[] {
  const base = design.body.fontSize;
  return design.rows.flatMap((r) => r.columns.flatMap((c) => c.blocks.filter((b) => BODY_TEXT.includes(b.type) && sizeOf(b) === base).map((b) => b.id)));
}

/** Set the email's base size, and the size of the blocks that use it. */
export function setBaseSize(design: EmailDesign, fontSize: number, blockIds: readonly string[] = baseSizeBlocks(design)): EmailDesign {
  const ids = new Set(blockIds);
  return {
    ...design,
    body: { ...design.body, fontSize },
    rows: design.rows.map((r) =>
      r.columns.some((c) => c.blocks.some((b) => ids.has(b.id)))
        ? { ...r, columns: r.columns.map((c) => ({ ...c, blocks: c.blocks.map((b) => (ids.has(b.id) ? withSize(b, fontSize) : b)) })) }
        : r
    ),
  };
}

/** A new block with the default text size takes the email's base size instead. */
export function atBaseSize(block: Block, base: unknown): Block {
  return typeof base === 'number' && BODY_TEXT.includes(block.type) && sizeOf(block) === defaultBody().fontSize ? withSize(block, base) : block;
}
