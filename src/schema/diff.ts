/**
 * What changed between two versions of a design, in words: rows and blocks
 * added, removed, moved or edited, and email settings. Nodes are matched by
 * id, which designs keep across saves. Used by the editor's version history;
 * handy for audit logs and AI agents too.
 */
import type { Block, EmailDesign, Row } from './types';

export type DesignChangeKind = 'added' | 'removed' | 'changed' | 'moved';

export interface DesignChange {
  kind: DesignChangeKind;
  node: 'body' | 'row' | 'block' | 'group' | 'theme';
  /** Id of the row or block (missing for body and theme). */
  id?: string;
  /** Block type for block changes ("text", "button"...). */
  blockType?: string;
  /** Row number, from 1, in the newer design (the older one for removals). */
  row?: number;
  /** Prop names that changed, for "changed". */
  props?: string[];
  /** One sentence: "Button text changed in row 2". */
  summary: string;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function changedKeys(a: Record<string, unknown> | undefined, b: Record<string, unknown> | undefined): string[] {
  const keys = new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})]);
  return [...keys].filter((k) => !same(a?.[k], b?.[k])).sort();
}

/** A block's own fields besides props that matter to readers. */
function blockExtras(b: Block): Record<string, unknown> {
  const { id: _id, type: _type, props: _props, ...rest } = b as Block & Record<string, unknown>;
  return rest;
}

/** A row's own fields besides its columns. */
function rowShape(r: Row): Record<string, unknown> {
  const { columns, ...rest } = r;
  return { ...rest, columnProps: columns.map((c) => c.props) };
}

const PROP_WORDS: Record<string, string> = {
  html: 'text',
  text: 'text',
  href: 'link',
  src: 'image',
  alt: 'alt text',
  color: 'colour',
  textColor: 'text colour',
  buttonColor: 'button colour',
  backgroundColor: 'background',
  fontSize: 'text size',
  fontWeight: 'weight',
  innerPadding: 'padding',
  padding: 'padding',
  align: 'alignment',
  level: 'heading level',
  preheader: 'preheader',
  width: 'width',
  lang: 'language',
  cells: 'column layout',
  columnProps: 'column style',
  hideOn: 'visibility',
  condition: 'condition',
  repeat: 'repeat',
  locked: 'lock',
  name: 'name',
  linked: 'linked component',
  themeStyle: 'theme style',
  items: 'items',
  icons: 'icons',
  rows: 'table cells',
  headers: 'table headers',
  path: 'field',
  columns: 'columns',
  endAt: 'end time',
  darkMode: 'dark mode colours',
  contentBackgroundColor: 'content background',
  fontFamily: 'font',
  linkColor: 'link colour',
};

const label = (type: string) => type.charAt(0).toUpperCase() + type.slice(1);
const words = (keys: string[]) => [...new Set(keys.map((k) => PROP_WORDS[k] ?? k))].slice(0, 3).join(', ');

/**
 * Changes that turn `before` into `after`, in the order they appear in `after`
 * (removals last).
 */
export function diffDesigns(before: EmailDesign, after: EmailDesign): DesignChange[] {
  const out: DesignChange[] = [];
  const removed: DesignChange[] = [];

  const bodyKeys = changedKeys(before.body as unknown as Record<string, unknown>, after.body as unknown as Record<string, unknown>);
  if (bodyKeys.length) out.push({ kind: 'changed', node: 'body', props: bodyKeys, summary: `Email settings changed: ${words(bodyKeys)}` });
  if (!same(before.theme ?? null, after.theme ?? null)) out.push({ kind: 'changed', node: 'theme', summary: 'Theme changed' });

  // Blocks by id, with the row number they sit in.
  const blocksOf = (d: EmailDesign) => {
    const m = new Map<string, { block: Block; row: number; col: string; index: number }>();
    d.rows.forEach((r, ri) => r.columns.forEach((c) => c.blocks.forEach((b, i) => m.set(b.id, { block: b, row: ri + 1, col: c.id, index: i }))));
    return m;
  };
  const bBefore = blocksOf(before);
  const bAfter = blocksOf(after);
  const rBefore = new Map(before.rows.map((r, i) => [r.id, { row: r, index: i }]));
  const rAfter = new Map(after.rows.map((r, i) => [r.id, { row: r, index: i }]));

  // Rows that survive, in their old relative order, to tell real moves from shifts.
  const keptOld = before.rows.filter((r) => rAfter.has(r.id)).map((r) => r.id);
  const keptNew = after.rows.filter((r) => rBefore.has(r.id)).map((r) => r.id);

  after.rows.forEach((row, ri) => {
    const n = ri + 1;
    const old = rBefore.get(row.id);
    if (!old) {
      const count = row.columns.reduce((s, c) => s + c.blocks.length, 0);
      out.push({ kind: 'added', node: 'row', id: row.id, row: n, summary: `Row ${n} added${count ? ` (${count} block${count > 1 ? 's' : ''})` : ''}` });
      return;
    }
    if (keptOld.indexOf(row.id) !== keptNew.indexOf(row.id)) out.push({ kind: 'moved', node: 'row', id: row.id, row: n, summary: `Row moved from position ${old.index + 1} to ${n}` });
    const keys = changedKeys(rowShape(old.row), rowShape(row));
    if (keys.length) out.push({ kind: 'changed', node: 'row', id: row.id, row: n, props: keys, summary: `Row ${n} settings changed: ${words(keys)}` });
    row.columns.forEach((col) =>
      col.blocks.forEach((b) => {
        const was = bBefore.get(b.id);
        if (!was) {
          if (rBefore.has(row.id)) out.push({ kind: 'added', node: 'block', id: b.id, blockType: b.type, row: n, summary: `${label(b.type)} added in row ${n}` });
          return;
        }
        if (was.col !== col.id) out.push({ kind: 'moved', node: 'block', id: b.id, blockType: b.type, row: n, summary: `${label(b.type)} moved to row ${n}` });
        const pk = [...changedKeys(was.block.props as unknown as Record<string, unknown>, b.props as unknown as Record<string, unknown>), ...changedKeys(blockExtras(was.block), blockExtras(b))];
        if (pk.length) out.push({ kind: 'changed', node: 'block', id: b.id, blockType: b.type, row: n, props: pk, summary: `${words(pk) === b.type ? label(b.type) : `${label(b.type)} ${words(pk)}`} changed in row ${n}` });
      })
    );
  });

  before.rows.forEach((row, ri) => {
    if (!rAfter.has(row.id)) {
      removed.push({ kind: 'removed', node: 'row', id: row.id, row: ri + 1, summary: `Row ${ri + 1} removed` });
      return;
    }
    row.columns.forEach((c) =>
      c.blocks.forEach((b) => {
        if (!bAfter.has(b.id)) removed.push({ kind: 'removed', node: 'block', id: b.id, blockType: b.type, row: ri + 1, summary: `${label(b.type)} removed from row ${ri + 1}` });
      })
    );
  });

  const gk = changedKeys(before.groups as Record<string, unknown> | undefined, after.groups as Record<string, unknown> | undefined);
  if (gk.length) out.push({ kind: 'changed', node: 'group', summary: gk.length === 1 ? 'A repeating group changed' : `${gk.length} repeating groups changed` });

  return [...out, ...removed];
}
