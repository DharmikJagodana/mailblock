import type { DesignChange, EmailDesign } from "../types/design";
import type { Selection, VersionPage, VersionSource } from "../types/editor";
import type { VersionInfo } from "../types/library";
import type { RenderOptions, RenderResult } from "../types/render";
import React, { useEffect, useMemo, useState } from 'react';
import { diffDesigns } from '../schema/diff';
import { normalizeDesign } from '../schema/normalize';
import { versionLabel } from '../library/versions';
import { EditorContext } from './context';
import { useIcon, useT } from './config';
import { useAsync } from './hooks';
import { useDialogFocus } from './dialog';
import { ErrorText } from '../catalog';
import { ChangeTarget, DesignChangeKind, Device, EditorErrorSource, EditorIcon, DateStyle } from '../types/enums';
import { onTop } from './floating';

const when = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: DateStyle.Medium, timeStyle: DateStyle.Short });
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
            <span className="mb-sr-only">{t(c.kind === DesignChangeKind.Added ? 'Added:' : c.kind === DesignChangeKind.Removed ? 'Removed:' : c.kind === DesignChangeKind.Moved ? 'Moved:' : 'Changed:')} </span>
            <span>{c.summary}</span>
          </>
        );
        return (
          <li key={i} className={`is-${c.kind}`}>
            {onPick && c.kind !== DesignChangeKind.Removed && (c.id || c.node === ChangeTarget.Body) ? (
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

/** A page of versions, whichever shape the source returned. */
const asPage = (r: VersionInfo[] | VersionPage): VersionPage => (Array.isArray(r) ? { items: r } : r);

/** Versions from the source, a page at a time, newest first. */
function useVersionPages(source: VersionSource, pageSize: number, reloadKey: number) {
  const ctx = React.useContext(EditorContext);
  const first = useAsync(() => source.list({ limit: pageSize }).then(asPage), [source, pageSize, reloadKey]);
  const [more, setMore] = useState<{ items: VersionInfo[]; next?: string | null; loading: boolean; failed: boolean }>({ items: [], loading: false, failed: false });
  useEffect(() => setMore({ items: [], loading: false, failed: false }), [first.data]);
  const next = more.next === undefined ? first.data?.next : more.next;
  const loadMore = async () => {
    if (!next || more.loading) return;
    setMore((m) => ({ ...m, loading: true, failed: false }));
    try {
      const page = asPage(await source.list({ cursor: next, limit: pageSize }));
      setMore((m) => ({ items: [...m.items, ...page.items], next: page.next ?? null, loading: false, failed: false }));
    } catch (e) {
      ctx?.reportError?.(EditorErrorSource.Load, e);
      setMore((m) => ({ ...m, loading: false, failed: true }));
    }
  };
  const list = useMemo(() => {
    const seen = new Map<number, VersionInfo>();
    for (const v of [...(first.data?.items ?? []), ...more.items]) if (!seen.has(v.version)) seen.set(v.version, v);
    return [...seen.values()].sort((a, b) => b.version - a.version);
  }, [first.data, more.items]);
  return { first, list, hasMore: !!next, loadMore, loadingMore: more.loading, moreFailed: more.failed };
}

export function HistoryPanel({
  source,
  onClose,
  onRestore,
  render,
  reloadKey = 0,
  pageSize = 20,
  language = null,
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
  /** How many versions to ask the source for at a time. Default 20. */
  pageSize?: number;
  /** Show side-by-side comparisons in this language version (e.g. the one on the canvas). */
  language?: string | null;
  /** False in read-only editors. */
  canRestore?: boolean;
  onClose: () => void;
  onRestore: (version: number, design: EmailDesign) => void;
  render: (design: EmailDesign, opts?: RenderOptions) => Promise<RenderResult>;
}) {
  const t = useT();
  const ctx = React.useContext(EditorContext);
  const design = designProp ?? ctx?.design;
  if (!design) throw new Error(ErrorText.historyNeedsDesign());
  const select = (sel: Selection) => (onSelect ?? ctx?.select)?.(sel);
  const canLock = canLockProp ?? ctx?.canLock ?? true;
  const { first, list, hasMore, loadMore, loadingMore, moreFailed } = useVersionPages(source, pageSize, reloadKey);
  const [picked, setPicked] = useState<number | null>(null);
  /** The other side of the comparison: another version, or null for the current email. */
  const [against, setAgainst] = useState<number | null>(null);
  const loadVersion = (v: number | null) => (v === null ? null : () => source.get(v).then((d) => (d ? normalizeDesign(d).design : null)));
  const chosen = useAsync<EmailDesign | null>(loadVersion(picked), [source, picked]);
  const other = useAsync<EmailDesign | null>(loadVersion(against), [source, against]);
  // Two versions compare oldest to newest; a version and the current email compare from the version.
  const pair = useMemo(() => {
    if (!chosen.data || picked === null) return null;
    if (against === null) return { before: chosen.data, after: design, beforeV: picked, afterV: null };
    if (!other.data) return null;
    return picked < against ? { before: chosen.data, after: other.data, beforeV: picked, afterV: against } : { before: other.data, after: chosen.data, beforeV: against, afterV: picked };
  }, [chosen.data, other.data, design, picked, against]);
  const changes = useMemo(() => (pair ? diffDesigns(pair.before, pair.after) : []), [pair]);
  // What restoring would change: always against the current email.
  const restoreChanges = useMemo(() => (chosen.data ? (against === null ? changes : diffDesigns(chosen.data, design)) : []), [chosen.data, against, changes, design]);
  const [comparing, setComparing] = useState(false);
  const info = list.find((v) => v.version === picked);
  // People who can't unlock can't restore over locked content either.
  const blockedByLock = useMemo(() => {
    if (canLock || !chosen.data) return false;
    const locked = new Set([...lockedIds(design), ...lockedIds(chosen.data)]);
    return restoreChanges.some((c) => c.id && locked.has(c.id));
  }, [canLock, chosen.data, design, restoreChanges]);
  const restoreBlocked = !canRestore || blockedByLock;
  const pick = (c: DesignChange) => {
    if (c.node === ChangeTarget.Body) return select({ kind: 'body' });
    if (!c.id) return;
    select(c.node === ChangeTarget.Row ? { kind: 'row', id: c.id } : { kind: 'block', id: c.id });
    document.querySelector(`.mb-canvas [data-node-id="${CSS.escape(c.id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  const choose = (v: number) => {
    setPicked(picked === v ? null : v);
    setAgainst(null);
  };
  const labelOf = (v: number | null) => {
    if (v === null) return t('Current email');
    const i = list.find((x) => x.version === v);
    return i ? `${versionLabel(v)} · ${when(i.createdAt)}` : versionLabel(v);
  };

  return (
    <aside className="mb-inspector mb-history" aria-label={t('Version history')}>
      <div className="mb-inspector-head">
        <span>{t('Version history')}</span>
        <button type="button" className="mb-link-btn" onClick={onClose}>{t('Close')}</button>
      </div>
      <div className="mb-inspector-body">
        {first.loading && <div className="mb-muted">{t('Loading versions…')}</div>}
        {first.error && (
          <div className="mb-muted">
            {t('Couldn’t load versions.')} <button type="button" className="mb-link-btn" onClick={first.reload}>{t('Try again')}</button>
          </div>
        )}
        {!first.loading && !first.error && !list.length && <div className="mb-muted">{t('No saved versions yet. Each time the email is saved, a version appears here.')}</div>}
        <ul className="mb-versions" aria-label={t('Saved versions')}>
          {list.map((v) => (
            <li key={v.version}>
              <button type="button" aria-expanded={picked === v.version} className={`mb-version${picked === v.version ? ' is-active' : ''}`} onClick={() => choose(v.version)}>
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
                      <label className="mb-version-against">
                        <span>{t('Compare with')}</span>
                        <select className="mb-input" value={against ?? ''} onChange={(e) => setAgainst(e.target.value === '' ? null : Number(e.target.value))}>
                          <option value="">{t('Current email')}</option>
                          {list.filter((o) => o.version !== v.version).map((o) => (
                            <option key={o.version} value={o.version}>{versionLabel(o.version)}{o.note ? ` · ${o.note}` : ''}</option>
                          ))}
                        </select>
                      </label>
                      {against !== null && other.loading && <div className="mb-muted">{t('Loading…')}</div>}
                      {against !== null && other.data === null && !other.loading && <div className="mb-muted">{t('This version couldn’t be loaded.')}</div>}
                      {pair && (
                        <>
                          <div className="mb-quality-sub">
                            {pair.afterV === null ? t('Changed since {v}', { v: versionLabel(v.version) }) : t('Changes from {a} to {b}', { a: versionLabel(pair.beforeV), b: versionLabel(pair.afterV) })}
                          </div>
                          <ChangeList changes={changes} onPick={pair.afterV === null ? pick : undefined} />
                        </>
                      )}
                      <div className="mb-issue-actions">
                        <button type="button" className="mb-btn" disabled={!pair} onClick={() => setComparing(true)}>{t('Compare side by side')}</button>
                        {canRestore && <button type="button" className="mb-btn mb-btn-primary" disabled={!restoreChanges.length || restoreBlocked} onClick={() => onRestore(v.version, chosen.data!)}>{t('Restore {v}', { v: versionLabel(v.version) })}</button>}
                      </div>
                      {blockedByLock && <p className="mb-hint">{t('This version changes locked content, so only someone who can unlock it can restore it.')}</p>}
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
        {hasMore && (
          <div className="mb-versions-more">
            <button type="button" className="mb-btn" disabled={loadingMore} onClick={loadMore}>{loadingMore ? t('Loading…') : t('Load older versions')}</button>
            {moreFailed && <div className="mb-muted">{t('Couldn’t load more versions.')}</div>}
          </div>
        )}
        {canRestore && <p className="mb-hint">{t('Restoring replaces the email with that version. You can undo it straight after.')}</p>}
      </div>
      {comparing && pair && info && (
        <CompareDialog
          before={pair.before}
          after={pair.after}
          beforeLabel={labelOf(pair.beforeV)}
          afterLabel={pair.afterV === null ? t('Current') : labelOf(pair.afterV)}
          changes={changes}
          render={render}
          language={language}
          onClose={() => setComparing(false)}
          onRestore={restoreBlocked || !restoreChanges.length ? null : () => (setComparing(false), onRestore(info.version, chosen.data!))}
          restoreLabel={t('Restore {v}', { v: versionLabel(info.version) })}
        />
      )}
    </aside>
  );
}

function CompareDialog({ before, after, beforeLabel, afterLabel, changes, render, language, onClose, onRestore, restoreLabel }: { before: EmailDesign; after: EmailDesign; beforeLabel: string; afterLabel: string; changes: DesignChange[]; render: (d: EmailDesign, o?: RenderOptions) => Promise<RenderResult>; language: string | null; onClose: () => void; onRestore: (() => void) | null; restoreLabel: string }) {
  const t = useT();
  const icon = useIcon();
  const [device, setDevice] = useState<Device>(Device.Desktop);
  const [html, setHtml] = useState<[string, string] | null>(null);
  useEffect(() => {
    let live = true;
    // A language that one side doesn't have yet shows that side's main text.
    const opts = (d: EmailDesign) => (language && d.translations?.[language] ? { language } : undefined);
    Promise.all([render(before, opts(before)), render(after, opts(after))])
      .then(([a, b]) => live && setHtml([a.html, b.html]))
      .catch(() => live && setHtml(['', '']));
    return () => {
      live = false;
    };
  }, [before, after, render, language]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), onClose());
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  const width = device === Device.Mobile ? 375 : '100%';
  const dialog = useDialogFocus<HTMLDivElement>();
  return (
    <div className="mb-modal" ref={onTop} onClick={onClose}>
      <div className="mb-modal-panel mb-compare" role="dialog" aria-modal="true" aria-label={t('Compare versions')} ref={dialog.ref} onKeyDown={dialog.onKeyDown} onClick={(e) => e.stopPropagation()}>
        <div className="mb-modal-head">
          <strong>{t('Compare versions')}</strong>
          <div className="mb-segmented">
            <button type="button" className={device === Device.Desktop ? 'is-active' : ''} aria-pressed={device === Device.Desktop} onClick={() => setDevice(Device.Desktop)}>{icon('desktop')} {t('Desktop')}</button>
            <button type="button" className={device === Device.Mobile ? 'is-active' : ''} aria-pressed={device === Device.Mobile} onClick={() => setDevice(Device.Mobile)}>{icon('mobile')} {t('Mobile')}</button>
          </div>
          <span className="mb-spacer-flex" />
          {onRestore && <button type="button" className="mb-btn mb-btn-primary" onClick={onRestore}>{restoreLabel}</button>}
          <button type="button" className="mb-icon-btn" onClick={onClose} aria-label={t('Close')}>{icon(EditorIcon.Close)}</button>
        </div>
        <details className="mb-compare-changes" open={changes.length <= 6}>
          <summary>{t(changes.length === 1 ? '1 difference' : '{n} differences', { n: changes.length })}</summary>
          <ChangeList changes={changes} />
        </details>
        <div className="mb-compare-body">
          {[beforeLabel, afterLabel].map((label, i) => (
            <figure key={i} className="mb-compare-side">
              <figcaption>
                {label}
                {language && ![before, after][i].translations?.[language] && <span className="mb-muted"> · {t('No {language} version; main language shown', { language })}</span>}
              </figcaption>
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
