import type { BodyProps, EmailDesign } from "../types/design";
import type { Issue } from "../types/quality";
import type { CustomBlockRenderer } from "../types/render";
import React, { useEffect, useMemo, useState } from 'react';
import { checkDesign } from '../quality/check';
import { renderEmailLazily as renderEmailInBrowser } from '../render/lazy';
import { findBlock, findRow, removeBlock, removeRow, updateBlockProps, updateBody } from '../schema/ops';
import { useEditor } from './context';
import { useIcon, useT, useTx } from './config';
import { BLOCK_META } from './meta';
import { checkClientSupport, CLIENTS } from '../compat';
import { focusInspectorField } from './focus';
import { BlockType, IssueLevel, MissingComponentPolicy, NodeKind } from '../types/enums';

/** Where an issue is, in words: "Text · Row 3", "Row 5", "Email settings". */
export function issueLocation(design: EmailDesign, issue: Pick<Issue, 'nodeId' | 'nodeKind'>, t: (s: string, v?: Record<string, string | number>) => string): string {
  if (issue.nodeKind === 'block' && issue.nodeId) {
    const loc = findBlock(design, issue.nodeId);
    if (loc) {
      const rowIndex = design.rows.findIndex((r) => r.columns.some((c) => c.blocks.some((b) => b.id === issue.nodeId)));
      const label = loc.block.type === BlockType.Custom ? t('Custom') : t(BLOCK_META[loc.block.type]?.label ?? loc.block.type);
      return `${label} · ${t('Row {n}', { n: rowIndex + 1 })}`;
    }
  }
  if (issue.nodeKind === 'row' && issue.nodeId) {
    const r = findRow(design, issue.nodeId);
    if (r) return t('Row {n}', { n: r.index + 1 });
  }
  return t('Email settings');
}

/** Apply an issue's one-click fix: a patch to the block or body, or removing the row or block. */
export function applyIssueFix(i: Issue, update: (fn: (d: EmailDesign) => EmailDesign) => void, select: (s: { kind: typeof NodeKind.Body }) => void) {
  const f = i.fix;
  if (!f) return;
  if (f.patch && i.nodeKind === 'body') return update((d) => updateBody(d, f.patch as Partial<BodyProps>));
  if (!i.nodeId) return;
  if (f.remove) {
    update((d) => (i.nodeKind === 'row' ? removeRow(d, i.nodeId!) : removeBlock(d, i.nodeId!)));
    select({ kind: 'body' });
  } else if (f.patch && i.nodeKind === 'block') update((d) => updateBlockProps(d, i.nodeId!, f.patch!));
}

/** The field in Email or block settings that fixes an issue, and the button text. */
export const ISSUE_FIELD_LABELS: Partial<Record<Issue['code'], [field: string, button: string]>> = { 'image-alt': ['Alt text', 'Add alt text'], preheader: ['Preheader', 'Add preheader'], lang: ['Language', 'Choose language'] };

