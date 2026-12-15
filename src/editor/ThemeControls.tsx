import React from 'react';
import { setSurface, setTheme, setThemeOverrides, setVariant, resetStyle } from '../api/theme';
import { tokenizeDesign } from '../theme/tokenize';
import type { Block, Column, EmailDesign, Row, RowGroup } from '../schema/types';
import { useEditor } from './context';
import { useIcon, useT } from './config';
import { ColorInput, Field, Section, Select } from './controls';
import { useThemes, useThemeVersions } from './hooks';

const label = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();

/** Theme picker, version, and this template's own token changes. Shown in Email settings. */
export function ThemeSection() {
  const t = useT();
  const { design, update, themes, theme } = useEditor();
  const list = useThemes(themes);
  const ref = design.theme ?? null;
  const versions = useThemeVersions(themes, ref?.themeId);
  const info = list.data?.find((t) => t.id === ref?.themeId);
  const [note, setNote] = React.useState('');
  if (!themes && !theme) return null;
  const versionOptions = [
    { value: 'latest', label: info ? t('Latest (v{v})', { v: info.latestVersion }) : t('Latest'), raw: true },
    ...Object.entries(info?.tags ?? {}).map(([t, n]) => ({ value: t, label: `${t} (v${n})`, raw: true })),
    ...(versions.data ?? []).map((v) => ({ value: `v${v.version}`, label: `v${v.version}${v.note ? ` · ${v.note}` : ''}`, raw: true })),
  ];
  const overrides = ref?.overrides?.color ?? {};
  const tokenColor = (name: string) => (theme ? String(theme.tokens.color[name] ?? '') : '');
  const setColor = (name: string, value: string) => update((d) => setThemeOverrides(d, { overrides: { color: { [name]: value || null } } }).design, `theme-${name}`);
  return (
    <Section title="Theme">
      {themes && (
        <Field label="Theme" hint="Colours, fonts and spacing come from the theme unless a part sets its own.">
          <Select
            value={ref?.themeId ?? ''}
            onChange={(id) => update((d) => setTheme(d, id ? { themeId: id, version: 'latest' } : null).design)}
            options={[{ value: '', label: 'No theme' }, ...(list.data ?? []).map((t) => ({ value: t.id, label: t.name, raw: true }))]}
          />
        </Field>
      )}
      {ref && themes && (
        <Field label="Version" hint="A tag such as stable moves with the theme owner; a number stays fixed.">
          <Select value={String(ref.version)} onChange={(v) => update((d) => setTheme(d, { themeId: ref.themeId, version: v }).design)} options={versionOptions} />
        </Field>
      )}
      {ref && theme && (
        <>
          <p className="mb-hint">{t('Change brand colours for this email only:')}</p>
          {['primary', 'accent', 'text', 'link', 'background'].map((name) => (
            <Field key={name} label={`${label(name)}${overrides[name] ? ' (changed here)' : ''}`}>
              <ColorInput value={String(overrides[name] ?? tokenColor(name))} onChange={(v) => setColor(name, v)} allowEmpty={!!overrides[name]} noTokens />
            </Field>
          ))}
        </>
      )}
      {theme && (
        <>
          <button
            type="button"
            className="mb-btn"
            onClick={() => {
              const r = tokenizeDesign(design, theme);
              update(() => r.design);
              setNote(r.replaced ? `${r.replaced} fixed values now follow the theme.` : 'No fixed values match the theme.');
            }}
          >
            {t('Convert colours and fonts to theme tokens')}
          </button>
          {note && <p className="mb-hint">{note}</p>}
        </>
      )}
    </Section>
  );
}

type Node = { kind: 'row'; node: Row } | { kind: 'column'; node: Column } | { kind: 'group'; node: RowGroup } | { kind: 'block'; node: Block };

/** Variant and surface pickers for the selected row, column, group or block. */
export function StyleSection({ target }: { target: Node }) {
  const t = useT();
  const { update, theme } = useEditor();
  if (!theme) return null;
  const el = target.kind === 'block' ? target.node.type : target.kind;
  const variants = Object.keys(theme.elements[el] ?? {}).filter((v) => v !== 'default');
  const surfaces = Object.keys(theme.surfaces);
  const id = target.node.id;
  const variant = target.node.variant ?? '';
  const surface = target.kind === 'block' ? null : ((target.node as Row).surface ?? '');
  const implicit = target.kind === 'block' && target.node.type === 'heading' ? `h${target.node.props.level}` : t('theme default');
  if (!variants.length && target.kind === 'block' && target.node.type !== 'heading') {
    return (
      <Section title="Theme style">
        <ResetButton id={id} />
      </Section>
    );
  }
  return (
    <Section title="Theme style">
      {variants.length > 0 && (
        <Field label="Variant" hint="A style preset from the theme. Changing the theme restyles every part that uses it.">
          <Select
            value={variant}
            onChange={(v) =>
              update((d: EmailDesign) => {
                const next = setVariant(d, { id, variant: v || null }).design;
                // The variant's own keys go back to the theme, so picking "outline" really shows an outline button.
                const keys = Object.keys((v && theme.elements[el]?.[v]) || {}).filter((k) => k !== 'surface');
                return keys.length ? resetStyle(next, { id, keys }).design : next;
              })
            }
            options={[{ value: '', label: t('None ({value})', { value: implicit }), raw: true }, ...variants.map((v) => ({ value: v, label: label(v), raw: true }))]}
          />
        </Field>
      )}
      {surface !== null && (
        <Field label="Surface" hint="Background and the text, heading and link colours that read well on it.">
          <div className="mb-surfaces">
            <button type="button" className={`mb-surface${!surface ? ' is-active' : ''}`} onClick={() => update((d) => setSurface(d, { id, surface: null }).design)} title={t('From the theme or the row around it')}>
              <span className="mb-surface-chip mb-surface-chip-none" />
              {t('Auto')}
            </button>
            {surfaces.map((s) => (
              <button key={s} type="button" className={`mb-surface${surface === s ? ' is-active' : ''}`} onClick={() => update((d) => setSurface(d, { id, surface: s }).design)}>
                <span className="mb-surface-chip" style={{ background: theme.surfaces[s].background, color: theme.surfaces[s].text, borderColor: theme.surfaces[s].border }}>
                  {t('Aa')}
                </span>
                {label(s)}
              </button>
            ))}
          </div>
        </Field>
      )}
      <ResetButton id={id} />
    </Section>
  );
}

function ResetButton({ id }: { id: string }) {
  const t = useT();
  const { update } = useEditor();
  return (
    <button type="button" className="mb-btn" title={t('Clear this part\'s own colours, fonts and sizes so the theme decides')} onClick={() => update((d) => resetStyle(d, { id }).design)}>
      {t('Use theme style')}
    </button>
  );
}
