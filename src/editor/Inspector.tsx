import type { Block, BodyProps, EmailDesign, RepeatSpec, Row, RowGroup } from "../types/design";
import type { PathOption } from '../types/internal';
import React from 'react';
import { canLeaveGroup, duplicateBlock, duplicateRow, findBlock, findColumn, findRow, removeBlock, removeGroup, removeRow, repeatOf, setRepeatMode, setRowCells, setRowGroup, ungroup, updateBlock, updateBlockProps, updateBody, setSubject, updateColumn, updateGroup, updateRow } from '../schema/ops';
import { baseSizeBlocks, setBaseSize } from '../schema/baseSize';
import { defaultProps, ROW_LAYOUTS } from '../schema/defaults';
import { useEditor } from './context';
import { useConfig, useIcon, useT } from './config';
import { DateTimeInput, LanguageInput, MergeTagInput, TimeZoneInput } from './inputs';
import { FieldDialog } from './FieldDialog';
import { FormatsEditor } from './formats';
import { AlignInput, BorderInput, ColorInput, Field, FontSelect, ImageInput, NumberInput, PaddingInput, Section, Segmented, Select, TextInput, Toggle, useStripSection } from './controls';
import { ConditionEditor, FormatFields, PathPicker, RENDERERS, RepeatEditor, RepeaterColumnsEditor } from './DataControls';
import { itemPathOptions, sourcePathOptions } from './dataOptions';
import { BLOCK_META } from './meta';
import { useComponent, useComponentVersion, useComponentVersions } from './hooks';
import { componentFromRows, linkRows, setComponentOverrides, setComponentVersion, setComponentVersionEverywhere } from '../api/components';
import { detachComponentRow } from '../library/manage';
import { useComponents } from './hooks';
import { ColoursSection, StyleSection } from './ThemeControls';
import { BlockType, BorderStyle, CustomFieldKind, Device, Direction, EditorErrorSource, EditorIcon, LabelPosition, ListStyle, NodeKind, Orientation, RepeatMode, RepeaterLayout, SocialNetwork, SocialShape, VAlign, DeviceChoice } from '../types/enums';

export function Inspector() {
  const t = useT();
  const icon = useIcon();
  const { selection, design, select, isLocked, customBlocks, update } = useEditor();
  const body = React.useRef<HTMLDivElement>(null);
  const selectedId = selection.kind === NodeKind.Body ? 'body' : `${selection.kind}:${selection.id}`;
  // A new selection starts at the top of its settings, where its main field is.
  React.useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [selectedId]);
  let content: React.ReactNode = <BodyPanel />;
  let title = 'Email settings';
  let style: React.ReactNode = null;
  if (selection.kind === NodeKind.Group) {
    const g = design.groups?.[selection.id];
    if (g) {
      style = <StyleSection target={{ kind: 'group', node: g }} />;
      content = <GroupPanel group={g} />;
      title = 'Repeating group';
    }
  } else if (selection.kind === NodeKind.Row) {
    const r = findRow(design, selection.id);
    if (r) {
      if (!r.row.component) style = <StyleSection target={{ kind: 'row', node: r.row }} />;
      content = r.row.component ? <LinkedRowPanel row={r.row} /> : <RowPanel row={r.row} />;
      title = r.row.component ? 'Linked component' : 'Row';
    }
  } else if (selection.kind === NodeKind.Column) {
    const c = findColumn(design, selection.id);
    if (c) {
      style = <StyleSection target={{ kind: 'column', node: c.column }} />;
      content = <ColumnPanel columnId={selection.id} />;
      title = 'Column';
    }
  } else if (selection.kind === 'block') {
    const b = findBlock(design, selection.id);
    if (b) {
      style = <StyleSection target={{ kind: 'block', node: b.block }} />;
      content = <BlockPanel block={b.block} row={b.row} />;
      title = (b.block.type === BlockType.Custom ? customBlocks[b.block.props.kind]?.label : BLOCK_META[b.block.type]?.label) ?? 'Block';
    }
  }
  if (style) content = (
    <>
      {style}
      {content}
    </>
  );
  const nodeId = selection.kind === NodeKind.Body ? null : selection.id;
  if (nodeId && (selection.kind === NodeKind.Row || selection.kind === NodeKind.Block || selection.kind === NodeKind.Column) && isLocked(nodeId)) {
    content = (
      <div className="mb-locked-note">
        <span className="mb-lock-icon" aria-hidden>{icon(EditorIcon.Lock)}</span>
        <p>{t('This part of the email is locked, so it can\'t be changed here.')}</p>
      </div>
    );
  } else if (nodeId && (selection.kind === NodeKind.Row || selection.kind === NodeKind.Block)) {
    content = (
      <>
        <LockSection kind={selection.kind} id={nodeId} />
        {content}
      </>
    );
  }
  const config = useConfig();
  const isRow = selection.kind === NodeKind.Row;
  const remove = () => {
    if (!nodeId) return;
    update((d) => (isRow ? removeRow(d, nodeId) : removeBlock(d, nodeId)));
    select({ kind: 'body' });
  };
  const duplicate = () => {
    if (!nodeId) return;
    update((d) => {
      const copy = isRow ? duplicateRow(d, nodeId) : duplicateBlock(d, nodeId);
      if (copy.newId) setTimeout(() => select({ kind: isRow ? NodeKind.Row : NodeKind.Block, id: copy.newId! }));
      return copy.design;
    });
  };
  return (
    <div className="mb-inspector">
      <div className="mb-inspector-head">
        <span>{t(title)}</span>
        {nodeId && (
          <span className="mb-inspector-actions">
            {(selection.kind === NodeKind.Block || selection.kind === NodeKind.Row) && !isLocked(nodeId) && (
              <>
                <button type="button" className="mb-icon-btn" title={t('Delete')} aria-label={t('Delete')} onClick={remove}>{icon(EditorIcon.Delete)}</button>
                <button type="button" className="mb-icon-btn" title={t('Duplicate')} aria-label={t('Duplicate')} onClick={duplicate}>{icon(EditorIcon.Duplicate)}</button>
              </>
            )}
            <button type="button" className="mb-icon-btn mb-inspector-close" title={t('Close')} aria-label={t('Close')} onClick={() => select({ kind: 'body' })}>{icon(EditorIcon.Close)}</button>
          </span>
        )}
      </div>
      <div className="mb-inspector-body" ref={body}>
        {config.slots?.inspectorTop}
        {content}
        {config.slots?.inspectorBottom}
      </div>
    </div>
  );
}

/** The path inside a value that is one merge tag ("{{ item.close_date }}" → "item.close_date"), or "". Scans, no regex, so long input stays fast. */
function tagPath(value: string | undefined): string {
  const v = (value ?? '').trim();
  if (!v.startsWith('{{') || !v.endsWith('}}')) return '';
  const inner = v.slice(2, -2).trim();
  return inner && !inner.includes('{') && !inner.includes('}') ? inner : '';
}

function LockSection({ kind, id }: { kind: typeof NodeKind.Row | typeof NodeKind.Block; id: string }) {
  const { design, update, canLock } = useEditor();
  const t = useT();
  const node = kind === 'row' ? findRow(design, id)?.row : findBlock(design, id)?.block;
  const strip = useStripSection('Lock', canLock && !!node);
  if (!canLock || !node) return null;
  const locked = !!node.locked;
  return (
    <div className={`mb-lock-bar${locked ? ' is-locked' : ''}`} ref={strip.ref} hidden={!strip.shown}>
      <Toggle
        value={locked}
        onChange={(v) => update((d) => (kind === 'row' ? updateRow(d, id, { locked: v }) : updateBlock(d, id, { locked: v } as Partial<Block>)))}
        label={kind === 'row' ? 'Lock this row' : 'Lock this block'}
      />
      <span className="mb-hint">{locked ? t('Users without lock rights cannot edit, move or delete it.') : t('Lock brand content such as headers and footers.')}</span>
    </div>
  );
}

