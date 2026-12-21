import type { BodyColourKey, ThemeTargetNode } from '../types/internal';
import type { Block, Column, EmailDesign, Row, RowGroup } from "../types/design";
import React from 'react';
import { setSurface, setTheme, setThemeOverrides, setVariant, resetStyle } from '../api/theme';
import { tokenizeDesign } from '../theme/tokenize';
import { defaultBody } from '../schema/defaults';
import { updateBody } from '../schema/ops';
import { useEditor } from './context';
import { useConfig, useIcon, useT } from './config';
import { ColorInput, Field, Section, Select, Toggle } from './controls';
import { useThemes, useThemeVersions } from './hooks';
import { linkVersion } from '../library/versions';
import { BlockType, NodeKind } from '../types/enums';

const label = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
/** The email's colours and the theme token each one follows. */
const BODY_COLOURS: { key: BodyColourKey; token: string; label: string }[] = [
  { key: 'backgroundColor', token: 'background', label: 'Background' },
  { key: 'contentBackgroundColor', token: 'surface', label: 'Content background' },
  { key: 'textColor', token: 'text', label: 'Text' },
  { key: 'linkColor', token: 'link', label: 'Links' },
];
/** Brand colours that only a theme has. */
const BRAND_COLOURS: { token: string; label: string }[] = [
  { token: 'primary', label: 'Primary' },
  { token: 'accent', label: 'Accent' },
];

/**
 * One place for the email's colours. Without a theme, they are the email's own
 * values. With one, each colour shows the theme's value until it is changed for
 * this email; a change is stored as a theme override, so it also reaches the
 * blocks that use that colour, and "Use theme colour" takes it back.
 */
