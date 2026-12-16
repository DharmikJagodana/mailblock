/**
 * Version history: the saved versions of the email, what changed since each,
 * a side-by-side compare, and restore. The editor never stores versions: the
 * host passes a VersionSource (or templateVersions(store, id) over its
 * TemplateStore). Restoring is an ordinary, undoable edit; saving it as a new
 * version is up to the host, as with any other edit.
 */
import React, { useEffect, useMemo, useState } from 'react';
import type { RenderOptions, RenderResult } from '../render/render';
import { diffDesigns, type DesignChange } from '../schema/diff';
import { normalizeDesign } from '../schema/normalize';
import type { EmailDesign } from '../schema/types';
import type { TemplateStore, VersionInfo } from '../library/types';
import { versionLabel } from '../library/versions';
import { EditorContext } from './context';
import type { Selection } from './context';
import { useIcon, useT } from './config';
import { useAsync } from './hooks';
import { useDialogFocus } from './dialog';

/** Where the History panel reads versions from. */
export interface VersionSource {
  /** Versions, any order (the panel shows newest first). */
  list(): Promise<VersionInfo[]>;
  /** The design saved as that version. */
  get(version: number): Promise<EmailDesign | null>;
}

/** A VersionSource over a template in your TemplateStore. */
export function templateVersions(store: TemplateStore, templateId: string): VersionSource {
  return {
    list: () => store.listTemplateVersions(templateId),
    get: async (v) => (await store.getTemplateVersion(templateId, v))?.design ?? null,
  };
}

const when = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};

const KIND_ICON: Record<DesignChange['kind'], string> = { added: '+', removed: '−', changed: '•', moved: '↕' };