function WebFontsEditor() {
  const icon = useIcon();
  const t = useT();
  const { design, update } = useEditor();
  const list = design.body.webFonts ?? [];
  const [name, setName] = React.useState('');
  const [url, setUrl] = React.useState('');
  const setList = (webFonts: typeof list) => update((d) => updateBody(d, { webFonts }));
  return (
    <>
      {list.map((f, i) => (
        <div key={i} className="mb-list-row">
          <span className="mb-list-main" style={{ fontFamily: `'${f.name}'` }}>{f.name}</span>
          <button type="button" className="mb-icon-btn" title={t('Remove')} aria-label={t('Remove')} onClick={() => setList(list.filter((_, k) => k !== i))}>{icon(EditorIcon.Close)}</button>
        </div>
      ))}
      <Field label="Font name" hint="As written in the font's CSS, e.g. Inter">
        <TextInput value={name} onChange={setName} />
      </Field>
      <Field label="Stylesheet URL" hint="A Google Fonts or self-hosted CSS link">
        <TextInput value={url} onChange={setUrl} placeholder="https://fonts.googleapis.com/css2?family=Inter" />
      </Field>
      <button
        type="button"
        className="mb-btn"
        disabled={!name.trim() || !/^https:\/\//.test(url.trim())}
        onClick={() => {
          setList([...list, { name: name.trim(), url: url.trim() }]);
          setName('');
          setUrl('');
        }}
      >
        {t('Add font')}
      </button>
      <p className="mb-hint">{t('Apple Mail, iOS and some Android apps show web fonts. Gmail and Outlook fall back to the next font in the stack.')}</p>
    </>
  );
}

function DarkModeEditor() {
  const t = useT();
  const { design, update } = useEditor();
  const dm = design.body.darkMode ?? null;
  const fallback = { backgroundColor: '#121212', contentBackgroundColor: '#1e1e1e', textColor: '#e8e8e8', linkColor: '#8ab4f8' };
  const set = (patch: Partial<typeof fallback> | null, key?: string) =>
    update((d) => updateBody(d, { darkMode: patch === null ? null : { ...(d.body.darkMode ?? fallback), ...patch } }), key);
  return (
    <>
      <Toggle value={!!dm} onChange={(on) => set(on ? {} : null)} label="Use my own dark mode colours" />
      {dm && (
        <>
          <Field label="Background">
            <ColorInput value={dm.backgroundColor} onChange={(backgroundColor) => set({ backgroundColor }, 'dm-bg')} allowEmpty={false} />
          </Field>
          <Field label="Content background">
            <ColorInput value={dm.contentBackgroundColor} onChange={(contentBackgroundColor) => set({ contentBackgroundColor }, 'dm-cbg')} allowEmpty={false} />
          </Field>
          <Field label="Text">
            <ColorInput value={dm.textColor} onChange={(textColor) => set({ textColor }, 'dm-tc')} allowEmpty={false} />
          </Field>
          <Field label="Links">
            <ColorInput value={dm.linkColor} onChange={(linkColor) => set({ linkColor }, 'dm-lc')} allowEmpty={false} />
          </Field>
        </>
      )}
      <p className="mb-hint">{t('Apple Mail and Outlook apps use these. Gmail apps invert colours on their own; check both in Preview.')}</p>
    </>
  );
}

function BodyPanel() {
  const t = useT();
  const { design, update, isLocked } = useEditor();
  const b = design.body;
  const set = (patch: Partial<BodyProps>, key?: string) => update((d) => updateBody(d, patch), key);
  // Which blocks follow the base size is settled at the first change. Stepping from 14 to 18
  // would otherwise pick up a block set to 16 on the way.
  const followers = React.useRef<string[] | null>(null);
  const setSize = (fontSize: number) => {
    const ids = (followers.current ??= baseSizeBlocks(design).filter((id) => !isLocked(id)));
    update((d) => setBaseSize(d, fontSize, ids), 'body-fs');
  };
  return (
    <>
      <Section title="Inbox">
        <Field label="Subject" hint="Type {{ or use the merge tag button to add one.">
          <MergeTagInput value={design.meta?.subject ?? ''} onChange={(subject) => update((d) => setSubject(d, subject), 'subject')} placeholder="What the inbox shows first" />
        </Field>
        <Field label="Preheader" hint="Preview text shown after the subject in the inbox">
          <MergeTagInput value={b.preheader} onChange={(preheader) => set({ preheader }, 'body-pre')} />
        </Field>
      </Section>
      <Section title="General">
        <Field label="Content width">
          <NumberInput value={b.width} min={320} max={900} step={10} unit="px" onChange={(width) => set({ width }, 'body-w')} />
        </Field>
        <Field label="Language" hint="Language code such as en, de or ar-AE; screen readers use it">
          <LanguageInput value={b.lang ?? ''} placeholder={t('Search languages')} onChange={(lang) => set({ lang: lang || undefined }, 'body-lang')} />
        </Field>
        <Field label="Text direction">
          <Segmented value={b.direction} onChange={(direction) => set({ direction })} options={[{ value: Direction.Ltr, label: 'Left to right' }, { value: Direction.Rtl, label: 'Right to left' }]} />
        </Field>
      </Section>
      <Section title="Dates and numbers" defaultOpen={!!b.formats}>
        <FormatsEditor value={b.formats ?? {}} lang={b.lang} onChange={(formats, key) => set({ formats: Object.keys(formats).length ? formats : undefined }, key)} />
      </Section>
      <ColoursSection />
      <Section title="Typography">
        <Field label="Font">
          <FontSelect value={b.fontFamily} onChange={(fontFamily) => set({ fontFamily: fontFamily || defaultFont() })} />
        </Field>
        <Field label="Base size" hint="Text, buttons, menus and data fields at this size change with it. Headings and tables keep their own size.">
          <NumberInput value={b.fontSize} min={10} max={24} unit="px" onChange={setSize} />
        </Field>
      </Section>
      <Section title="Web fonts" defaultOpen={false}>
        <WebFontsEditor />
      </Section>
      <Section title="Dark mode" defaultOpen={false}>
        <DarkModeEditor />
      </Section>
      <Section title="Custom CSS" defaultOpen={false}>
        <Field label="CSS" hint="Added to the email head. Many clients ignore it, so keep key styles inline.">
          <TextInput multiline value={b.customCss} onChange={(customCss) => set({ customCss }, 'body-css')} />
        </Field>
      </Section>
    </>
  );
}

const defaultFont = () => 'Arial, Helvetica, sans-serif';

/** Field options for a row's contents: the innermost repeat (row, then its group) decides. */
function rowOptions(design: EmailDesign, row: Row, schema: ReturnType<typeof useEditor>['schema'], includeRowRepeat = true): PathOption[] {
  if (includeRowRepeat && row.repeat) return sourcePathOptions(schema, row.repeat.source);
  const g = row.group ? design.groups?.[row.group] : null;
  if (g?.repeat) return sourcePathOptions(schema, g.repeat.source);
  return itemPathOptions(schema);
}

function GroupPanel({ group }: { group: RowGroup }) {
  const t = useT();
  const { update, schema, select, design } = useEditor();
  const set = (patch: Partial<RowGroup>, key?: string) => update((d) => updateGroup(d, group.id, patch), key);
  const repeat: RepeatSpec = group.repeat ?? { source: { kind: 'children' }, filter: null, sort: null, limit: 0, moreText: '' };
  const count = design.rows.filter((r) => r.group === group.id).length;
  return (
    <>
      <Section title="Group">
        <p className="mb-hint">{t(count === 1 ? "A container of 1 row. With repeat on, it is drawn once per item. Drop rows between the group's rows to add them." : "A container of {n} rows. With repeat on, all of them are drawn once per item, e.g. three rows per product. Drop rows between the group's rows to add them.", { n: count })}</p>
        <Field label="Name">
          <TextInput value={group.name ?? ''} onChange={(name) => set({ name }, `g-name-${group.id}`)} />
        </Field>
      </Section>
      <Section title="Repeat for each…" aliases={['Repeat for each item']}>
        <Toggle value={!!group.repeat} onChange={(on) => set({ repeat: on ? repeat : null })} label="Repeat these rows" />
        {group.repeat && <RepeatEditor value={group.repeat} onChange={(patch) => set({ repeat: { ...repeat, ...patch } })} />}
        {group.repeat && (
          <Field label="Space between items">
            <NumberInput value={group.gap} min={0} max={80} step={4} unit="px" onChange={(gap) => set({ gap }, `g-gap-${group.id}`)} />
          </Field>
        )}
        {group.repeat && <p className="mb-hint">{t("Inside the group, {item} reads the current item and {parent} the email's own record.", { item: '{{item.x}}', parent: '{{parent.x}}' })}</p>}
      </Section>
      <VisibilitySection hideOn={group.hideOn} condition={group.condition} onChange={(p) => set(p as Partial<RowGroup>)} options={itemPathOptions(schema)} />
      <SaveAsComponent rowIds={design.rows.filter((r) => r.group === group.id).map((r) => r.id)} defaultName={group.name ?? 'Group'} />
      <Section title="Remove" defaultOpen={false}>
        <div className="mb-inline">
          <button type="button" className="mb-btn" onClick={() => (update((d) => ungroup(d, group.id)), select({ kind: 'body' }))}>{t('Ungroup (keep rows)')}</button>
          <button type="button" className="mb-btn" onClick={() => (update((d) => removeGroup(d, group.id)), select({ kind: 'body' }))}>{t('Delete group and rows')}</button>
        </div>
      </Section>
    </>
  );
}

/**
 * The one place to repeat content per item. A row repeats on its own, or
 * together with the rows around it (a repeating group); both share the same
 * settings, and switching keeps them.
 */
function RepeatSection({ row }: { row: Row }) {
  const t = useT();
  const { design, update, select } = useEditor();
  const { mode, spec, groupId } = repeatOf(design, row.id);
  const i = design.rows.findIndex((r) => r.id === row.id);
  const prev = design.rows[i - 1];
  const next = design.rows[i + 1];
  const group = groupId ? design.groups?.[groupId] : null;
  const members = groupId ? design.rows.filter((r) => r.group === groupId).length : 0;
  const stuck = mode === RepeatMode.Rows && members > 1 && !canLeaveGroup(design, row.id);
  const setMode = (m: RepeatMode) =>
    update((d) => {
      const r = setRepeatMode(d, row.id, m);
      return r.design;
    });
  const setSpec = (patch: Partial<RepeatSpec>) =>
    update((d) => (mode === RepeatMode.Row ? updateRow(d, row.id, { repeat: { ...spec!, ...patch } }) : updateGroup(d, groupId!, { repeat: { ...spec!, ...patch } })));
  const options: { value: RepeatMode; label: string }[] = [
    { value: RepeatMode.Off, label: 'Off' },
    ...(stuck ? [] : [{ value: RepeatMode.Row as RepeatMode, label: 'This row' }]),
    { value: RepeatMode.Rows, label: 'With other rows' },
  ];
  return (
    <Section title="Repeat for each…" aliases={['Repeat row for each item', 'Repeating group']} defaultOpen={mode !== RepeatMode.Off || !!row.group}>
      <Field label="Repeat">
        <Segmented value={mode} onChange={setMode} options={options} />
      </Field>
      {mode === RepeatMode.Off && <p className="mb-hint">{t('Draw this row once per item, such as a card for each product. Pick “With other rows” to repeat a title row, a details row and a price row together.')}</p>}
      {mode === RepeatMode.Rows && (
        <p className="mb-hint">
          {members === 1
            ? t('This row repeats as a group of 1 row. Add the row above or below to repeat them together.')
            : t('This row repeats with the {n} rows of “{name}”.', { n: members, name: group?.name || t('Repeating group') })}
        </p>
      )}
      {mode !== RepeatMode.Off && spec && <RepeatEditor value={spec} onChange={setSpec} />}
      {mode !== RepeatMode.Off && <p className="mb-hint">{t("Inside, {item} reads the current item and {parent} the email's own record.", { item: '{{item.x}}', parent: '{{parent.x}}' })}</p>}
      {(mode === RepeatMode.Rows || row.group) && (
        <div className="mb-repeat-actions">
          {prev && prev.group !== row.group && prev.group && <button type="button" className="mb-btn" onClick={() => update((d) => setRowGroup(d, row.id, prev.group!))}>{t('Join the group above')}</button>}
          {next && next.group !== row.group && next.group && next.group !== prev?.group && <button type="button" className="mb-btn" onClick={() => update((d) => setRowGroup(d, row.id, next.group!))}>{t('Join the group below')}</button>}
          {groupId && prev && !prev.group && <button type="button" className="mb-btn" onClick={() => update((d) => setRowGroup(d, prev.id, groupId))}>{t('Add the row above')}</button>}
          {groupId && next && !next.group && <button type="button" className="mb-btn" onClick={() => update((d) => setRowGroup(d, next.id, groupId))}>{t('Add the row below')}</button>}
          {groupId && <button type="button" className="mb-btn" onClick={() => select({ kind: 'group', id: groupId })}>{t('Group settings')}</button>}
        </div>
      )}
      {mode === RepeatMode.Off && !row.group && (prev?.group || next?.group) && (
        <div className="mb-repeat-actions">
          {prev?.group && <button type="button" className="mb-btn" onClick={() => update((d) => setRowGroup(d, row.id, prev.group!))}>{t('Join the group above')}</button>}
          {next?.group && next.group !== prev?.group && <button type="button" className="mb-btn" onClick={() => update((d) => setRowGroup(d, row.id, next.group!))}>{t('Join the group below')}</button>}
        </div>
      )}
    </Section>
  );
}

function VisibilitySection({ hideOn, condition, onChange, options }: { hideOn?: Device | null; condition?: Row['condition']; onChange: (p: { hideOn?: Device | null; condition?: Row['condition'] }) => void; options: PathOption[] }) {
  const t = useT();
  return (
    <Section title="Visibility" defaultOpen={!!(hideOn || condition?.rules?.length)}>
      <Field label="Show on">
        <Segmented
          value={(hideOn === Device.Mobile ? DeviceChoice.Desktop : hideOn === 'desktop' ? DeviceChoice.Mobile : DeviceChoice.All) as DeviceChoice}
          onChange={(v) => onChange({ hideOn: v === DeviceChoice.All ? null : v === Device.Desktop ? Device.Mobile : Device.Desktop })}
          options={[
            { value: DeviceChoice.All, label: 'All' },
            { value: DeviceChoice.Desktop, label: 'Desktop only' },
            { value: DeviceChoice.Mobile, label: 'Mobile only' },
          ]}
        />
      </Field>
      <Field label="Show only when">
        <ConditionEditor value={condition} onChange={(c) => onChange({ condition: c })} options={options} />
      </Field>
    </Section>
  );
}

function RowPanel({ row }: { row: Row }) {
  const t = useT();
  const { update, schema, design } = useEditor();
  const p = row.props;
  const set = (patch: Partial<Row['props']>, key?: string) => update((d) => updateRow(d, row.id, { props: { ...row.props, ...patch } }), key);
  const patchRow = (patch: Partial<Row>) => update((d) => updateRow(d, row.id, patch));
  return (
    <>
      <Section title="Layout">
        <Field label="Columns" hint="Removing columns moves their blocks into the last column">
          <div className="mb-layout-pick">
            {ROW_LAYOUTS.map((cells) => (
              <button
                key={cells.join('-')}
                type="button"
                className={cells.join(',') === row.cells.join(',') ? 'is-active' : ''}
                onClick={() => update((d) => setRowCells(d, row.id, cells))}
                title={cells.join(' : ')}
              >
                <span className="mb-layout-preview">
                  {cells.map((c, i) => (
                    <span key={i} style={{ flex: c }} />
                  ))}
                </span>
              </button>
            ))}
          </div>
        </Field>
        <Toggle value={p.stackOnMobile !== false} onChange={(stackOnMobile) => set({ stackOnMobile })} label="Stack columns on mobile" />
        <Field label="Name" hint="Shown when saving the row">
          <TextInput value={row.name ?? ''} onChange={(name) => update((d) => updateRow(d, row.id, { name }), 'row-name')} />
        </Field>
      </Section>
      <Section title="Style">
        <Field label="Outer background">
          <ColorInput value={p.backgroundColor} onChange={(backgroundColor) => set({ backgroundColor }, 'row-bg')} />
        </Field>
        <Field label="Content background">
          <ColorInput value={p.contentBackgroundColor} onChange={(contentBackgroundColor) => set({ contentBackgroundColor }, 'row-cbg')} />
        </Field>
        <Field label="Background image">
          <ImageInput value={p.backgroundImage} onChange={(backgroundImage) => set({ backgroundImage }, 'row-bgi')} />
        </Field>
        <Field label="Padding">
          <PaddingInput value={p.padding} onChange={(padding) => set({ padding }, 'row-pad')} />
        </Field>
        <Field label="Corner radius">
          <NumberInput value={p.borderRadius} min={0} max={40} unit="px" onChange={(borderRadius) => set({ borderRadius }, 'row-r')} />
        </Field>
      </Section>
      <RepeatSection row={row} />
      {!row.group && <SaveAsComponent rowIds={[row.id]} defaultName={row.name || 'Row'} />}
      <VisibilitySection hideOn={row.hideOn} condition={row.condition} onChange={patchRow} options={rowOptions(design, row, schema, false)} />
    </>
  );
}

function ColumnPanel({ columnId }: { columnId: string }) {
  const t = useT();
  const { design, update } = useEditor();
  const c = findColumn(design, columnId)!.column;
  const p = c.props;
  const set = (patch: Partial<typeof p>, key?: string) => update((d) => updateColumn(d, columnId, patch), key);
  return (
    <Section title="Column">
      <Field label="Background">
        <ColorInput value={p.backgroundColor} onChange={(backgroundColor) => set({ backgroundColor }, 'col-bg')} />
      </Field>
      <Field label="Padding">
        <PaddingInput value={p.padding} onChange={(padding) => set({ padding }, 'col-pad')} />
      </Field>
      <Field label="Border">
        <BorderInput value={p.border} onChange={(border) => set({ border })} />
      </Field>
      <Field label="Corner radius">
        <NumberInput value={p.borderRadius} min={0} max={40} unit="px" onChange={(borderRadius) => set({ borderRadius }, 'col-r')} />
      </Field>
      <Field label="Vertical align">
        <Segmented value={p.verticalAlign} onChange={(verticalAlign) => set({ verticalAlign })} options={[{ value: VAlign.Top, label: 'Top' }, { value: VAlign.Middle, label: 'Middle' }, { value: VAlign.Bottom, label: 'Bottom' }]} />
      </Field>
    </Section>
  );
}

function BlockPanel({ block, row }: { block: Block; row: Row }) {
  const t = useT();
  const { update, schema, design } = useEditor();
  const set = (patch: Record<string, unknown>, key?: string) => update((d) => updateBlockProps(d, block.id, patch), key ? `${block.id}-${key}` : undefined);
  const options = rowOptions(design, row, schema);
  const p = block.props as any;
  return (
    <>
      <BlockFields block={block} set={set} options={options} />
      <Section title="Spacing" defaultOpen={false}>
        {block.type !== BlockType.Spacer && (
          <Field label="Padding">
            <PaddingInput value={p.padding} onChange={(padding) => set({ padding }, 'pad')} />
          </Field>
        )}
        <Field label="Background">
          <ColorInput value={p.backgroundColor} onChange={(backgroundColor) => set({ backgroundColor }, 'bg')} />
        </Field>
      </Section>
      <VisibilitySection hideOn={block.hideOn} condition={block.condition} onChange={(patch) => update((d) => updateBlock(d, block.id, patch as Partial<Block>))} options={options} />
      <Section title="Reset" defaultOpen={false}>
        <button type="button" className="mb-btn" onClick={() => update((d) => updateBlockProps(d, block.id, defaultProps(block.type) as any))}>
          {t('Reset this block to defaults')}
        </button>
      </Section>
    </>
  );
}

function TypographyFields({ p, set }: { p: any; set: (patch: Record<string, unknown>, key?: string) => void }) {
  return (
    <>
      <Field label="Font">
        <FontSelect value={p.fontFamily} onChange={(fontFamily) => set({ fontFamily })} />
      </Field>
      <div className="mb-inline">
        <Field label="Size">
          <NumberInput value={p.fontSize} min={8} max={72} unit="px" onChange={(fontSize) => set({ fontSize }, 'fs')} />
        </Field>
        {'lineHeight' in p && (
          <Field label="Line height">
            <NumberInput value={p.lineHeight} min={0.8} max={3} step={0.1} onChange={(lineHeight) => set({ lineHeight }, 'lh')} />
          </Field>
        )}
      </div>
      <Field label="Colour">
        <ColorInput value={p.color} onChange={(color) => set({ color }, 'color')} />
      </Field>
      <Field label="Align">
        <AlignInput value={p.align} onChange={(align) => set({ align })} justify={'lineHeight' in p} />
      </Field>
    </>
  );
}

const NETWORKS: SocialNetwork[] = [SocialNetwork.Facebook, SocialNetwork.X, SocialNetwork.Instagram, SocialNetwork.Linkedin, SocialNetwork.Youtube, SocialNetwork.Tiktok, SocialNetwork.Pinterest, SocialNetwork.Github, SocialNetwork.Whatsapp, SocialNetwork.Web, SocialNetwork.Email];
/** Network names: brands stay as they are; web and email are words. */
const NETWORK_LABELS: Partial<Record<SocialNetwork, string>> = { facebook: 'Facebook', x: 'X', instagram: 'Instagram', linkedin: 'LinkedIn', youtube: 'YouTube', tiktok: 'TikTok', pinterest: 'Pinterest', github: 'GitHub', whatsapp: 'WhatsApp', web: 'Website', email: 'Email' };

function BlockFields({ block, set, options }: { block: Block; set: (patch: Record<string, unknown>, key?: string) => void; options: PathOption[] }) {
  const t = useT();
  const { schema } = useEditor();
  switch (block.type) {
    case BlockType.Text:
      return (
        <Section title="Text">
          <p className="mb-hint">{t('Click the text on the canvas to edit it. Use the merge tag button to insert fields.')}</p>
          <TypographyFields p={block.props} set={set} />
          <Field label="Letter spacing">
            <NumberInput value={block.props.letterSpacing} min={-2} max={10} step={0.5} unit="px" onChange={(letterSpacing) => set({ letterSpacing }, 'ls')} />
          </Field>
        </Section>
      );
    case BlockType.Heading:
      return (
        <Section title="Heading">
          <Field label="Level">
            <Segmented value={String(block.props.level) as any} onChange={(v) => set({ level: Number(v) })} options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: `H${n}` }))} />
          </Field>
          <Field label="Weight">
            <Select value={block.props.fontWeight} onChange={(fontWeight) => set({ fontWeight })} options={[400, 500, 600, 700, 800].map((n) => ({ value: n, label: String(n) }))} />
          </Field>
          <TypographyFields p={block.props} set={set} />
        </Section>
      );
    case BlockType.Image:
      return (
        <Section title="Image">
          <Field label="Image URL">
            <ImageInput value={block.props.src} onChange={(src) => set({ src }, 'src')} />
          </Field>
          {!block.props.decorative && (
            <Field label="Alt text" hint="Shown when images are blocked, read by screen readers">
              <MergeTagInput value={block.props.alt} onChange={(alt) => set({ alt }, 'alt')} />
            </Field>
          )}
          <Toggle value={!!block.props.decorative} onChange={(decorative) => set({ decorative })} label="Decorative image (screen readers skip it)" />
          <Field label="Link">
            <MergeTagInput value={block.props.href} onChange={(href) => set({ href }, 'href')} placeholder="https://" />
          </Field>
          <Field label="Width" hint="0 = full width">
            <NumberInput value={block.props.width} min={0} max={900} step={10} unit="px" onChange={(width) => set({ width }, 'w')} />
          </Field>
          <Field label="Align">
            <AlignInput value={block.props.align} onChange={(align) => set({ align })} />
          </Field>
          <Field label="Corner radius">
            <NumberInput value={block.props.borderRadius} min={0} max={200} unit="px" onChange={(borderRadius) => set({ borderRadius }, 'r')} />
          </Field>
        </Section>
      );
    case BlockType.Button:
      return (
        <>
          <Section title="Button">
            <Field label="Label">
              <MergeTagInput value={block.props.text} onChange={(text) => set({ text }, 'text')} />
            </Field>
            <Field label="Link" hint="https://, mailto:, tel: or a merge tag">
              <MergeTagInput value={block.props.href} onChange={(href) => set({ href }, 'href')} placeholder="https://" />
            </Field>
            <Field label="Align">
              <AlignInput value={block.props.align} onChange={(align) => set({ align })} />
            </Field>
            <Toggle value={block.props.fullWidth} onChange={(fullWidth) => set({ fullWidth })} label="Full width" />
          </Section>
          <Section title="Button style">
            <Field label="Button colour">
              <ColorInput value={block.props.buttonColor} onChange={(buttonColor) => set({ buttonColor }, 'bc')} allowEmpty={false} />
            </Field>
            <Field label="Text colour">
              <ColorInput value={block.props.textColor} onChange={(textColor) => set({ textColor }, 'tc')} allowEmpty={false} />
            </Field>
            <div className="mb-inline">
              <Field label="Size">
                <NumberInput value={block.props.fontSize} min={8} max={40} unit="px" onChange={(fontSize) => set({ fontSize }, 'fs')} />
              </Field>
              <Field label="Radius">
                <NumberInput value={block.props.borderRadius} min={0} max={60} unit="px" onChange={(borderRadius) => set({ borderRadius }, 'r')} />
              </Field>
            </div>
            <Field label="Inner padding">
              <PaddingInput value={block.props.innerPadding} onChange={(innerPadding) => set({ innerPadding }, 'ip')} />
            </Field>
            <Field label="Border">
              <BorderInput value={block.props.border} onChange={(border) => set({ border })} />
            </Field>
          </Section>
        </>
      );
    case BlockType.Divider:
      return (
        <Section title="Divider">
          <Field label="Colour">
            <ColorInput value={block.props.color} onChange={(color) => set({ color }, 'c')} allowEmpty={false} />
          </Field>
          <div className="mb-inline">
            <Field label="Thickness">
              <NumberInput value={block.props.thickness} min={1} max={20} unit="px" onChange={(thickness) => set({ thickness }, 't')} />
            </Field>
            <Field label="Width">
              <NumberInput value={block.props.widthPercent} min={5} max={100} step={5} unit="%" onChange={(widthPercent) => set({ widthPercent }, 'w')} />
            </Field>
          </div>
          <Field label="Style">
            <Segmented value={block.props.style} onChange={(style) => set({ style })} options={[{ value: BorderStyle.Solid, label: 'Solid' }, { value: BorderStyle.Dashed, label: 'Dashed' }, { value: BorderStyle.Dotted, label: 'Dotted' }]} />
          </Field>
          <Field label="Align">
            <AlignInput value={block.props.align} onChange={(align) => set({ align })} />
          </Field>
        </Section>
      );
    case BlockType.Spacer:
      return (
        <Section title="Spacer">
          <Field label="Height">
            <NumberInput value={block.props.height} min={1} max={300} step={4} unit="px" onChange={(height) => set({ height }, 'h')} />
          </Field>
        </Section>
      );
    case BlockType.Html:
      return (
        <Section title="HTML">
          <Field label="Code" hint="Scripts, forms and event handlers are removed. Merge tags work here too.">
            <TextInput multiline value={block.props.html} onChange={(html) => set({ html }, 'html')} />
          </Field>
        </Section>
      );
    case BlockType.Social: {
      const icons = block.props.icons;
      return (
        <Section title="Social links">
          {icons.map((ic, i) => (
            <ItemCard
              key={i}
              title={NETWORK_LABELS[ic.network] ?? ic.network}
              head={<Select ariaLabel={t('Network')} value={ic.network} onChange={(network) => set({ icons: icons.map((x, j) => (j === i ? { ...x, network } : x)) })} options={NETWORKS.map((n) => ({ value: n, label: NETWORK_LABELS[n] ?? n }))} />}
              index={i}
              count={icons.length}
              onMove={(to) => set({ icons: moveItem(icons, i, to) })}
              onRemove={() => set({ icons: icons.filter((_, j) => j !== i) })}
            >
              <MergeTagInput value={ic.href} ariaLabel={t('Link')} onChange={(href) => set({ icons: icons.map((x, j) => (j === i ? { ...x, href } : x)) }, `icon-${i}`)} placeholder="https://" />
            </ItemCard>
          ))}
          <button type="button" className="mb-btn" onClick={() => set({ icons: [...icons, { network: 'web', href: 'https://' }] })}>
            + {t('Add link')}
          </button>
          <div className="mb-inline">
            <Field label="Icon size">
              <NumberInput value={block.props.iconSize} min={16} max={64} unit="px" onChange={(iconSize) => set({ iconSize }, 'is')} />
            </Field>
            <Field label="Spacing">
              <NumberInput value={block.props.spacing} min={0} max={40} unit="px" onChange={(spacing) => set({ spacing }, 'sp')} />
            </Field>
          </div>
          <Field label="Shape">
            <Segmented value={block.props.shape} onChange={(shape) => set({ shape })} options={[{ value: SocialShape.Circle, label: 'Circle' }, { value: SocialShape.Rounded, label: 'Rounded' }, { value: SocialShape.Square, label: 'Square' }]} />
          </Field>
          <Field label="Align">
            <AlignInput value={block.props.align} onChange={(align) => set({ align })} />
          </Field>
        </Section>
      );
    }
    case BlockType.Menu: {
      const items = block.props.items;
      return (
        <Section title="Menu">
          {items.map((it, i) => (
            <ItemCard key={i} title={it.text || t('Item {n}', { n: i + 1 })} raw index={i} count={items.length} onMove={(to) => set({ items: moveItem(items, i, to) })} onRemove={() => set({ items: items.filter((_, j) => j !== i) })}>
              <Field label="Label">
                <MergeTagInput value={it.text} onChange={(text) => set({ items: items.map((x, j) => (j === i ? { ...x, text } : x)) }, `mt-${i}`)} placeholder="Label" />
              </Field>
              <Field label="Link">
                <MergeTagInput value={it.href} onChange={(href) => set({ items: items.map((x, j) => (j === i ? { ...x, href } : x)) }, `mh-${i}`)} placeholder="https://" />
              </Field>
            </ItemCard>
          ))}
          <button type="button" className="mb-btn" onClick={() => set({ items: [...items, { text: 'Link', href: 'https://' }] })}>
            + {t('Add item')}
          </button>
          <Field label="Layout">
            <Segmented value={block.props.layout} onChange={(layout) => set({ layout })} options={[{ value: Orientation.Horizontal, label: 'Horizontal' }, { value: Orientation.Vertical, label: 'Vertical' }]} />
          </Field>
          <Field label="Separator">
            <TextInput value={block.props.separator} onChange={(separator) => set({ separator }, 'sep')} />
          </Field>
          <Field label="Colour">
            <ColorInput value={block.props.color} onChange={(color) => set({ color }, 'c')} />
          </Field>
          {block.props.separator && block.props.layout !== Orientation.Vertical && (
            <Field label="Separator colour">
              <ColorInput value={block.props.separatorColor ?? ''} onChange={(separatorColor) => set({ separatorColor }, 'sc')} />
            </Field>
          )}
          <Field label="Size">
            <NumberInput value={block.props.fontSize} min={8} max={32} unit="px" onChange={(fontSize) => set({ fontSize }, 'fs')} />
          </Field>
          <Field label="Align">
            <AlignInput value={block.props.align} onChange={(align) => set({ align })} />
          </Field>
        </Section>
      );
    }
    case BlockType.Video:
      return (
        <Section title="Video">
          <Field label="Video URL" hint="YouTube links get a thumbnail automatically. Email clients can't play video, so it links out.">
            <TextInput value={block.props.url} onChange={(url) => set({ url }, 'url')} placeholder="https://youtube.com/watch?v=…" />
          </Field>
          <Field label="Custom thumbnail">
            <ImageInput value={block.props.thumbnail} onChange={(thumbnail) => set({ thumbnail }, 'th')} />
          </Field>
          <Field label="Alt text">
            <MergeTagInput value={block.props.alt} onChange={(alt) => set({ alt }, 'alt')} />
          </Field>
          <Field label="Align">
            <AlignInput value={block.props.align} onChange={(align) => set({ align })} />
          </Field>
        </Section>
      );
    case BlockType.Table:
      return <TableFields block={block} set={set} />;
    case BlockType.Timer: {
      const p = block.props;
      return (
        <>
          <Section title="Countdown">
            <Field label="Ends at" hint="Pick a date and time, or use a date field below.">
              <DateTimeInput value={p.endAt} onChange={(endAt) => set({ endAt }, 'end')} />
            </Field>
            <Field label="Or use a date field">
              <Select
                value={tagPath(p.endAt).replace(/^item\./, '')}
                onChange={(v) => v && set({ endAt: `{{${v.includes('.') ? v : `item.${v}`}}}` })}
                options={[{ value: '', label: 'Choose a field…' }, ...options.filter((o) => !o.type || /date|time/.test(o.type)).map((o) => ({ value: o.value, label: o.label, raw: true }))]}
              />
            </Field>
            <Field label="Time zone" hint="Empty means UTC.">
              <TimeZoneInput value={p.timezone} onChange={(timezone) => set({ timezone }, 'tz')} placeholder="UTC" />
            </Field>
            <Toggle value={p.showDays} onChange={(showDays) => set({ showDays })} label="Show days" />
            <Toggle value={p.showSeconds} onChange={(showSeconds) => set({ showSeconds })} label="Show seconds" />
            <Field label="After it ends">
              <MergeTagInput value={p.expiredText} onChange={(expiredText) => set({ expiredText }, 'exp')} />
            </Field>
          </Section>
          <Section title="Live timer image" defaultOpen={!!p.imageUrl}>
            <Field label="Timer image URL" hint="Your endpoint returns an animated GIF. Placeholders: {end} {bg} {color} {labelColor} {fontSize} {labels}. Empty shows a static countdown worked out when the email is sent.">
              <TextInput value={p.imageUrl} onChange={(imageUrl) => set({ imageUrl }, 'img')} placeholder="https://timer.example.com/t.gif?end={end}" example />
            </Field>
            <Field label="Width">
              <NumberInput value={p.width} min={0} max={800} unit="px" onChange={(width) => set({ width }, 'w')} />
            </Field>
          </Section>
          <Section title="Style">
            <Field label="Digit background">
              <ColorInput value={p.digitBackground} onChange={(digitBackground) => set({ digitBackground }, 'db')} />
            </Field>
            <Field label="Digit colour">
              <ColorInput value={p.digitColor} onChange={(digitColor) => set({ digitColor }, 'dc')} allowEmpty={false} />
            </Field>
            <Field label="Label colour">
              <ColorInput value={p.labelColor} onChange={(labelColor) => set({ labelColor }, 'lc')} allowEmpty={false} />
            </Field>
            <Field label="Digit size">
              <NumberInput value={p.fontSize} min={12} max={72} unit="px" onChange={(fontSize) => set({ fontSize }, 'fs')} />
            </Field>
            <Field label="Align">
              <AlignInput value={p.align} onChange={(align) => set({ align })} />
            </Field>
          </Section>
          <Section title="Labels" defaultOpen={false}>
            {(['days', 'hours', 'minutes', 'seconds'] as const).map((k) => (
              <Field key={k} label={k[0].toUpperCase() + k.slice(1)}>
                <TextInput value={p.labels[k]} onChange={(v) => set({ labels: { ...p.labels, [k]: v } }, `lb-${k}`)} />
              </Field>
            ))}
          </Section>
        </>
      );
    }
    case BlockType.Custom:
      return <CustomFields block={block} set={set} />;
    case BlockType.Field:
      return (
        <>
          <Section title="Data field">
            <Field label="Field">
              <PathPicker value={block.props.path} onChange={(path) => set({ path })} options={options} />
            </Field>
            <Field label="Show as">
              <Select value={block.props.renderer} onChange={(renderer) => set({ renderer })} options={RENDERERS} />
            </Field>
            <FormatFields renderer={block.props.renderer} type={options.find((o) => o.value === block.props.path)?.type} format={block.props.format} onChange={(format) => set({ format })} />
            <Field label="If empty, show">
              <MergeTagInput value={block.props.fallback} onChange={(fallback) => set({ fallback }, 'fb')} placeholder="Nothing (hide)" />
            </Field>
            <div className="mb-inline">
              <Field label="Before">
                <MergeTagInput value={block.props.prefix} onChange={(prefix) => set({ prefix }, 'pre')} />
              </Field>
              <Field label="After">
                <MergeTagInput value={block.props.suffix} onChange={(suffix) => set({ suffix }, 'suf')} />
              </Field>
            </div>
          </Section>
          <Section title="Label">
            <Field label="Label text">
              <MergeTagInput value={block.props.label} onChange={(label) => set({ label, labelPosition: label && block.props.labelPosition === LabelPosition.None ? 'left' : block.props.labelPosition }, 'lbl')} />
            </Field>
            <Field label="Position">
              <Segmented value={block.props.labelPosition} onChange={(labelPosition) => set({ labelPosition })} options={[{ value: LabelPosition.None, label: 'Hidden' }, { value: LabelPosition.Left, label: 'Inline' }, { value: LabelPosition.Top, label: 'Above' }]} />
            </Field>
            <Field label="Label colour">
              <ColorInput value={block.props.labelColor} onChange={(labelColor) => set({ labelColor }, 'lc')} />
            </Field>
          </Section>
          <Section title="Text style" defaultOpen={false}>
            <Field label="Weight">
              <Select value={block.props.fontWeight} onChange={(fontWeight) => set({ fontWeight })} options={[400, 500, 600, 700].map((n) => ({ value: n, label: String(n) }))} />
            </Field>
            <TypographyFields p={block.props} set={set} />
          </Section>
        </>
      );
    case BlockType.Repeater: {
      const p = block.props;
      const itemOptions = sourcePathOptions(schema, p.source);
      return (
        <>
          <Section title="Repeat for each…" aliases={['Data']}>
            <p className="mb-hint">{t('One table line or list item per item. To repeat whole rows instead, select a row and use Repeat for each….')}</p>
            <RepeatEditor value={p} onChange={(patch) => set(patch as Record<string, unknown>)} />
          </Section>
          <Section title="Layout">
            <Field label="Show as">
              <Segmented value={p.layout} onChange={(layout) => set({ layout })} options={[{ value: RepeaterLayout.Table, label: 'Table' }, { value: RepeaterLayout.List, label: 'List' }]} />
            </Field>
            {p.layout === RepeaterLayout.Table ? (
              <>
                <RepeaterColumnsEditor columns={p.columns} options={itemOptions} onChange={(columns) => set({ columns })} />
                <Toggle value={p.showHeader} onChange={(showHeader) => set({ showHeader })} label="Header row" />
                <Toggle value={p.showTotals} onChange={(showTotals) => set({ showTotals })} label="Totals row" />
                {p.showTotals && (
                  <Field label="Totals label">
                    <MergeTagInput value={p.totalsLabel} onChange={(totalsLabel) => set({ totalsLabel }, 'tl')} />
                  </Field>
                )}
              </>
            ) : (
              <>
                <Field label="Line template" hint="Merge tags read from each item, e.g. {{item.name}}">
                  <MergeTagInput value={p.listTemplate} onChange={(listTemplate) => set({ listTemplate }, 'lt')} />
                </Field>
                <Field label="List style">
                  <Segmented value={p.listStyle} onChange={(listStyle) => set({ listStyle })} options={[{ value: ListStyle.Bullets, label: 'Bullets' }, { value: ListStyle.Numbers, label: 'Numbers' }, { value: ListStyle.Plain, label: 'Plain' }]} />
                </Field>
              </>
            )}
            <Field label="When there are no items">
              <MergeTagInput value={p.emptyText} onChange={(emptyText) => set({ emptyText }, 'et')} placeholder="Hide the block" />
            </Field>
          </Section>
          <TableStyleSection p={p} set={set} />
        </>
      );
    }
    default:
      return null;
  }
}

