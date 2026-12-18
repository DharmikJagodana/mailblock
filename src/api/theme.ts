/**
 * Theme functions on a design. Pure: (design, input) => { design }. They
 * only change which theme, variant or surface a node points at; the theme
 * itself lives in your ThemeCatalog.
 */
import type { ThemeTarget } from "../types/internal";
import type { Result } from "../types/api";
import type { Block, EmailDesign, Row, ThemeRef, VersionSpec } from "../types/design";
import type { BlockType } from "../types/enums";
import { defaultBody, defaultColumnProps, defaultProps, defaultRowProps } from '../schema/defaults';
import { styleKeys } from '../theme/apply';
import { MailblocksError } from './functions';
import { ErrorText } from '../catalog';
import { ErrorCode, NodeKind } from '../types/enums';
const name = (v: string, what: string) => {
  if (!/^[a-zA-Z][\w-]{0,63}$/.test(v)) throw new MailblocksError(ErrorCode.InvalidInput, ErrorText.badName(what, v));
  return v;
};

/** Point the design at a theme and version, or remove its theme with null. Keeps existing overrides unless given. */
export function setTheme(design: EmailDesign, input: { themeId: string; version?: VersionSpec; overrides?: ThemeRef['overrides'] } | null): Result {
  if (!input) {
    const { theme: _drop, ...rest } = design;
    return { design: rest as EmailDesign };
  }
  const keep = design.theme?.themeId === input.themeId ? design.theme.overrides : undefined;
  const overrides = input.overrides ?? keep;
  const theme: ThemeRef = { themeId: input.themeId, version: input.version ?? 'latest', ...(overrides && Object.keys(overrides).length ? { overrides } : {}) };
  return { design: { ...design, theme } };
}

/**
 * Change token values for this design only: { color: { primary: "#0f766e" } }.
 * Values merge into the existing overrides; null removes a token, or a whole group.
 */
export function setThemeOverrides(design: EmailDesign, input: { overrides: Record<string, Record<string, string | number | null> | null> }): Result {
  if (!design.theme) throw new MailblocksError(ErrorCode.NotAllowed, ErrorText.noThemeSet());
  const out: Record<string, Record<string, string | number>> = JSON.parse(JSON.stringify(design.theme.overrides ?? {}));
  for (const [group, values] of Object.entries(input.overrides)) {
    if (values === null) {
      delete out[group];
      continue;
    }
    out[group] = out[group] ?? {};
    for (const [k, v] of Object.entries(values)) {
      if (v === null) delete out[group][k];
      else out[group][k] = v;
    }
    if (!Object.keys(out[group]).length) delete out[group];
  }
  const theme: ThemeRef = { ...design.theme, overrides: out };
  if (!Object.keys(out).length) delete theme.overrides;
  return { design: { ...design, theme } };
}

function find(design: EmailDesign, id: string): ThemeTarget {
  if (design.groups?.[id]) return { kind: 'group', id };
  for (let ri = 0; ri < design.rows.length; ri++) {
    const r = design.rows[ri];
    if (r.id === id) return { kind: 'row', ri };
    for (let ci = 0; ci < r.columns.length; ci++) {
      if (r.columns[ci].id === id) return { kind: 'column', ri, ci };
      const bi = r.columns[ci].blocks.findIndex((b) => b.id === id);
      if (bi >= 0) return { kind: 'block', ri, ci, bi };
    }
  }
  throw new MailblocksError(ErrorCode.NotFound, ErrorText.noNode(id));
}

function edit(design: EmailDesign, f: ThemeTarget, change: (node: any) => any): EmailDesign {
  if (f.kind === NodeKind.Group) return { ...design, groups: { ...design.groups, [f.id]: change(design.groups![f.id]) } };
  const rows = design.rows.slice();
  const row: Row = { ...rows[f.ri] };
  if (f.kind === NodeKind.Row) rows[f.ri] = change(row);
  else {
    row.columns = row.columns.slice();
    if (f.kind === 'column') row.columns[f.ci] = change(row.columns[f.ci]);
    else {
      const col = { ...row.columns[f.ci], blocks: row.columns[f.ci].blocks.slice() };
      col.blocks[f.bi] = change(col.blocks[f.bi]);
      row.columns[f.ci] = col;
    }
    rows[f.ri] = row;
  }
  return { ...design, rows };
}

const setOrDrop = (node: any, key: string, v: string | null) => {
  const out = { ...node };
  if (v) out[key] = v;
  else delete out[key];
  return out;
};

/**
 * Give a row, column, group or block a theme variant ("hero", "card",
 * "outline", "h2"), or remove it with null. With reset, the node's own
 * style values go back to the defaults so the variant shows in full.
 */
export function setVariant(design: EmailDesign, input: { id: string; variant: string | null; reset?: boolean }): Result {
  const f = find(design, input.id);
  const v = input.variant ? name(input.variant, 'Variant') : null;
  let d = edit(design, f, (n) => setOrDrop(n, 'variant', v));
  if (input.reset) d = resetStyle(d, { id: input.id }).design;
  return { design: d };
}

/** Put a row, column or group on a theme surface ("muted", "inverse", "brand"...), or remove it with null. */
export function setSurface(design: EmailDesign, input: { id: string; surface: string | null }): Result {
  const f = find(design, input.id);
  if (f.kind === NodeKind.Block) throw new MailblocksError(ErrorCode.NotAllowed, ErrorText.blockSurface());
  const s = input.surface ? name(input.surface, 'Surface') : null;
  return { design: edit(design, f, (n) => setOrDrop(n, 'surface', s)) };
}

/**
 * Hand a node's style back to the theme: its style values (or only the keys
 * given) return to the defaults, which the theme fills. Content is kept.
 * Use id "body" for the email-wide settings.
 */
export function resetStyle(design: EmailDesign, input: { id: string; keys?: string[] }): Result {
  if (input.id === 'body') {
    const defs = defaultBody() as unknown as Record<string, unknown>;
    const body = { ...design.body } as unknown as Record<string, unknown>;
    for (const k of input.keys ?? styleKeys('body')) if (k in defs) body[k] = defs[k];
    return { design: { ...design, body: body as unknown as EmailDesign['body'] } };
  }
  const f = find(design, input.id);
  if (f.kind === NodeKind.Group) return { design: edit(design, f, (g) => ({ ...g, gap: 0 })) };
  const el = f.kind === NodeKind.Block ? design.rows[f.ri].columns[f.ci].blocks[f.bi].type : f.kind;
  const defs = (f.kind === NodeKind.Row ? defaultRowProps() : f.kind === 'column' ? defaultColumnProps() : defaultProps(el as BlockType)) as unknown as Record<string, unknown>;
  const keys = input.keys ?? styleKeys(el);
  return {
    design: edit(design, f, (n: Block | Row) => {
      const props = { ...(n.props as unknown as Record<string, unknown>) };
      for (const k of keys) if (k in defs) props[k] = JSON.parse(JSON.stringify(defs[k]));
      return { ...n, props };
    }),
  };
}
