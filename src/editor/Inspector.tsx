import React from 'react';
import { findBlock, findColumn, findRow, groupRows, removeGroup, setRowCells, setRowGroup, ungroup, updateBlock, updateBlockProps, updateBody, updateColumn, updateGroup, updateRow } from '../schema/ops';
import { defaultProps, ROW_LAYOUTS } from '../schema/defaults';
import type { Block, BodyProps, Device, EmailDesign, RepeatSpec, Row, RowGroup, SocialNetwork } from '../schema/types';
import { useEditor } from './context';
import { useConfig, useIcon, useT } from './config';
import { AlignInput, BorderInput, ColorInput, Field, FontSelect, ImageInput, NumberInput, PaddingInput, Section, Segmented, Select, TextInput, Toggle } from './controls';
import { ConditionEditor, FormatFields, PathPicker, RENDERERS, RepeatEditor, RepeaterColumnsEditor } from './DataControls';
import { itemPathOptions, PathOption, sourcePathOptions } from './dataOptions';
import { BLOCK_META } from './meta';
import { useComponent, useComponentVersion, useComponentVersions } from './hooks';
import { setComponentOverrides, setComponentVersion, setComponentVersionEverywhere } from '../api/components';
import { detachComponentRow, saveRowsAsComponent } from '../library/manage';
import { useComponents } from './hooks';
import { StyleSection, ThemeSection } from './ThemeControls';
import { LANG_CODES } from './langCodes';


export function Inspector() {
  const t = useT();
  const icon = useIcon();
  const { selection, design, select, isLocked, customBlocks } = useEditor();
  let content: React.ReactNode = <BodyPanel />;
  let title = 'Email settings';
  let style: React.ReactNode = null;
  if (selection.kind === 'group') {
    const g = design.groups?.[selection.id];
    if (g) {
      style = <StyleSection target={{ kind: 'group', node: g }} />;
      content = <GroupPanel group={g} />;
      title = 'Repeating group';
    }
  } else if (selection.kind === 'row') {
    const r = findRow(design, selection.id);
    if (r) {
      if (!r.row.component) style = <StyleSection target={{ kind: 'row', node: r.row }} />;
      content = r.row.component ? <LinkedRowPanel row={r.row} /> : <RowPanel row={r.row} />;
      title = r.row.component ? 'Linked component' : 'Row';
    }
  } else if (selection.kind === 'column') {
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
      title = (b.block.type === 'custom' ? customBlocks[b.block.props.kind]?.label : BLOCK_META[b.block.type]?.label) ?? 'Block';
    }
  }
  if (style) content = (
    <>
      {style}
      {content}
    </>
  );
  const nodeId = selection.kind === 'body' ? null : selection.id;
  if (nodeId && (selection.kind === 'row' || selection.kind === 'block' || selection.kind === 'column') && isLocked(nodeId)) {
    content = (
      <div className="mb-locked-note">
        <span className="mb-lock-icon" aria-hidden>{icon('lock')}</span>
        <p>{t('This part of the email is locked, so it can\'t be changed here.')}</p>
      </div>
    );
  } else if (nodeId && (selection.kind === 'row' || selection.kind === 'block')) {
    content = (
      <>
        <LockSection kind={selection.kind} id={nodeId} />
        {content}
      </>
    );
  }
  const config = useConfig();
  return (
    <aside className="mb-inspector">
      <div className="mb-inspector-head">
        <span>{t(title)}</span>
        {title !== 'Email settings' && (
          <button type="button" className="mb-link-btn" onClick={() => select({ kind: 'body' })}>
            {t('Email settings')}
          </button>
        )}
      </div>
      <div className="mb-inspector-body">
        {config.slots?.inspectorTop}
        {content}
        {config.slots?.inspectorBottom}
      </div>
    </aside>
  );
}

function LockSection({ kind, id }: { kind: 'row' | 'block'; id: string }) {
  const { design, update, canLock } = useEditor();
  if (!canLock) return null;
  const node = kind === 'row' ? findRow(design, id)?.row : findBlock(design, id)?.block;
  if (!node) return null;
  const locked = !!node.locked;
  return (
    <div className={`mb-lock-bar${locked ? ' is-locked' : ''}`}>
      <Toggle
        value={locked}
        onChange={(v) => update((d) => (kind === 'row' ? updateRow(d, id, { locked: v }) : updateBlock(d, id, { locked: v } as Partial<Block>)))}
        label={kind === 'row' ? 'Lock this row' : 'Lock this block'}
      />
      <span className="mb-hint">{locked ? 'Users without lock rights cannot edit, move or delete it.' : 'Lock brand content such as headers and footers.'}</span>
    </div>
  );
}