function TableStyleSection({ p, set }: { p: any; set: (patch: Record<string, unknown>, key?: string) => void }) {
  const t = useT();
  return (
    <Section title="Table style" defaultOpen={false}>
      <Field label="Header background">
        <ColorInput value={p.headerBackground} onChange={(headerBackground) => set({ headerBackground }, 'hb')} />
      </Field>
      <Field label="Header text">
        <ColorInput value={p.headerColor} onChange={(headerColor) => set({ headerColor }, 'hc')} />
      </Field>
      <Field label="Text colour">
        <ColorInput value={p.color} onChange={(color) => set({ color }, 'c')} />
      </Field>
      <div className="mb-inline">
        <Field label="Font size">
          <NumberInput value={p.fontSize} min={8} max={24} unit="px" onChange={(fontSize) => set({ fontSize }, 'fs')} />
        </Field>
        <Field label="Border">
          <NumberInput value={p.borderWidth} min={0} max={6} unit="px" onChange={(borderWidth) => set({ borderWidth }, 'bw')} />
        </Field>
      </div>
      <Field label="Border colour">
        <ColorInput value={p.borderColor} onChange={(borderColor) => set({ borderColor }, 'bc')} />
      </Field>
      <Toggle value={p.stripe} onChange={(stripe) => set({ stripe })} label="Striped rows" />
      {p.stripe && (
        <Field label="Stripe colour">
          <ColorInput value={p.stripeColor} onChange={(stripeColor) => set({ stripeColor }, 'sc')} />
        </Field>
      )}
      <Field label="Cell padding">
        <PaddingInput value={p.cellPadding} onChange={(cellPadding) => set({ cellPadding }, 'cp')} />
      </Field>
    </Section>
  );
}

