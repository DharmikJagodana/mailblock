import type { EmailDesign } from "../types/design";
import type { TranslationField } from "../types/translations";
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  addLanguage,
  confirmTranslations,
  exportTranslations,
  importTranslations,
  listLanguages,
  removeLanguage,
  setTranslation,
  translationStatus,
  textOnly,
} from '../api/translations';
import { useIcon, useT, useTx, useUiLocale } from './config';
import { useEditor } from './context';
import { languageName } from './langCodes';
import { LanguageInput, MergeTagInput } from './inputs';
import { Segmented } from './controls';
import { ContentKind, Direction, EditorIcon, TranslationState, TranslationFilter } from '../types/enums';

const plain = (v: unknown) =>
  textOnly(String(typeof v === 'string' ? v : JSON.stringify(v ?? '')).replace(/<br\s*\/?>/gi, ' '))
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

export function TranslationsPanel({
  design,
  change,
  editing,
  onEdit,
  onClose,
  readOnly = false,
}: {
  /** The design with its translations (not the localized view). */
  design: EmailDesign;
  /** Write to the design directly (merge key groups typing into one undo step). */
  change: (fn: (d: EmailDesign) => EmailDesign, mergeKey?: string) => void;
  /** The language shown on the canvas, or null for the main language. */
  editing: string | null;
  onEdit: (language: string | null) => void;
  onClose: () => void;
  readOnly?: boolean;
}) {
  const t = useT();
  const tx = useTx();
  const { locale: uiLocale } = useUiLocale();
  const icon = useIcon();
  const { select } = useEditor();
  const langs = useMemo(() => listLanguages(design), [design]);
  const main = langs[0];
  const [picked, setPicked] = useState<string | null>(editing ?? langs[1]?.code ?? null);
  const current = picked && design.translations?.[picked] ? picked : null;
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [filter, setFilter] = useState<TranslationFilter>(TranslationFilter.Todo);
  const fileRef = useRef<HTMLInputElement>(null);
  // Fields typed in since the list was opened stay in "To do", so a box doesn't go away while someone types in it.
  const [typed, setTyped] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => setTyped(new Set()), [current, filter]);
  const status = useMemo(() => (current ? translationStatus(design, current) : null), [design, current]);
  const fields = (status?.fields ?? []).filter((f) => plain(f.source) && (filter === TranslationFilter.All || f.state !== TranslationState.Done || typed.has(f.key)));

  const add = () => {
    const c = code.trim();
    if (!c) return;
    try {
      change((d) => addLanguage(d, { language: c }).design);
      setCode('');
      setPicked(c);
      setFilter(TranslationFilter.Todo);
      setMessage({ text: t('{name} added. Translate below, or export a file for a translator.', { name: languageName(c, undefined, uiLocale) }) });
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true });
    }
  };
  const remove = (c: string) => {
    if (removing !== c) return setRemoving(c);
    change((d) => removeLanguage(d, { language: c }).design);
    setRemoving(null);
    if (editing === c) onEdit(null);
    if (picked === c) setPicked(null);
    setMessage({ text: t('{name} removed.', { name: languageName(c, design.translations?.[c]?.name, uiLocale) }) });
  };
  const write = (f: TranslationField, value: unknown) => {
    if (!current) return;
    setTyped((s) => (s.has(f.key) ? s : new Set(s).add(f.key)));
    change((d) => setTranslation(d, { language: current, content: { [f.key]: value } }).design, `tr:${current}:${f.key}`);
  };
  const keep = (f: TranslationField) => current && change((d) => confirmTranslations(d, { language: current, keys: [f.key] }).design);
  const show = (f: TranslationField) => {
    if (!current) return;
    onEdit(current);
    if (f.key.startsWith('email.')) return select({ kind: 'body' });
    const id = f.key.slice(0, f.key.lastIndexOf('.'));
    select({ kind: 'block', id });
    setTimeout(() => document.querySelector(`.mb-canvas [data-node-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80);
  };
  const download = () => {
    if (!current) return;
    const file = exportTranslations(design, { language: current });
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `translation-${current}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const r = importTranslations(design, { file: text });
      change(() => r.design);
      setPicked((JSON.parse(text) as { language: string }).language);
      const parts = [t('{n} translations imported.', { n: r.imported })];
      if (r.outdated.length) parts.push(t('{n} were made from older text and are marked out of date.', { n: r.outdated.length }));
      if (r.skipped.length) parts.push(t('{n} fields no longer exist and were skipped.', { n: r.skipped.length }));
      setMessage({ text: parts.join(' ') });
    } catch (e) {
      setMessage({ text: t('That file couldn’t be read: {why}', { why: (e as Error).message }), error: true });
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <aside className="mb-inspector mb-languages" aria-label={t('Languages')}>
      <div className="mb-inspector-head">
        <span>{t('Languages')}</span>
        <button type="button" className="mb-link-btn" onClick={onClose}>{t('Close')}</button>
      </div>
      <div className="mb-inspector-body">
        <p className="mb-hint">{t('Each language has its own words, links and images. Layout, style and data stay shared, so a design change shows in every language.')}</p>
        <ul className="mb-lang-list" aria-label={t('Languages')}>
          {langs.map((l) => {
            const pct = l.total ? Math.round((l.done / l.total) * 100) : 100;
            const name = languageName(l.code, l.name, uiLocale);
            return (
              <li key={l.code} className={`mb-lang${current === l.code ? ' is-active' : ''}`}>
                <button type="button" className="mb-lang-main" onClick={() => !l.isDefault && setPicked(l.code)} aria-pressed={current === l.code} disabled={l.isDefault}>
                  <span className="mb-lang-top">
                    <strong>{name}</strong>
                    <span className="mb-lang-code">{l.code}</span>
                    {l.isDefault && <span className="mb-version-tag">{t('Main')}</span>}
                    {l.direction === Direction.Rtl && <span className="mb-lang-code">{t('RTL')}</span>}
                  </span>
                  {!l.isDefault && (
                    <>
                      <span className="mb-progress" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
                      <span className="mb-lang-stats">
                        {t('{done} of {total} done', { done: l.done, total: l.total })}
                        {l.missing > 0 && <span className="is-missing"> · {t('{n} to translate', { n: l.missing })}</span>}
                        {l.outdated > 0 && <span className="is-outdated"> · {t('{n} out of date', { n: l.outdated })}</span>}
                      </span>
                    </>
                  )}
                </button>
                <div className="mb-lang-actions">
                  <button type="button" className={`mb-btn${(editing ?? main.code) === l.code ? ' is-active' : ''}`} aria-pressed={(editing ?? main.code) === l.code} onClick={() => onEdit(l.isDefault ? null : l.code)}>
                    {(editing ?? main.code) === l.code ? t('On canvas') : t('Show on canvas')}
                  </button>
                  {!l.isDefault && !readOnly && (
                    <button type="button" className={`mb-btn${removing === l.code ? ' mb-btn-danger' : ''}`} onClick={() => remove(l.code)} onBlur={() => setRemoving(null)}>
                      {removing === l.code ? t('Remove {name}?', { name }) : t('Remove')}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {!readOnly && (
          <div className="mb-lang-add">
            <LanguageInput value={code} onChange={setCode} onEnter={add} exclude={[main.code, ...Object.keys(design.translations ?? {})]} placeholder={t('Search, e.g. German or de')} ariaLabel={t('Language to add')} />
            <button type="button" className="mb-btn mb-btn-primary" onClick={add} disabled={!code.trim()}>{t('Add language')}</button>
          </div>
        )}
        <div className="mb-lang-file">
          <button type="button" className="mb-btn" onClick={download} disabled={!current}>{t('Export for translator')}</button>
          {!readOnly && <button type="button" className="mb-btn" onClick={() => fileRef.current?.click()}>{t('Import translation')}</button>}
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => upload(e.target.files?.[0])} />
        </div>
        {message && <p className={`mb-hint mb-lang-message${message.error ? ' is-error' : ''}`} role="status">{message.text}</p>}

        {current && status && (
          <section className="mb-lang-fields" aria-label={t('{name} translations', { name: languageName(current, status.name, uiLocale) })}>
            <div className="mb-lang-fields-head">
              <h4 className="mb-quality-sub">{languageName(current, status.name, uiLocale)}</h4>
              <Segmented value={filter} onChange={setFilter} options={[{ value: TranslationFilter.Todo, label: t('To do') }, { value: TranslationFilter.All, label: t('All') }]} />
            </div>
            {!fields.length && <div className="mb-muted">{filter === TranslationFilter.Todo ? t('Everything is translated and up to date.') : t('Nothing to translate yet.')}</div>}
            <ul className="mb-tr-list">
              {fields.map((f) => (
                <li key={f.key} className={`mb-tr is-${f.state}`}>
                  <div className="mb-tr-top">
                    <button type="button" className="mb-link-btn mb-tr-where" onClick={() => show(f)} title={t('Show on canvas')}>{tx(f.whereText, f.where)}</button>
                    <span className={`mb-tr-state is-${f.state}`}>{f.state === TranslationState.Missing ? t('To translate') : f.state === TranslationState.Outdated ? t('Out of date') : t('Done')}</span>
                  </div>
                  <div className="mb-tr-source" lang={main.code}>{plain(f.source) || '—'}</div>
                  {f.kind === ContentKind.List || f.kind === ContentKind.Table ? (
                    <button type="button" className="mb-btn" onClick={() => show(f)}>{t('Translate on canvas')}</button>
                  ) : (
                    <TranslationInput field={f} language={current} readOnly={readOnly} onChange={(v) => write(f, v)} />
                  )}
                  {f.state === TranslationState.Outdated && !readOnly && (
                    <div className="mb-issue-actions">
                      <button type="button" className="mb-btn" onClick={() => keep(f)}>{t('Still correct')}</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        {!current && langs.length > 1 && <div className="mb-muted">{t('Pick a language to translate it.')}</div>}
        {langs.length === 1 && <p className="mb-hint">{icon(EditorIcon.Globe)} {t('Add a language to send this email in more than one language.')}</p>}
      </div>
    </aside>
  );
}

function TranslationInput({ field, language, readOnly, onChange }: { field: TranslationField; language: string; readOnly: boolean; onChange: (v: string) => void }) {
  const t = useT();
  const tx = useTx();
  const value = typeof field.text === 'string' ? field.text : '';
  const label = t('{where} in {language}', { where: tx(field.whereText, field.where), language });
  if (field.kind === ContentKind.RichText)
    return (
      <>
        <textarea className="mb-input mb-tr-input" rows={3} lang={language} value={value} placeholder={plain(field.source)} readOnly={readOnly} onChange={(e) => onChange(e.target.value)} aria-label={label} />
        <span className="mb-hint">{t('This is HTML. To keep bold text and links simple, click the field name and type on the canvas.')}</span>
      </>
    );
  return <MergeTagInput lang={language} value={value} placeholder={plain(field.source)} readOnly={readOnly} onChange={onChange} ariaLabel={label} />;
}