export function ChangeList({ changes, onPick }: { changes: DesignChange[]; /** Called for changes whose row or block is in the current email. */ onPick?: (c: DesignChange) => void }) {
  const t = useT();
  if (!changes.length) return <div className="mb-muted">{t('No differences.')}</div>;
  return (
    <ul className="mb-changes">
      {changes.map((c, i) => {
        const body = (
          <>
            <span className="mb-change-kind" aria-hidden="true">{KIND_ICON[c.kind]}</span>
            <span className="mb-sr-only">{t(c.kind === 'added' ? 'Added:' : c.kind === 'removed' ? 'Removed:' : c.kind === 'moved' ? 'Moved:' : 'Changed:')} </span>
            <span>{c.summary}</span>
          </>
        );
        return (
          <li key={i} className={`is-${c.kind}`}>
            {onPick && c.kind !== 'removed' && (c.id || c.node === 'body') ? (
              <button type="button" className="mb-change-link" onClick={() => onPick(c)} title={t('Show it in the email')}>{body}</button>
            ) : (
              body
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Ids of locked rows and blocks (and blocks inside locked rows). */
function lockedIds(d: EmailDesign): Set<string> {
  const out = new Set<string>();
  for (const r of d.rows) {
    if (r.locked) out.add(r.id);
    for (const c of r.columns) for (const b of c.blocks) if (r.locked || b.locked) out.add(b.id);
  }
  return out;
}

export function HistoryPanel({
  source,
  onClose,
  onRestore,
  render,
  reloadKey = 0,
  canRestore = true,
  design: designProp,
  onSelect,
  canLock: canLockProp,
}: {
  source: VersionSource;
  /** The current email, to compare versions with. Inside the editor it uses the editor's. */
  design?: EmailDesign;
  /** Called when someone clicks a change, with the row or block it is about. */
  onSelect?: (selection: Selection) => void;
  /** May restore over locked content. Default true outside the editor. */
  canLock?: boolean;
  /** Change it to load the list again. */
  reloadKey?: number;
  /** False in read-only editors. */
  canRestore?: boolean;
  onClose: () => void;
  onRestore: (version: number, design: EmailDesign) => void;
  render: (design: EmailDesign, opts?: RenderOptions) => Promise<RenderResult>;
}) {
  const t = useT();
  const ctx = React.useContext(EditorContext);
  const design = designProp ?? ctx?.design;
  if (!design) throw new Error('HistoryPanel needs a design prop outside <EmailEditor>.');
  const select = (sel: Selection) => (onSelect ?? ctx?.select)?.(sel);
  const canLock = canLockProp ?? ctx?.canLock ?? true;
  const versions = useAsync(() => source.list(), [source, reloadKey]);
  const list = useMemo(() => [...(versions.data ?? [])].sort((a, b) => b.version - a.version), [versions.data]);
  const [picked, setPicked] = useState<number | null>(null);
  const chosen = useAsync<EmailDesign | null>(picked === null ? null : () => source.get(picked).then((d) => (d ? normalizeDesign(d).design : null)), [source, picked]);
  const changes = useMemo(() => (chosen.data ? diffDesigns(chosen.data, design) : []), [chosen.data, design]);
  const [comparing, setComparing] = useState(false);
  const info = list.find((v) => v.version === picked);
  // People who can't unlock can't restore over locked content either.
  const blockedByLock = useMemo(() => {
    if (canLock || !chosen.data) return false;
    const locked = new Set([...lockedIds(design), ...lockedIds(chosen.data)]);
    return changes.some((c) => c.id && locked.has(c.id));
  }, [canLock, chosen.data, design, changes]);
  const restoreBlocked = !canRestore || blockedByLock;
  const pick = (c: DesignChange) => {
    if (c.node === 'body') return select({ kind: 'body' });
    if (!c.id) return;
    select(c.node === 'row' ? { kind: 'row', id: c.id } : { kind: 'block', id: c.id });
    document.querySelector(`.mb-canvas [data-node-id="${CSS.escape(c.id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  return (
    <aside className="mb-inspector mb-history" aria-label={t('Version history')}>
      <div className="mb-inspector-head">
        <span>{t('Version history')}</span>
        <button type="button" className="mb-link-btn" onClick={onClose}>{t('Close')}</button>
      </div>
      <div className="mb-inspector-body">
        {versions.loading && <div className="mb-muted">{t('Loading versions…')}</div>}
        {versions.error && (
          <div className="mb-muted">
            {t('Couldn’t load versions.')} <button type="button" className="mb-link-btn" onClick={versions.reload}>{t('Try again')}</button>
          </div>
        )}
        {!versions.loading && !versions.error && !list.length && <div className="mb-muted">{t('No saved versions yet. Each time the email is saved, a version appears here.')}</div>}
        <ul className="mb-versions" aria-label={t('Saved versions')}>
          {list.map((v) => (
            <li key={v.version}>
              <button type="button" aria-expanded={picked === v.version} className={`mb-version${picked === v.version ? ' is-active' : ''}`} onClick={() => setPicked(picked === v.version ? null : v.version)}>
                <span className="mb-version-top">
                  <strong>{versionLabel(v.version)}</strong>
                  {v.tags.map((tag) => <span key={tag} className="mb-version-tag">{tag}</span>)}
                  <span className="mb-version-date">{when(v.createdAt)}</span>
                </span>
                {(v.note || v.createdBy) && <span className="mb-version-note">{[v.note, v.createdBy && t('by {name}', { name: v.createdBy })].filter(Boolean).join(' · ')}</span>}
              </button>
              {picked === v.version && (
                <div className="mb-version-detail">
                  {chosen.loading && <div className="mb-muted">{t('Loading…')}</div>}
                  {chosen.data === null && !chosen.loading && <div className="mb-muted">{t('This version couldn’t be loaded.')}</div>}
                  {chosen.data && (
                    <>
                      <div className="mb-quality-sub">{t('Changed since {v}', { v: versionLabel(v.version) })}</div>
                      <ChangeList changes={changes} onPick={pick} />
                      <div className="mb-issue-actions">
                        <button type="button" className="mb-btn" onClick={() => setComparing(true)}>{t('Compare side by side')}</button>
                        {canRestore && <button type="button" className="mb-btn mb-btn-primary" disabled={!changes.length || restoreBlocked} onClick={() => onRestore(v.version, chosen.data!)}>{t('Restore {v}', { v: versionLabel(v.version) })}</button>}
                      </div>
                      {blockedByLock && <p className="mb-hint">{t('This version changes locked content, so only someone who can unlock it can restore it.')}</p>}
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
        {canRestore && <p className="mb-hint">{t('Restoring replaces the email with that version. You can undo it straight after.')}</p>}
      </div>
      {comparing && chosen.data && info && (
        <CompareDialog
          before={chosen.data}
          after={design}
          beforeLabel={`${versionLabel(info.version)} · ${when(info.createdAt)}`}
          changes={changes}
          render={render}
          onClose={() => setComparing(false)}
          onRestore={restoreBlocked ? null : () => (setComparing(false), onRestore(info.version, chosen.data!))}
        />
      )}
    </aside>
  );
}

function CompareDialog({ before, after, beforeLabel, changes, render, onClose, onRestore }: { before: EmailDesign; after: EmailDesign; beforeLabel: string; changes: DesignChange[]; render: (d: EmailDesign, o?: RenderOptions) => Promise<RenderResult>; onClose: () => void; onRestore: (() => void) | null }) {
  const t = useT();
  const icon = useIcon();
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [html, setHtml] = useState<[string, string] | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([render(before), render(after)])
      .then(([a, b]) => live && setHtml([a.html, b.html]))
      .catch(() => live && setHtml(['', '']));
    return () => {
      live = false;
    };
  }, [before, after, render]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), onClose());
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  const width = device === 'mobile' ? 375 : '100%';
  const dialog = useDialogFocus<HTMLDivElement>();
  return (
    <div className="mb-modal" onClick={onClose}>
      <div className="mb-modal-panel mb-compare" role="dialog" aria-modal="true" aria-label={t('Compare versions')} ref={dialog.ref} onKeyDown={dialog.onKeyDown} onClick={(e) => e.stopPropagation()}>
        <div className="mb-modal-head">
          <strong>{t('Compare versions')}</strong>
          <div className="mb-segmented">
            <button type="button" className={device === 'desktop' ? 'is-active' : ''} aria-pressed={device === 'desktop'} onClick={() => setDevice('desktop')}>{icon('desktop')} {t('Desktop')}</button>
            <button type="button" className={device === 'mobile' ? 'is-active' : ''} aria-pressed={device === 'mobile'} onClick={() => setDevice('mobile')}>{icon('mobile')} {t('Mobile')}</button>
          </div>
          <span className="mb-spacer-flex" />
          {onRestore && <button type="button" className="mb-btn mb-btn-primary" disabled={!changes.length} onClick={onRestore}>{t('Restore this version')}</button>}
          <button type="button" className="mb-icon-btn" onClick={onClose} aria-label={t('Close')}>{icon('close')}</button>
        </div>
        <details className="mb-compare-changes" open={changes.length <= 6}>
          <summary>{t(changes.length === 1 ? '1 difference' : '{n} differences', { n: changes.length })}</summary>
          <ChangeList changes={changes} />
        </details>
        <div className="mb-compare-body">
          {[beforeLabel, t('Current')].map((label, i) => (
            <figure key={i} className="mb-compare-side">
              <figcaption>{label}</figcaption>
              <div className="mb-compare-frame">
                {html ? <iframe title={label} srcDoc={html[i]} style={{ width }} sandbox="" /> : <div className="mb-muted mb-center">{t('Rendering…')}</div>}
              </div>
            </figure>
          ))}
        </div>
      </div>
    </div>
  );
}