function TableCells({ p, cols, set, large }: { p: Extract<Block, { type: typeof BlockType.Table }>['props']; cols: number; set: (patch: Record<string, unknown>, key?: string) => void; large?: boolean }) {
  const t = useT();
  return (
    <div className="mb-table-scroll" role="group" aria-label={t('Table cells')}>
        <div className={`mb-table-grid${large ? ' is-large' : ''}`} style={{ gridTemplateColumns: `repeat(${cols}, minmax(${large ? 160 : 112}px, 1fr))` }}>
          {p.showHeader &&
            p.headers.map((h, i) => (
              <MergeTagInput key={`h${i}`} value={h} ariaLabel={t('Header {n}', { n: i + 1 })} onChange={(v) => set({ headers: p.headers.map((x, j) => (j === i ? v : x)) }, `h${i}`)} />
            ))}
          {p.rows.map((r, ri) =>
            r.map((cell, ci) => (
              <MergeTagInput
                key={`${ri}-${ci}`}
                value={cell}
                ariaLabel={t('Row {r}, column {c}', { r: ri + 1, c: ci + 1 })}
                onChange={(v) => set({ rows: p.rows.map((row, a) => (a === ri ? row.map((x, b) => (b === ci ? v : x)) : row)) }, `c${ri}-${ci}`)}
              />
            ))
          )}
        </div>
    </div>
  );
}