function WebFontsEditor() {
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
          <button type="button" className="mb-icon-btn" title={t('Remove')} onClick={() => setList(list.filter((_, k) => k !== i))}>✕</button>
        </div>
      ))}
      <Field label="Font name" hint="As written in the font's CSS, e.g. Inter">
        <TextInput value={name} onChange={setName} />
      </Field>
      <Field label="Stylesheet URL" hint="A Google Fonts or self-hosted CSS link">
        <TextInput value={url} onChange={setUrl} placeholder={t('https://fonts.googleapis.com/css2?family=Inter')} />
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
  const { design, update, subject } = useEditor();
  const b = design.body;
  const set = (patch: Partial<BodyProps>, key?: string) => update((d) => updateBody(d, patch), key);
  return (
    <>
      {subject && (
        <Section title={t('Inbox')}>
          <Field label="Subject" hint={subject.onChange ? 'Saved by your app, not in the email design. Merge tags work here.' : 'Set by your app.'}>
            <TagTextInput value={subject.value} onChange={subject.onChange} />
          </Field>
          <Field label="Preheader" hint="Preview text shown after the subject in the inbox">
            <TagTextInput value={b.preheader} onChange={(preheader) => set({ preheader }, 'body-pre')} />
          </Field>
        </Section>
      )}
      <ThemeSection />
      <Section title={t('General')}>
        {!subject && (
          <Field label="Preheader" hint="Preview text shown after the subject in the inbox">
            <TagTextInput value={b.preheader} onChange={(preheader) => set({ preheader }, 'body-pre')} />
          </Field>
        )}
        <Field label="Content width">
          <NumberInput value={b.width} min={320} max={900} step={10} unit="px" onChange={(width) => set({ width }, 'body-w')} />
        </Field>
        <Field label="Language" hint="Language code such as en, de or ar-AE; screen readers use it">
          <input
            className="mb-input"
            list="mb-lang-codes"
            value={b.lang ?? ''}
            placeholder="en"
            onChange={(e) => set({ lang: e.target.value.trim() || undefined }, 'body-lang')}
          />
          <datalist id="mb-lang-codes">
            {LANG_CODES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </datalist>
        </Field>
        <Field label="Text direction">
          <Segmented value={b.direction} onChange={(direction) => set({ direction })} options={[{ value: 'ltr', label: 'Left to right' }, { value: 'rtl', label: 'Right to left' }]} />
        </Field>
      </Section>
      <Section title={t('Colours')}>
        <Field label="Background">
          <ColorInput value={b.backgroundColor} onChange={(backgroundColor) => set({ backgroundColor }, 'body-bg')} />
        </Field>
        <Field label="Content background">
          <ColorInput value={b.contentBackgroundColor} onChange={(contentBackgroundColor) => set({ contentBackgroundColor }, 'body-cbg')} />
        </Field>
        <Field label="Text">
          <ColorInput value={b.textColor} onChange={(textColor) => set({ textColor }, 'body-tc')} allowEmpty={false} />
        </Field>
        <Field label="Links">
          <ColorInput value={b.linkColor} onChange={(linkColor) => set({ linkColor }, 'body-lc')} allowEmpty={false} />
        </Field>
        <Toggle value={b.linkUnderline} onChange={(linkUnderline) => set({ linkUnderline })} label="Underline links" />
      </Section>
      <Section title={t('Typography')}>
        <Field label="Font">
          <FontSelect value={b.fontFamily} onChange={(fontFamily) => set({ fontFamily: fontFamily || defaultFont() })} />
        </Field>
        <Field label="Base size">
          <NumberInput value={b.fontSize} min={10} max={24} unit="px" onChange={(fontSize) => set({ fontSize }, 'body-fs')} />
        </Field>
      </Section>
      <Section title={t('Web fonts')} defaultOpen={false}>
        <WebFontsEditor />
      </Section>
      <Section title={t('Dark mode')} defaultOpen={false}>
        <DarkModeEditor />
      </Section>
      <Section title={t('Custom CSS')} defaultOpen={false}>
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
      <Section title={t('Group')}>
        <p className="mb-hint">A container of {count} row{count === 1 ? '' : 's'}. With repeat on, all of them are drawn once per item, e.g. three rows per product. Drop rows between the group's rows to add them.</p>
        <Field label="Name">
          <TextInput value={group.name ?? ''} onChange={(name) => set({ name }, `g-name-${group.id}`)} />
        </Field>
      </Section>
      <Section title={t('Repeat for each item')}>
        <Toggle value={!!group.repeat} onChange={(on) => set({ repeat: on ? repeat : null })} label="Repeat these rows" />
        {group.repeat && <RepeatEditor value={group.repeat} onChange={(patch) => set({ repeat: { ...repeat, ...patch } })} />}
        {group.repeat && (
          <Field label="Space between items">
            <NumberInput value={group.gap} min={0} max={80} step={4} unit="px" onChange={(gap) => set({ gap }, `g-gap-${group.id}`)} />
          </Field>
        )}
        {group.repeat && <p className="mb-hint">Inside the group, {'{{item.x}}'} reads the current item and {'{{parent.x}}'} the email's own record.</p>}
      </Section>
      <VisibilitySection hideOn={group.hideOn} condition={group.condition} onChange={(p) => set(p as Partial<RowGroup>)} options={itemPathOptions(schema)} />
      <SaveAsComponent rowIds={design.rows.filter((r) => r.group === group.id).map((r) => r.id)} defaultName={group.name ?? 'Group'} />
      <Section title={t('Remove')} defaultOpen={false}>
        <div className="mb-inline">
          <button type="button" className="mb-btn" onClick={() => (update((d) => ungroup(d, group.id)), select({ kind: 'body' }))}>{t('Ungroup (keep rows)')}</button>
          <button type="button" className="mb-btn" onClick={() => (update((d) => removeGroup(d, group.id)), select({ kind: 'body' }))}>{t('Delete group and rows')}</button>
        </div>
      </Section>
    </>
  );
}

function GroupActions({ row }: { row: Row }) {
  const t = useT();
  const { design, update, select } = useEditor();
  const i = design.rows.findIndex((r) => r.id === row.id);
  const prev = design.rows[i - 1];
  const next = design.rows[i + 1];
  const members = row.group ? design.rows.filter((r) => r.group === row.group) : [];
  const isEdge = row.group && (prev?.group !== row.group || next?.group !== row.group);
  return (
    <Section title={t('Repeating group')} defaultOpen={!!row.group}>
      {row.group ? (
        <>
          <p className="mb-hint">This row is in “{design.groups?.[row.group]?.name || 'Repeating group'}”.</p>
          <div className="mb-inline">
            <button type="button" className="mb-btn" onClick={() => select({ kind: 'group', id: row.group! })}>{t('Group settings')}</button>
            {isEdge && members.length > 1 && (
              <button type="button" className="mb-btn" onClick={() => update((d) => setRowGroup(d, row.id, null))}>{t('Leave group')}</button>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="mb-hint">{t('Wrap rows in a container that repeats per item, e.g. a title row, a details row and a price row for every product.')}</p>
          <button
            type="button"
            className="mb-btn"
            onClick={() =>
              update((d) => {
                const r = groupRows(d, [row.id]);
                if (r.groupId) setTimeout(() => select({ kind: 'group', id: r.groupId! }));
                return r.design;
              })
            }
          >
            {t('Make a repeating group')}
          </button>
          {prev?.group && (
            <button type="button" className="mb-btn" onClick={() => update((d) => setRowGroup(d, row.id, prev.group!))}>{t('Join the group above')}</button>
          )}
          {next?.group && next.group !== prev?.group && (
            <button type="button" className="mb-btn" onClick={() => update((d) => setRowGroup(d, row.id, next.group!))}>{t('Join the group below')}</button>
          )}
        </>
      )}
    </Section>
  );
}

function VisibilitySection({ hideOn, condition, onChange, options }: { hideOn?: Device | null; condition?: Row['condition']; onChange: (p: { hideOn?: Device | null; condition?: Row['condition'] }) => void; options: PathOption[] }) {
  const t = useT();
  return (
    <Section title={t('Visibility')} defaultOpen={!!(hideOn || condition?.rules?.length)}>
      <Field label="Show on">
        <Segmented
          value={(hideOn === 'mobile' ? 'desktop' : hideOn === 'desktop' ? 'mobile' : 'all') as 'all' | 'desktop' | 'mobile'}
          onChange={(v) => onChange({ hideOn: v === 'all' ? null : v === 'desktop' ? 'mobile' : 'desktop' })}
          options={[
            { value: 'all', label: 'All' },
            { value: 'desktop', label: 'Desktop only' },
            { value: 'mobile', label: 'Mobile only' },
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
  const repeat: RepeatSpec = row.repeat ?? { source: { kind: 'children' }, filter: null, sort: null, limit: 0, moreText: '' };
  return (
    <>
      <Section title={t('Layout')}>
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
      <Section title={t('Style')}>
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
      <Section title={t('Repeat row for each item')} defaultOpen={!!row.repeat}>
        <Toggle value={!!row.repeat} onChange={(on) => patchRow({ repeat: on ? repeat : null })} label="Repeat this row (cards layout)" />
        {row.repeat && <RepeatEditor value={row.repeat} onChange={(patch) => patchRow({ repeat: { ...repeat, ...patch } })} />}
        {row.repeat && <p className="mb-hint">{t('Blocks inside this row read fields from each item. Use parent.<field> for the email\'s own item.')}</p>}
      </Section>
      <GroupActions row={row} />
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
    <Section title={t('Column')}>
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
        <Segmented value={p.verticalAlign} onChange={(verticalAlign) => set({ verticalAlign })} options={[{ value: 'top', label: 'Top' }, { value: 'middle', label: 'Middle' }, { value: 'bottom', label: 'Bottom' }]} />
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
      <Section title={t('Spacing')} defaultOpen={false}>
        {block.type !== 'spacer' && (
          <Field label="Padding">
            <PaddingInput value={p.padding} onChange={(padding) => set({ padding }, 'pad')} />
          </Field>
        )}
        <Field label="Background">
          <ColorInput value={p.backgroundColor} onChange={(backgroundColor) => set({ backgroundColor }, 'bg')} />
        </Field>
      </Section>
      <VisibilitySection hideOn={block.hideOn} condition={block.condition} onChange={(patch) => update((d) => updateBlock(d, block.id, patch as Partial<Block>))} options={options} />
      <Section title={t('Reset')} defaultOpen={false}>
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

const NETWORKS: SocialNetwork[] = ['facebook', 'x', 'instagram', 'linkedin', 'youtube', 'tiktok', 'pinterest', 'github', 'whatsapp', 'web', 'email'];

function BlockFields({ block, set, options }: { block: Block; set: (patch: Record<string, unknown>, key?: string) => void; options: PathOption[] }) {
  const t = useT();
  const { schema } = useEditor();
  switch (block.type) {
    case 'text':
      return (
        <Section title={t('Text')}>
          <p className="mb-hint">{t('Click the text on the canvas to edit it. Use the merge tag button to insert fields.')}</p>
          <TypographyFields p={block.props} set={set} />
          <Field label="Letter spacing">
            <NumberInput value={block.props.letterSpacing} min={-2} max={10} step={0.5} unit="px" onChange={(letterSpacing) => set({ letterSpacing }, 'ls')} />
          </Field>
        </Section>
      );
    case 'heading':
      return (
        <Section title={t('Heading')}>
          <Field label="Level">
            <Segmented value={String(block.props.level) as any} onChange={(v) => set({ level: Number(v) })} options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: `H${n}` }))} />
          </Field>
          <Field label="Weight">
            <Select value={block.props.fontWeight} onChange={(fontWeight) => set({ fontWeight })} options={[400, 500, 600, 700, 800].map((n) => ({ value: n, label: String(n) }))} />
          </Field>
          <TypographyFields p={block.props} set={set} />
        </Section>
      );
    case 'image':
      return (
        <Section title={t('Image')}>
          <Field label="Image URL">
            <ImageInput value={block.props.src} onChange={(src) => set({ src }, 'src')} />
          </Field>
          {!block.props.decorative && (
            <Field label="Alt text" hint="Shown when images are blocked, read by screen readers">
              <TextInput value={block.props.alt} onChange={(alt) => set({ alt }, 'alt')} />
            </Field>
          )}
          <Toggle value={!!block.props.decorative} onChange={(decorative) => set({ decorative })} label="Decorative image (screen readers skip it)" />
          <Field label="Link">
            <TextInput value={block.props.href} onChange={(href) => set({ href }, 'href')} placeholder={t('https://')} />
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
    case 'button':
      return (
        <>
          <Section title={t('Button')}>
            <Field label="Label">
              <TextInput value={block.props.text} onChange={(text) => set({ text }, 'text')} />
            </Field>
            <Field label="Link" hint="https://, mailto:, tel: or a merge tag">
              <TextInput value={block.props.href} onChange={(href) => set({ href }, 'href')} placeholder={t('https://')} />
            </Field>
            <Field label="Align">
              <AlignInput value={block.props.align} onChange={(align) => set({ align })} />
            </Field>
            <Toggle value={block.props.fullWidth} onChange={(fullWidth) => set({ fullWidth })} label="Full width" />
          </Section>
          <Section title={t('Button style')}>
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
    case 'divider':
      return (
        <Section title={t('Divider')}>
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
            <Segmented value={block.props.style} onChange={(style) => set({ style })} options={[{ value: 'solid', label: 'Solid' }, { value: 'dashed', label: 'Dashed' }, { value: 'dotted', label: 'Dotted' }]} />
          </Field>
          <Field label="Align">
            <AlignInput value={block.props.align} onChange={(align) => set({ align })} />
          </Field>
        </Section>
      );
    case 'spacer':
      return (
        <Section title={t('Spacer')}>
          <Field label="Height">
            <NumberInput value={block.props.height} min={1} max={300} step={4} unit="px" onChange={(height) => set({ height }, 'h')} />
          </Field>
        </Section>
      );
    case 'html':
      return (
        <Section title={t('HTML')}>
          <Field label="Code" hint="Scripts, forms and event handlers are removed. Merge tags work here too.">
            <TextInput multiline value={block.props.html} onChange={(html) => set({ html }, 'html')} />
          </Field>
        </Section>
      );
    case 'social': {
      const icons = block.props.icons;
      return (
        <Section title={t('Social links')}>
          {icons.map((ic, i) => (
            <div className="mb-rule" key={i}>
              <Select value={ic.network} onChange={(network) => set({ icons: icons.map((x, j) => (j === i ? { ...x, network } : x)) })} options={NETWORKS.map((n) => ({ value: n, label: n }))} />
              <TextInput value={ic.href} onChange={(href) => set({ icons: icons.map((x, j) => (j === i ? { ...x, href } : x)) }, `icon-${i}`)} placeholder={t('https://')} />
              <button type="button" className="mb-icon-btn" title={t('Remove')} onClick={() => set({ icons: icons.filter((_, j) => j !== i) })}>
                ×
              </button>
            </div>
          ))}
          <button type="button" className="mb-btn" onClick={() => set({ icons: [...icons, { network: 'web', href: 'https://' }] })}>
            + Add link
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
            <Segmented value={block.props.shape} onChange={(shape) => set({ shape })} options={[{ value: 'circle', label: 'Circle' }, { value: 'rounded', label: 'Rounded' }, { value: 'square', label: 'Square' }]} />
          </Field>
          <Field label="Align">
            <AlignInput value={block.props.align} onChange={(align) => set({ align })} />
          </Field>
        </Section>
      );
    }
    case 'menu': {
      const items = block.props.items;
      return (
        <Section title={t('Menu')}>
          {items.map((it, i) => (
            <div className="mb-rule" key={i}>
              <TextInput value={it.text} onChange={(text) => set({ items: items.map((x, j) => (j === i ? { ...x, text } : x)) }, `mt-${i}`)} placeholder={t('Label')} />
              <TextInput value={it.href} onChange={(href) => set({ items: items.map((x, j) => (j === i ? { ...x, href } : x)) }, `mh-${i}`)} placeholder={t('https://')} />
              <button type="button" className="mb-icon-btn" title={t('Remove')} onClick={() => set({ items: items.filter((_, j) => j !== i) })}>
                ×
              </button>
            </div>
          ))}
          <button type="button" className="mb-btn" onClick={() => set({ items: [...items, { text: 'Link', href: 'https://' }] })}>
            + Add item
          </button>
          <Field label="Layout">
            <Segmented value={block.props.layout} onChange={(layout) => set({ layout })} options={[{ value: 'horizontal', label: 'Horizontal' }, { value: 'vertical', label: 'Vertical' }]} />
          </Field>
          <Field label="Separator">
            <TextInput value={block.props.separator} onChange={(separator) => set({ separator }, 'sep')} />
          </Field>
          <Field label="Colour">
            <ColorInput value={block.props.color} onChange={(color) => set({ color }, 'c')} />
          </Field>
          <Field label="Size">
            <NumberInput value={block.props.fontSize} min={8} max={32} unit="px" onChange={(fontSize) => set({ fontSize }, 'fs')} />
          </Field>
          <Field label="Align">
            <AlignInput value={block.props.align} onChange={(align) => set({ align })} />
          </Field>
        </Section>
      );
    }
    case 'video':
      return (
        <Section title={t('Video')}>
          <Field label="Video URL" hint="YouTube links get a thumbnail automatically. Email clients can't play video, so it links out.">
            <TextInput value={block.props.url} onChange={(url) => set({ url }, 'url')} placeholder={t('https://youtube.com/watch?v=…')} />
          </Field>
          <Field label="Custom thumbnail">
            <ImageInput value={block.props.thumbnail} onChange={(thumbnail) => set({ thumbnail }, 'th')} />
          </Field>
          <Field label="Alt text">
            <TextInput value={block.props.alt} onChange={(alt) => set({ alt }, 'alt')} />
          </Field>
          <Field label="Align">
            <AlignInput value={block.props.align} onChange={(align) => set({ align })} />
          </Field>
        </Section>
      );
    case 'table':
      return <TableFields block={block} set={set} />;
    case 'timer': {
      const p = block.props;
      return (
        <>
          <Section title={t('Countdown')}>
            <Field label="Ends at" hint="Date and time, e.g. 2026-12-31T18:00, or a date field such as {{item.due_date}}">
              <TextInput value={p.endAt} onChange={(endAt) => set({ endAt }, 'end')} placeholder={t('2026-12-31T18:00')} />
            </Field>
            <Field label="Or use a date field">
              <Select
                value={(/^\{\{\s*([^}]+?)\s*\}\}$/.exec(p.endAt)?.[1] ?? '').replace(/^item\./, '')}
                onChange={(v) => v && set({ endAt: `{{${v.includes('.') ? v : `item.${v}`}}}` })}
                options={[{ value: '', label: 'Choose a field…' }, ...options.filter((o) => !o.type || /date|time/.test(o.type)).map((o) => ({ value: o.value, label: o.label }))]}
              />
            </Field>
            <Field label="Time zone" hint="IANA name such as Asia/Dubai. Empty means UTC.">
              <TextInput value={p.timezone} onChange={(timezone) => set({ timezone }, 'tz')} placeholder={t('UTC')} />
            </Field>
            <Toggle value={p.showDays} onChange={(showDays) => set({ showDays })} label="Show days" />
            <Toggle value={p.showSeconds} onChange={(showSeconds) => set({ showSeconds })} label="Show seconds" />
            <Field label="After it ends">
              <TextInput value={p.expiredText} onChange={(expiredText) => set({ expiredText }, 'exp')} />
            </Field>
          </Section>
          <Section title={t('Live timer image')} defaultOpen={!!p.imageUrl}>
            <Field label="Timer image URL" hint="Your endpoint returns an animated GIF. Placeholders: {end} {bg} {color} {labelColor} {fontSize} {labels}. Empty shows a static countdown worked out when the email is sent.">
              <TextInput value={p.imageUrl} onChange={(imageUrl) => set({ imageUrl }, 'img')} placeholder="https://timer.example.com/t.gif?end={end}" />
            </Field>
            <Field label="Width">
              <NumberInput value={p.width} min={0} max={800} unit="px" onChange={(width) => set({ width }, 'w')} />
            </Field>
          </Section>
          <Section title={t('Style')}>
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
          <Section title={t('Labels')} defaultOpen={false}>
            {(['days', 'hours', 'minutes', 'seconds'] as const).map((k) => (
              <Field key={k} label={k[0].toUpperCase() + k.slice(1)}>
                <TextInput value={p.labels[k]} onChange={(v) => set({ labels: { ...p.labels, [k]: v } }, `lb-${k}`)} />
              </Field>
            ))}
          </Section>
        </>
      );
    }
    case 'custom':
      return <CustomFields block={block} set={set} />;
    case 'field':
      return (
        <>
          <Section title={t('Data field')}>
            <Field label="Field">
              <PathPicker value={block.props.path} onChange={(path) => set({ path })} options={options} />
            </Field>
            <Field label="Show as">
              <Select value={block.props.renderer} onChange={(renderer) => set({ renderer })} options={RENDERERS} />
            </Field>
            <FormatFields renderer={block.props.renderer} format={block.props.format} onChange={(format) => set({ format })} />
            <Field label="If empty, show">
              <TextInput value={block.props.fallback} onChange={(fallback) => set({ fallback }, 'fb')} placeholder={t('Nothing (hide)')} />
            </Field>
            <div className="mb-inline">
              <Field label="Before">
                <TextInput value={block.props.prefix} onChange={(prefix) => set({ prefix }, 'pre')} />
              </Field>
              <Field label="After">
                <TextInput value={block.props.suffix} onChange={(suffix) => set({ suffix }, 'suf')} />
              </Field>
            </div>
          </Section>
          <Section title={t('Label')}>
            <Field label="Label text">
              <TextInput value={block.props.label} onChange={(label) => set({ label, labelPosition: label && block.props.labelPosition === 'none' ? 'left' : block.props.labelPosition }, 'lbl')} />
            </Field>
            <Field label="Position">
              <Segmented value={block.props.labelPosition} onChange={(labelPosition) => set({ labelPosition })} options={[{ value: 'none', label: 'Hidden' }, { value: 'left', label: 'Inline' }, { value: 'top', label: 'Above' }]} />
            </Field>
            <Field label="Label colour">
              <ColorInput value={block.props.labelColor} onChange={(labelColor) => set({ labelColor }, 'lc')} />
            </Field>
          </Section>
          <Section title={t('Text style')} defaultOpen={false}>
            <Field label="Weight">
              <Select value={block.props.fontWeight} onChange={(fontWeight) => set({ fontWeight })} options={[400, 500, 600, 700].map((n) => ({ value: n, label: String(n) }))} />
            </Field>
            <TypographyFields p={block.props} set={set} />
          </Section>
        </>
      );
    case 'repeater': {
      const p = block.props;
      const itemOptions = sourcePathOptions(schema, p.source);
      return (
        <>
          <Section title={t('Data')}>
            <RepeatEditor value={p} onChange={(patch) => set(patch as Record<string, unknown>)} />
          </Section>
          <Section title={t('Layout')}>
            <Field label="Show as">
              <Segmented value={p.layout} onChange={(layout) => set({ layout })} options={[{ value: 'table', label: 'Table' }, { value: 'list', label: 'List' }]} />
            </Field>
            {p.layout === 'table' ? (
              <>
                <RepeaterColumnsEditor columns={p.columns} options={itemOptions} onChange={(columns) => set({ columns })} />
                <Toggle value={p.showHeader} onChange={(showHeader) => set({ showHeader })} label="Header row" />
                <Toggle value={p.showTotals} onChange={(showTotals) => set({ showTotals })} label="Totals row" />
                {p.showTotals && (
                  <Field label="Totals label">
                    <TextInput value={p.totalsLabel} onChange={(totalsLabel) => set({ totalsLabel }, 'tl')} />
                  </Field>
                )}
              </>
            ) : (
              <>
                <Field label="Line template" hint="Merge tags read from each item, e.g. {{item.name}}">
                  <TextInput value={p.listTemplate} onChange={(listTemplate) => set({ listTemplate }, 'lt')} />
                </Field>
                <Field label="List style">
                  <Segmented value={p.listStyle} onChange={(listStyle) => set({ listStyle })} options={[{ value: 'bullets', label: 'Bullets' }, { value: 'numbers', label: 'Numbers' }, { value: 'plain', label: 'Plain' }]} />
                </Field>
              </>
            )}
            <Field label="When there are no items">
              <TextInput value={p.emptyText} onChange={(emptyText) => set({ emptyText }, 'et')} placeholder={t('Hide the block')} />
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
    <Section title={t('Table style')} defaultOpen={false}>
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

function TableFields({ block, set }: { block: Extract<Block, { type: 'table' }>; set: (patch: Record<string, unknown>, key?: string) => void }) {
  const t = useT();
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
      <Section title={t('Table')}>
        <div className="mb-inline">
          <Field label="Columns">
            <NumberInput value={cols} min={1} max={8} onChange={setCols} />
          </Field>
          <Field label="Rows">
            <NumberInput value={p.rows.length} min={1} max={50} onChange={setRows} />
          </Field>
        </div>
        <Toggle value={p.showHeader} onChange={(showHeader) => set({ showHeader })} label="Header row" />
        <div className="mb-table-grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
          {p.showHeader &&
            p.headers.map((h, i) => (
              <input key={`h${i}`} className="mb-input mb-th" value={h} onChange={(e) => set({ headers: p.headers.map((x, j) => (j === i ? e.target.value : x)) }, `h${i}`)} />
            ))}
          {p.rows.map((r, ri) =>
            r.map((cell, ci) => (
              <input
                key={`${ri}-${ci}`}
                className="mb-input"
                value={cell}
                onChange={(e) => set({ rows: p.rows.map((row, a) => (a === ri ? row.map((x, b) => (b === ci ? e.target.value : x)) : row)) }, `c${ri}-${ci}`)}
              />
            ))
          )}
        </div>
        <p className="mb-hint">{t('Cells accept merge tags. For rows that come from data, use the Repeating table block.')}</p>
      </Section>
      <TableStyleSection p={p} set={set} />
    </>
  );
}

function CustomFields({ block, set }: { block: Extract<Block, { type: 'custom' }>; set: (patch: Record<string, unknown>, key?: string) => void }) {
  const { customBlocks } = useEditor();
  const def = customBlocks[block.props.kind];
  if (!def) return <p className="mb-hint">No definition for “{block.props.kind}”. Pass it in the customBlocks prop.</p>;
  const v = block.props.values;
  const put = (key: string, value: unknown) => set({ values: { ...v, [key]: value } }, `cv-${key}`);
  return (
    <Section title={def.label}>
      {def.fields.map((f) => {
        const cur = v[f.key];
        let input: React.ReactNode;
        switch (f.kind) {
          case 'textarea':
            input = <TextInput multiline value={String(cur ?? '')} onChange={(x) => put(f.key, x)} />;
            break;
          case 'number':
            input = <NumberInput value={Number(cur ?? 0)} onChange={(x) => put(f.key, x)} />;
            break;
          case 'color':
            input = <ColorInput value={String(cur ?? '')} onChange={(x) => put(f.key, x)} />;
            break;
          case 'image':
            input = <ImageInput value={String(cur ?? '')} onChange={(x) => put(f.key, x)} />;
            break;
          case 'select':
            input = <Select value={String(cur ?? '')} onChange={(x) => put(f.key, x)} options={f.options ?? []} />;
            break;
          case 'toggle':
            return <Toggle key={f.key} value={!!cur} onChange={(x) => put(f.key, x)} label={f.label} />;
          default:
            input = <TextInput value={String(cur ?? '')} onChange={(x) => put(f.key, x)} placeholder={f.kind === 'url' ? 'https://…' : undefined} />;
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
  const { components, update, select, onEditComponent, design, schema } = useEditor();
  const ref = row.component!;
  const info = useComponent(components, ref.componentId);
  const versions = useComponentVersions(components, ref.componentId);
  const current = useComponentVersion(components, ref.componentId, ref.version);
  const [error, setError] = React.useState('');
  const uses = design.rows.filter((r) => r.component?.componentId === ref.componentId).length;
  if (!components) return <p className="mb-hint">{t('Pass the components prop to manage linked components.')}</p>;
  const c = info.data;
  const options = [
    { value: 'latest', label: `Latest${c ? ` (v${c.latestVersion})` : ''}` },
    ...Object.entries(c?.tags ?? {}).map(([t, n]) => ({ value: t, label: `${t} (v${n})` })),
    ...(versions.data ?? []).map((v) => ({ value: `v${v.version}`, label: `v${v.version}${v.note ? ` · ${v.note}` : ''}` })),
  ];
  const value = typeof ref.version === 'number' ? `v${ref.version}` : /^\d+$/.test(ref.version) ? `v${ref.version}` : ref.version;
  if (!options.some((o) => o.value === value)) options.push({ value, label: `${value} (missing)` });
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
        {current.data && <p className="mb-hint">Showing v{current.data.version}{current.data.note ? `: ${current.data.note}` : ''}.</p>}
        {uses > 1 && (
          <button type="button" className="mb-btn" onClick={() => update((d) => setComponentVersionEverywhere(d, { componentId: ref.componentId, version: ref.version }).design)}>
            Use this version for all {uses} uses here
          </button>
        )}
        {current.error && <p className="mb-error">{current.error.message}</p>}
      </Section>
      {slots.length > 0 && (
        <Section title={t('Content for this template')}>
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
      <Section title={t('Actions')}>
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

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'component';

/** Save rows to the central library as a new component, or as a new version of one, and link them. */
function SaveAsComponent({ rowIds, defaultName }: { rowIds: string[]; defaultName: string }) {
  const t = useT();
  const { components, design, update, select } = useEditor();
  const list = useComponents(components);
  const [target, setTarget] = React.useState('__new');
  const [name, setName] = React.useState(defaultName);
  const [note, setNote] = React.useState('');
  const [link, setLink] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState('');
  if (!components) return null;
  const isNew = target === '__new';
  return (
    <Section title={t('Save as central component')} defaultOpen={false}>
      <Field label="Save to">
        <Select value={target} onChange={setTarget} options={[{ value: '__new', label: 'A new component' }, ...(list.data ?? []).map((c) => ({ value: c.id, label: `New version of ${c.name} (now v${c.latestVersion})` }))]} />
      </Field>
      {isNew && (
        <Field label="Name">
          <TextInput value={name} onChange={setName} />
        </Field>
      )}
      <Field label="Version note">
        <TextInput value={note} onChange={setNote} placeholder={t('What changed')} />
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
            let id = isNew ? slug(name) : target;
            if (isNew && (list.data ?? []).some((c) => c.id === id)) id = `${id}-${Date.now().toString(36)}`;
            const r = await saveRowsAsComponent(components, design, { rowIds, componentId: id, name: isNew ? name.trim() : undefined, note: note || undefined, link });
            setMsg(`Saved ${r.version.componentId} v${r.version.version}.`);
            list.reload();
            if (link) {
              update(() => r.design);
              if (r.rowId) select({ kind: 'row', id: r.rowId });
            }
          } catch (e) {
            setMsg(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Saving…' : isNew ? 'Save component' : 'Save new version'}
      </button>
      {msg && <p className="mb-hint">{msg}</p>}
    </Section>
  );
}

/** A one-line text field with an "insert merge tag" menu that inserts at the cursor. */
function TagTextInput({ value, onChange }: { value: string; onChange?: (v: string) => void }) {
  const t = useT();
  const { mergeTags } = useEditor();
  const ref = React.useRef<HTMLInputElement>(null);
  const insert = (tag: string) => {
    if (!tag || !onChange) return;
    const el = ref.current;
    const at = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? at;
    const token = `{{${tag}}}`;
    onChange(value.slice(0, at) + token + value.slice(end));
    setTimeout(() => {
      el?.focus();
      el?.setSelectionRange(at + token.length, at + token.length);
    });
  };
  return (
    <div className="mb-tag-input">
      <input ref={ref} className="mb-input" value={value} readOnly={!onChange} onChange={(e) => onChange?.(e.target.value)} />
      {onChange && mergeTags.length > 0 && (
        <select className="mb-input mb-tag-insert" value="" onChange={(e) => insert(e.target.value)} aria-label={t('Insert merge tag')} title={t('Insert merge tag')}>
          <option value="">{'{ }'}</option>
          {mergeTags.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      )}
    </div>
  );
}