export function ColoursSection() {
  const t = useT();
  const config = useConfig();
  const { design, update, themes, theme, defaultThemeVersion } = useEditor();
  const list = useThemes(themes);
  const ref = design.theme ?? null;
  const versions = useThemeVersions(themes, ref?.themeId);
  const info = list.data?.find((x) => x.id === ref?.themeId);
  const [note, setNote] = React.useState('');
  const b = design.body;
  const defaults = defaultBody();
  const themed = !!(ref && theme);
  const overrides = (ref?.overrides?.color ?? {}) as Record<string, string | number>;
  const showPicker = !!themes && !(config.inspector && config.inspector.hiddenSections?.includes('Theme'));
  const versionOptions = [
    { value: 'latest', label: info ? t('Latest (v{v})', { v: info.latestVersion }) : t('Latest'), raw: true },
    ...Object.entries(info?.tags ?? {}).map(([tag, n]) => ({ value: tag, label: `${tag} (v${n})`, raw: true })),
    ...(versions.data ?? []).map((v) => ({ value: `v${v.version}`, label: `v${v.version}${v.note ? ` · ${v.note}` : ''}`, raw: true })),
  ];
  const tokenColor = (name: string) => {
    const v = theme ? String(theme.tokens.color[name] ?? '') : '';
    const m = /^\{color\.([\w-]+)\}$/.exec(v);
    return m && theme ? String(theme.tokens.color[m[1]] ?? '') : v;
  };
  const ownBody = (key: BodyColourKey) => !!b[key] && b[key] !== defaults[key];
  const setToken = (d: EmailDesign, token: string, value: string | null) => setThemeOverrides(d, { overrides: { color: { [token]: value } } }).design;

  const rows = [
    ...BODY_COLOURS.map(({ key, token, label: name }) => {
      const own = ownBody(key);
      const changed = themed ? own || token in overrides : theme ? own : false;
      const value = own ? b[key] : themed && token in overrides ? String(overrides[token]) : theme ? tokenColor(token) : b[key];
      const set = (v: string) =>
        update((d) => {
          if (!themed) return updateBody(d, { [key]: v || defaults[key] });
          // The theme override carries the colour; the email's own value steps aside so it does not shadow it.
          const next = setToken(d, token, v || null);
          return own ? updateBody(next, { [key]: defaults[key] }) : next;
        }, `colour-${key}`);
      const reset = () => update((d) => updateBody(themed ? setToken(d, token, null) : d, { [key]: defaults[key] }));
      return { id: key, name, value, changed, set, reset, tokens: !themed };
    }),
    ...(themed
      ? BRAND_COLOURS.map(({ token, label: name }) => ({
          id: token,
          name,
          value: token in overrides ? String(overrides[token]) : tokenColor(token),
          changed: token in overrides,
          set: (v: string) => update((d) => setToken(d, token, v || null), `colour-${token}`),
          reset: () => update((d) => setToken(d, token, null)),
          tokens: false,
        }))
      : []),
  ];

  return (
    <Section title="Colours" aliases={['Theme']}>
      {showPicker && (
        <Field label="Theme" hint="Colours, fonts and spacing come from the theme unless a part sets its own.">
          <Select
            value={ref?.themeId ?? ''}
            onChange={(id) => update((d) => setTheme(d, id ? { themeId: id, version: linkVersion(list.data?.find((x) => x.id === id), defaultThemeVersion) } : null).design)}
            options={[{ value: '', label: 'No theme' }, ...(list.data ?? []).map((x) => ({ value: x.id, label: x.name, raw: true }))]}
          />
        </Field>
      )}
      {showPicker && ref && (
        <Field label="Version" hint="A tag such as stable moves with the theme owner; a number stays fixed.">
          <Select value={String(ref.version)} onChange={(v) => update((d) => setTheme(d, { themeId: ref.themeId, version: v }).design)} options={versionOptions} />
        </Field>
      )}
      {themed && <p className="mb-hint">{t('Colours follow the theme. A colour you change here applies to this email only.')}</p>}
      {rows.map((r) => (
        <Field key={r.id} label={r.name}>
          <div className="mb-colour-row" data-changed={r.changed || undefined}>
            <ColorInput value={r.value} onChange={r.set} allowEmpty={false} noTokens={!r.tokens} />
            {theme && (
              <span className="mb-colour-source">
                {r.changed ? (
                  <>
                    <span className="mb-colour-tag is-changed">{t('Changed for this email')}</span>
                    <button type="button" className="mb-link-btn" onClick={r.reset}>{t('Use theme colour')}</button>
                  </>
                ) : (
                  <span className="mb-colour-tag">{t('From the theme')}</span>
                )}
              </span>
            )}
          </div>
        </Field>
      ))}
      <Toggle value={b.linkUnderline} onChange={(linkUnderline) => update((d) => updateBody(d, { linkUnderline }))} label="Underline links" />
      {theme && (
        <>
          <button
            type="button"
            className="mb-btn"
            onClick={() => {
              const r = tokenizeDesign(design, theme);
              update(() => r.design);
              setNote(r.replaced ? t('{n} fixed values now follow the theme.', { n: r.replaced }) : t('No fixed values match the theme.'));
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

/** Variant and surface pickers for the selected row, column, group or block. */
export function StyleSection({ target }: { target: ThemeTargetNode }) {
  const t = useT();
  const { update, theme } = useEditor();
  if (!theme) return null;
  const el = target.kind === NodeKind.Block ? target.node.type : target.kind;
  const variants = Object.keys(theme.elements[el] ?? {}).filter((v) => v !== 'default');
  const surfaces = Object.keys(theme.surfaces);
  const id = target.node.id;
  const variant = target.node.variant ?? '';
  const surface = target.kind === NodeKind.Block ? null : ((target.node as Row).surface ?? '');
  const implicit = target.kind === NodeKind.Block && target.node.type === BlockType.Heading ? `h${target.node.props.level}` : t('theme default');
  if (!variants.length && target.kind === NodeKind.Block && target.node.type !== BlockType.Heading) {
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