function TableFields({ block, set }: { block: Extract<Block, { type: typeof BlockType.Table }>; set: (patch: Record<string, unknown>, key?: string) => void }) {
  const t = useT();
  const icon = useIcon();
  const [large, setLarge] = React.useState(false);
  const opener = React.useRef<HTMLButtonElement>(null);
  const p = block.props;
  const cols = Math.max(p.headers.length, ...p.rows.map((r) => r.length), 1);
  const setCols = (n: number) => {
    n = Math.max(1, Math.min(8, n));
    const fit = (r: string[], fill: string) => (r.length >= n ? r.slice(0, n) : [...r, ...Array(n - r.length).fill(fill)]);
    set({ headers: fit(p.headers, 'Column'), rows: p.rows.map((r) => fit(r, '')) });
  };
  const setRows = (n: number) => {
    n = Math.max(1, Math.min(50, n));
    set({ rows: p.rows.length >= n ? p.rows.slice(0, n) : [...p.rows, ...Array.from({ length: n - p.rows.length }, () => Array(cols).fill(''))] });
  };
  return (
    <>
      <Section title="Table">
        <div className="mb-inline">
          <Field label="Columns">
            <NumberInput value={cols} min={1} max={8} onChange={setCols} />
          </Field>
          <Field label="Rows">
            <NumberInput value={p.rows.length} min={1} max={50} onChange={setRows} />
          </Field>
        </div>
        <Toggle value={p.showHeader} onChange={(showHeader) => set({ showHeader })} label="Header row" />
        <TableCells p={p} cols={cols} set={set} />
        <button type="button" className="mb-btn" ref={opener} aria-haspopup="dialog" onClick={() => setLarge(true)}>
          {icon(EditorIcon.Fullscreen)} {t('Edit cells in a large view')}
        </button>
        {large && (
          <FieldDialog title="Table cells" anchor={opener.current} className="is-wide" onClose={() => setLarge(false)}>
            <TableCells p={p} cols={cols} set={set} large />
          </FieldDialog>
        )}
        <p className="mb-hint">{t('Cells accept merge tags. For rows that come from data, use the Repeating table block.')}</p>
      </Section>
      <TableStyleSection p={p} set={set} />
    </>
  );
}