export function QualityPanel({ onClose, onShowSettings, tokenPrefix, knownTags, renderers }: { onClose: () => void; /** Show the settings panel in this panel's place, keeping any drawer open. */ onShowSettings?: () => void; tokenPrefix: string; knownTags: string[]; renderers: Record<string, CustomBlockRenderer> }) {
  const t = useT();
  const tx = useTx();
  const icon = useIcon();
  const { design, view, schema, data, select, update, components, theme } = useEditor();
  const [html, setHtml] = useState<string | undefined>();
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      renderEmailInBrowser(design, { data, tokenPrefix, customBlocks: renderers, ...(theme ? { theme } : {}), ...(components ? { components, onMissingComponent: MissingComponentPolicy.Skip } : {}) })
        .then((r) => live && setHtml(r.html))
        .catch(() => undefined);
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [design, data, tokenPrefix, renderers, components, theme]);
  // Check the design as it will look: with the theme applied.
  const issues = useMemo(() => checkDesign(view, { html, schema, tokenPrefix, knownTags }), [view, html, schema, tokenPrefix, knownTags]);
  const compat = useMemo(() => (html ? checkClientSupport(html, view) : null), [html, view]);
  const counts = { error: 0, warning: 0, info: 0 };
  issues.forEach((i) => counts[i.level]++);

  const show = (i: Issue) => {
    if (i.nodeId && i.nodeKind === 'block') select({ kind: 'block', id: i.nodeId });
    else if (i.nodeId && i.nodeKind === 'row') select({ kind: 'row', id: i.nodeId });
    else select({ kind: 'body' });
    if (i.nodeId) document.querySelector(`.mb-canvas [data-node-id="${i.nodeId}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  const applyFix = (i: Issue) => applyIssueFix(i, update, select);
  /** Jump to the field that fixes it: alt text, preheader. */
  const focusField = (i: Issue, label: string) => {
    show(i);
    // The settings panel takes this panel's place, then the field gets focus.
    (onShowSettings ?? onClose)();
    focusInspectorField(label);
  };
  const FIELDS = ISSUE_FIELD_LABELS;
  const field = (i: Issue) => FIELDS[i.code]?.[0] ?? null;

  return (
    <aside className="mb-inspector mb-quality" aria-label={t('Check')}>
      <div className="mb-inspector-head">
        <span>{t('Check')}</span>
        <button type="button" className="mb-link-btn" onClick={onClose}>{t('Close')}</button>
      </div>
      <div className="mb-inspector-body">
        <div className="mb-quality-summary" role="status">
          <span className="is-error">{icon('error')} {t(counts.error === 1 ? '1 error' : '{n} errors', { n: counts.error })}</span>
          <span className="is-warning">{icon('warning')} {t(counts.warning === 1 ? '1 warning' : '{n} warnings', { n: counts.warning })}</span>
          <span className="is-info">{icon('info')} {t(counts.info === 1 ? '1 tip' : '{n} tips', { n: counts.info })}</span>
        </div>
        {!issues.length && <div className="mb-muted mb-center">{t('No problems found.')}</div>}
        <ul className="mb-issues">
          {issues.map((i, k) => {
            const fieldName = field(i);
            return (
              <li key={k} className={`is-${i.level}`}>
                <button type="button" className="mb-issue-main" onClick={() => show(i)}>
                  <span className={`mb-issue-icon is-${i.level}`} aria-label={t(i.level === IssueLevel.Error ? 'Error' : i.level === IssueLevel.Warning ? 'Warning' : 'Tip')}>{icon(i.level)}</span>
                  <span className="mb-issue-text">
                    <span className="mb-issue-where">{issueLocation(view, i, t)}</span>
                    <span>{tx(i.text, i.message)}</span>
                  </span>
                </button>
                {(i.fix || fieldName) && (
                  <div className="mb-issue-actions">
                    {fieldName && <button type="button" className="mb-btn" onClick={() => focusField(i, fieldName)}>{t(FIELDS[i.code]![1])}</button>}
                    {i.fix && <button type="button" className="mb-btn" onClick={() => applyFix(i)}>{tx(i.fix.labelText, i.fix.label)}</button>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <h4 className="mb-quality-sub">{t('Email clients')}</h4>
        {!compat ? (
          <div className="mb-muted">{t('Rendering…')}</div>
        ) : !compat.issues.length ? (
          <div className="mb-muted">{t('Nothing that Outlook, Gmail, Apple Mail, Yahoo or Samsung Email would drop.')}</div>
        ) : (
          <ul className="mb-issues">
            {compat.issues.map((i, k) => (
              <li key={k} className={`is-${i.level}`}>
                <div className="mb-compat">
                  <span className={`mb-issue-icon is-${i.level}`}>{icon(i.level)}</span>
                  <span>
                    <strong>{t(i.feature)}</strong>
                    {i.count > 1 ? ` (${i.count})` : ''}: {t(i.message)}
                    <span className="mb-compat-clients">{i.clients.length === Object.keys(CLIENTS).length ? t('All clients') : i.clients.map((c) => t(CLIENTS[c].split(' (')[0])).join(' · ')}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mb-hint mb-quality-note">{t('Checks alt text, link text and addresses, colour contrast (WCAG AA, including large-text rules and coloured text), heading order, table headers, text size, button size, the email language, image-to-text balance, merge tags and size against Gmail\'s 102 KB cutoff.')}</p>
      </div>
    </aside>
  );
}
