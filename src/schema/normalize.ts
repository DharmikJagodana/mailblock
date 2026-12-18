import type { Block, EmailDesign } from "../types/design";
import { defaultBody, defaultColumnProps, defaultProps, defaultRowProps } from './defaults';
import { SCHEMA_VERSION } from './version';
import { WarningText } from '../catalog';
import { BlockType } from '../types/enums';

const BLOCK_TYPES: BlockType[] = [
  BlockType.Text, BlockType.Heading, BlockType.Image, BlockType.Button, BlockType.Divider, BlockType.Spacer, BlockType.Html,
  BlockType.Social, BlockType.Menu, BlockType.Video, BlockType.Table, BlockType.Field, BlockType.Repeater, BlockType.Timer, BlockType.Custom,
];

export function isBlockType(t: unknown): t is BlockType {
  return typeof t === 'string' && (BLOCK_TYPES as string[]).includes(t);
}

/**
 * Fill in any missing props with defaults and drop unknown block types, so a
 * design saved by an older (or newer) builder always renders. Never throws.
 */
export function normalizeDesign(input: unknown): { design: EmailDesign; warnings: string[] } {
  const warnings: string[] = [];
  const raw = (input && typeof input === 'object' ? input : {}) as any;
  if (raw.schemaVersion !== undefined && raw.schemaVersion !== SCHEMA_VERSION) {
    warnings.push(WarningText.unknownSchemaVersion(raw.schemaVersion, SCHEMA_VERSION));
  }
  const rows = Array.isArray(raw.rows) ? raw.rows : [];
  const design: EmailDesign = {
    schemaVersion: SCHEMA_VERSION,
    body: { ...defaultBody(), ...(raw.body ?? {}) },
    rows: rows.map((r: any) => {
      const cells: number[] = Array.isArray(r?.cells) && r.cells.length ? r.cells.map(Number) : [1];
      const cols: any[] = Array.isArray(r?.columns) ? r.columns : [];
      return {
        ...r,
        id: String(r?.id ?? ''),
        cells,
        props: { ...defaultRowProps(), ...(r?.props ?? {}) },
        columns: cells.map((_, i) => {
          const c = cols[i] ?? {};
          const blocks: Block[] = (Array.isArray(c.blocks) ? c.blocks : []).flatMap((b: any) => {
            if (!isBlockType(b?.type)) {
              warnings.push(WarningText.droppedBlockType(b?.type));
              return [];
            }
            return [{ ...b, id: String(b.id ?? ''), props: { ...defaultProps(b.type), ...(b.props ?? {}) } }];
          });
          return { ...(c.variant ? { variant: c.variant } : {}), ...(c.surface ? { surface: c.surface } : {}), id: String(c.id ?? `${r?.id}_c${i}`), props: { ...defaultColumnProps(), ...(c.props ?? {}) }, blocks };
        }),
      };
    }),
    ...(raw.meta ? { meta: raw.meta } : {}),
    ...(raw.theme && typeof raw.theme === 'object' && raw.theme.themeId ? { theme: raw.theme } : {}),
    ...(raw.translations && typeof raw.translations === 'object' && Object.keys(raw.translations).length ? { translations: normalizeTranslations(raw.translations) } : {}),
    ...(raw.contract && typeof raw.contract === 'object' && raw.contract.fields && typeof raw.contract.fields === 'object' ? { contract: { fields: { ...raw.contract.fields } } } : {}),
  };
  if (raw.groups && typeof raw.groups === 'object') {
    design.groups = {};
    for (const [id, g] of Object.entries<any>(raw.groups)) {
      design.groups[id] = { ...g, id, repeat: g?.repeat ?? null, gap: Number(g?.gap) || 0 };
    }
  }
  // Drop group ids that point nowhere.
  design.rows = design.rows.map((r) => (r.group && !design.groups?.[r.group] ? { ...r, group: null } : r));
  return { design, warnings };
}

/** Keep language versions that have the expected shape; each entry is { text, source }. */
function normalizeTranslations(raw: Record<string, any>): NonNullable<EmailDesign['translations']> {
  const out: NonNullable<EmailDesign['translations']> = {};
  for (const [code, v] of Object.entries(raw)) {
    if (!v || typeof v !== 'object') continue;
    const content: Record<string, { text: unknown; source: unknown }> = {};
    for (const [k, t] of Object.entries<any>(v.content ?? {})) if (t && typeof t === 'object' && 'text' in t) content[k] = { text: t.text, source: t.source };
    out[code] = { content, ...(typeof v.name === 'string' ? { name: v.name } : {}), ...(v.direction === 'rtl' || v.direction === 'ltr' ? { direction: v.direction } : {}) };
  }
  return out;
}