function CustomFields({ block, set }: { block: Extract<Block, { type: typeof BlockType.Custom }>; set: (patch: Record<string, unknown>, key?: string) => void }) {
  const { customBlocks } = useEditor();
  const t = useT();
  const def = customBlocks[block.props.kind];
  if (!def) return <p className="mb-hint">{t('No definition for “{kind}”. Pass it in the customBlocks prop.', { kind: block.props.kind })}</p>;
  const v = block.props.values;
  const put = (key: string, value: unknown) => set({ values: { ...v, [key]: value } }, `cv-${key}`);
  return (
    <Section title={def.label}>
      {def.fields.map((f) => {
        const cur = v[f.key];
        let input: React.ReactNode;
        switch (f.kind) {
          case CustomFieldKind.Textarea:
            input = <TextInput multiline value={String(cur ?? '')} onChange={(x) => put(f.key, x)} />;
            break;
          case CustomFieldKind.Number:
            input = <NumberInput value={Number(cur ?? 0)} onChange={(x) => put(f.key, x)} />;
            break;
          case CustomFieldKind.Color:
            input = <ColorInput value={String(cur ?? '')} onChange={(x) => put(f.key, x)} />;
            break;
          case CustomFieldKind.Image:
            input = <ImageInput value={String(cur ?? '')} onChange={(x) => put(f.key, x)} />;
            break;
          case CustomFieldKind.Select:
            input = <Select value={String(cur ?? '')} onChange={(x) => put(f.key, x)} options={f.options ?? []} />;
            break;
          case CustomFieldKind.Toggle:
            return <Toggle key={f.key} value={!!cur} onChange={(x) => put(f.key, x)} label={f.label} />;
          default:
            input = <TextInput value={String(cur ?? '')} onChange={(x) => put(f.key, x)} placeholder={f.kind === CustomFieldKind.Url ? 'https://…' : undefined} />;
        }
        return (
          <Field key={f.key} label={f.label} hint={f.hint}>
            {input}
          </Field>
        );
      })}
    </Section>
  );
}

