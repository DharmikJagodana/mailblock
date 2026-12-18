import type { Block, DesignChange, EmailDesign, Row } from "../types/design";
import { ChangeText } from '../catalog';
import { ChangeTarget, DesignChangeKind } from '../types/enums';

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
  if (bodyKeys.length) out.push({ kind: DesignChangeKind.Changed, node: ChangeTarget.Body, props: bodyKeys, summary: ChangeText.bodyChanged(words(bodyKeys)) });
  if (!same(before.theme ?? null, after.theme ?? null)) out.push({ kind: DesignChangeKind.Changed, node: ChangeTarget.Theme, summary: ChangeText.themeChanged() });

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
      out.push({ kind: DesignChangeKind.Added, node: ChangeTarget.Row, id: row.id, row: n, summary: ChangeText.rowAdded(n, count) });
      return;
    }
    if (keptOld.indexOf(row.id) !== keptNew.indexOf(row.id)) out.push({ kind: DesignChangeKind.Moved, node: ChangeTarget.Row, id: row.id, row: n, summary: ChangeText.rowMoved(old.index + 1, n) });
    const keys = changedKeys(rowShape(old.row), rowShape(row));
    if (keys.length) out.push({ kind: DesignChangeKind.Changed, node: ChangeTarget.Row, id: row.id, row: n, props: keys, summary: ChangeText.rowChanged(n, words(keys)) });
    row.columns.forEach((col) =>
      col.blocks.forEach((b) => {
        const was = bBefore.get(b.id);
        if (!was) {
          if (rBefore.has(row.id)) out.push({ kind: DesignChangeKind.Added, node: ChangeTarget.Block, id: b.id, blockType: b.type, row: n, summary: ChangeText.blockAdded(label(b.type), n) });
          return;
        }
        if (was.col !== col.id) out.push({ kind: DesignChangeKind.Moved, node: ChangeTarget.Block, id: b.id, blockType: b.type, row: n, summary: ChangeText.blockMoved(label(b.type), n) });
        const pk = [...changedKeys(was.block.props as unknown as Record<string, unknown>, b.props as unknown as Record<string, unknown>), ...changedKeys(blockExtras(was.block), blockExtras(b))];
        if (pk.length) out.push({ kind: DesignChangeKind.Changed, node: ChangeTarget.Block, id: b.id, blockType: b.type, row: n, props: pk, summary: ChangeText.blockChanged(words(pk) === b.type ? label(b.type) : `${label(b.type)} ${words(pk)}`, n) });
      })
    );
  });

  before.rows.forEach((row, ri) => {
    if (!rAfter.has(row.id)) {
      removed.push({ kind: DesignChangeKind.Removed, node: ChangeTarget.Row, id: row.id, row: ri + 1, summary: ChangeText.rowRemoved(ri + 1) });
      return;
    }
    row.columns.forEach((c) =>
      c.blocks.forEach((b) => {
        if (!bAfter.has(b.id)) removed.push({ kind: DesignChangeKind.Removed, node: ChangeTarget.Block, id: b.id, blockType: b.type, row: ri + 1, summary: ChangeText.blockRemoved(label(b.type), ri + 1) });
      })
    );
  });

  const gk = changedKeys(before.groups as Record<string, unknown> | undefined, after.groups as Record<string, unknown> | undefined);
  if (gk.length) out.push({ kind: DesignChangeKind.Changed, node: ChangeTarget.Group, summary: ChangeText.groupsChanged(gk.length) });

  if (!same(before.meta?.subject ?? '', after.meta?.subject ?? '')) out.push({ kind: DesignChangeKind.Changed, node: ChangeTarget.Subject, summary: ChangeText.subjectChanged() });
  out.push(...diffTranslations(before, after));
  if (!same(before.contract ?? null, after.contract ?? null)) out.push({ kind: DesignChangeKind.Changed, node: ChangeTarget.Contract, summary: ChangeText.contractChanged() });

  return [...out, ...removed];
}

/** "German" for "de", in English like the other summaries; the code when the runtime doesn't know it. */
function languageLabel(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Language versions added, removed or edited, one change per language. */
function diffTranslations(before: EmailDesign, after: EmailDesign): DesignChange[] {
  const out: DesignChange[] = [];
  const a = before.translations ?? {};
  const b = after.translations ?? {};
  const name = (code: string) => b[code]?.name || a[code]?.name || languageLabel(code);
  for (const code of [...new Set([...Object.keys(b), ...Object.keys(a)])].sort()) {
    if (!a[code]) {
      out.push({ kind: DesignChangeKind.Added, node: ChangeTarget.Translation, language: code, summary: ChangeText.languageAdded(name(code)) });
      continue;
    }
    if (!b[code]) {
      out.push({ kind: DesignChangeKind.Removed, node: ChangeTarget.Translation, language: code, summary: ChangeText.languageRemoved(name(code)) });
      continue;
    }
    // Only the translated text counts; a changed source alone shows as an outdated translation, not an edit.
    const text = (v: (typeof a)[string]) => Object.fromEntries(Object.entries(v.content).map(([k, x]) => [k, x.text]));
    const keys = changedKeys(text(a[code]), text(b[code]));
    if (keys.length) {
      const ids = [...new Set(keys.map((k) => k.split('.')[0]).filter((id) => id !== 'email'))];
      out.push({ kind: DesignChangeKind.Changed, node: ChangeTarget.Translation, language: code, keys, ...(ids.length === 1 ? { id: ids[0] } : {}), summary: ChangeText.translationChanged(name(code), keys.length) });
    }
    if (a[code].name !== b[code].name || a[code].direction !== b[code].direction) out.push({ kind: DesignChangeKind.Changed, node: ChangeTarget.Translation, language: code, summary: ChangeText.languageSettingsChanged(name(code)) });
  }
  return out;
}