function LinkedRowPanel({ row }: { row: Row }) {
  const t = useT();
  const { components, update, select, onEditComponent, design, schema, reportError } = useEditor();
  const ref = row.component!;
  const info = useComponent(components, ref.componentId);
  const versions = useComponentVersions(components, ref.componentId);
  const current = useComponentVersion(components, ref.componentId, ref.version);
  const [error, setError] = React.useState('');
  const uses = design.rows.filter((r) => r.component?.componentId === ref.componentId).length;
  if (!components) return <p className="mb-hint">{t('Pass the components prop to manage linked components.')}</p>;
  const c = info.data;
  const options = [
    { value: 'latest', label: c ? t('Latest (v{v})', { v: c.latestVersion }) : t('Latest'), raw: true },
    ...Object.entries(c?.tags ?? {}).map(([t, n]) => ({ value: t, label: `${t} (v${n})`, raw: true })),
    ...(versions.data ?? []).map((v) => ({ value: `v${v.version}`, label: `v${v.version}${v.note ? ` · ${v.note}` : ''}`, raw: true })),
  ];
  const value = typeof ref.version === 'number' ? `v${ref.version}` : /^\d+$/.test(ref.version) ? `v${ref.version}` : ref.version;
  if (!options.some((o) => o.value === value)) options.push({ value, label: t('{value} (missing)', { value }), raw: true });
  const slots = current.data?.slots ?? [];
  const overrides = ref.overrides ?? {};
  const slotDefault = (blockId: string, prop: string) => {
    const b = current.data?.rows.flatMap((r) => r.columns.flatMap((col) => col.blocks)).find((x) => x.id === blockId);
    return b ? String((b.props as unknown as Record<string, unknown>)[prop] ?? '') : '';
  };
  return (
    <>
      <Section title={c?.name ?? ref.componentId}>
        {c?.description && <p className="mb-hint">{c.description}</p>}
        <Field label="Version" hint="Latest follows every new version. A tag or a fixed version stays put until you change it.">
          <Select value={value} onChange={(v) => update((d) => setComponentVersion(d, { rowId: row.id, version: v }).design)} options={options} />
        </Field>
        {current.data && <p className="mb-hint">{current.data.note ? t('Showing v{v}: {note}', { v: current.data.version, note: current.data.note }) : t('Showing v{v}', { v: current.data.version })}</p>}
        {uses > 1 && (
          <button type="button" className="mb-btn" onClick={() => update((d) => setComponentVersionEverywhere(d, { componentId: ref.componentId, version: ref.version }).design)}>
            {t('Use this version for all {n} uses here', { n: uses })}
          </button>
        )}
        {current.error && <p className="mb-error">{current.error.message}</p>}
      </Section>
      {slots.length > 0 && (
        <Section title="Content for this template">
          {slots.map((s) => (
            <Field key={s.id} label={s.label}>
              <div className="mb-slot">
                <TextInput
                  multiline={s.prop === 'html'}
                  value={overrides[s.id] === undefined ? '' : String(overrides[s.id])}
                  placeholder={slotDefault(s.blockId, s.prop).replace(/<[^>]+>/g, ' ').trim().slice(0, 60)}
                  onChange={(v) => update((d) => setComponentOverrides(d, { rowId: row.id, overrides: { [s.id]: v === '' ? null : v } }).design, `slot-${row.id}-${s.id}`)}
                />
              </div>
            </Field>
          ))}
          <p className="mb-hint">{t('Empty fields use the component\'s own content.')}</p>
        </Section>
      )}
      <Section title="Actions">
        <div className="mb-actions">
          {onEditComponent && current.data && (
            <button type="button" className="mb-btn" onClick={() => onEditComponent(ref.componentId, current.data!.version)}>
              {t('Edit component')}
            </button>
          )}
          <button
            type="button"
            className="mb-btn"
            title={t('Replace the link with an editable copy. Later component changes won\'t reach this template.')}
            onClick={async () => {
              setError('');
              try {
                const r = await detachComponentRow(components, design, row.id);
                update(() => r.design);
                select({ kind: 'row', id: r.rowIds[0] });
              } catch (e) {
                reportError?.(EditorErrorSource.Component, e);
                setError(e instanceof Error ? e.message : String(e));
              }
            }}
          >
            {t('Detach (make a copy)')}
          </button>
        </div>
        {error && <p className="mb-error">{error}</p>}
      </Section>
      <VisibilitySection hideOn={row.hideOn} condition={row.condition} onChange={(patch) => update((d) => updateRow(d, row.id, patch))} options={rowOptions(design, row, schema, false)} />
    </>
  );
}

/** Hand rows to the host as a new component, or a new version of one, and link them. The host stores it. */
function SaveAsComponent({ rowIds, defaultName }: { rowIds: string[]; defaultName: string }) {
  const t = useT();
  const { components, onSaveComponent, design, update, select, reportError } = useEditor();
  const list = useComponents(components);
  const [target, setTarget] = React.useState('__new');
  const [name, setName] = React.useState(defaultName);
  const [note, setNote] = React.useState('');
  const [link, setLink] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState('');
  if (!onSaveComponent) return null;
  const isNew = target === '__new';
  return (
    <Section title="Save as central component" defaultOpen={false}>
      <Field label="Save to">
        <Select value={target} onChange={setTarget} options={[{ value: '__new', label: 'A new component' }, ...(list.data ?? []).map((c) => ({ value: c.id, label: t('New version of {name} (now v{v})', { name: c.name, v: c.latestVersion }) }))]} />
      </Field>
      {isNew && (
        <Field label="Name">
          <TextInput value={name} onChange={setName} />
        </Field>
      )}
      <Field label="Version note">
        <TextInput value={note} onChange={setNote} placeholder="What changed" />
      </Field>
      <Toggle value={link} onChange={setLink} label="Replace these rows with a live link" />
      <button
        type="button"
        className="mb-btn mb-btn-primary"
        disabled={busy || (isNew && !name.trim())}
        onClick={async () => {
          setBusy(true);
          setMsg('');
          try {
            const content = componentFromRows(design, { rowIds });
            const saved = await onSaveComponent({ ...(isNew ? { name: name.trim() } : { componentId: target }), ...(note ? { note } : {}), content });
            setMsg(t('Saved {name} v{v}.', { name: saved.componentId, v: saved.version }));
            (components as { clear?: (id?: string) => void } | null)?.clear?.(saved.componentId);
            list.reload();
            if (link) {
              const linked = linkRows(design, { rowIds, componentId: saved.componentId, version: 'latest' });
              update(() => linked.design);
              select({ kind: 'row', id: linked.id });
            }
          } catch (e) {
            reportError?.(EditorErrorSource.Component, e);
            setMsg(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? t('Saving…') : isNew ? t('Save component') : t('Save new version')}
      </button>
      {msg && <p className="mb-hint">{msg}</p>}
    </Section>
  );
}


function moveItem<T>(list: T[], from: number, to: number): T[] {
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(list.length - 1, to)), 0, item);
  return next;
}

/** One entry of a list (a social link, a menu item): its own fields, stacked, with move and remove. */
function ItemCard({ title, raw, head, index, count, onMove, onRemove, children }: { title: string; raw?: boolean; head?: React.ReactNode; index: number; count: number; onMove: (to: number) => void; onRemove: () => void; children: React.ReactNode }) {
  const t = useT();
  const icon = useIcon();
  const name = raw ? title : t(title);
  return (
    <div className="mb-item-card" role="group" aria-label={name}>
      <div className="mb-item-card-head">
        {head ? <div className="mb-item-card-pick">{head}</div> : <span className="mb-item-card-title"><bdi>{name}</bdi></span>}
        <button type="button" className="mb-icon-btn" title={t('Move up')} aria-label={t('Move up')} disabled={index === 0} onClick={() => onMove(index - 1)}>
          {icon(EditorIcon.MoveUp)}
        </button>
        <button type="button" className="mb-icon-btn" title={t('Move down')} aria-label={t('Move down')} disabled={index === count - 1} onClick={() => onMove(index + 1)}>
          {icon(EditorIcon.MoveDown)}
        </button>
        <button type="button" className="mb-icon-btn" title={t('Remove')} aria-label={t('Remove')} onClick={onRemove}>
          {icon(EditorIcon.Delete)}
        </button>
      </div>
      {children}
    </div>
  );
}
