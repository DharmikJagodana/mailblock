import React, { useEffect, useMemo, useState } from 'react';
import { checkDesign, Issue } from '../quality/check';
import { renderEmailInBrowser } from '../render/browser';
import type { CustomBlockRenderer } from '../render/toMjml';
import { useEditor } from './context';
import { useIcon, useT } from './config';
import { checkClientSupport, CLIENTS } from '../compat';

const ICON: Record<Issue['level'], string> = { error: '⛔', warning: '⚠', info: 'ℹ' };

export function QualityPanel({ onClose, tokenPrefix, knownTags, renderers }: { onClose: () => void; tokenPrefix: string; knownTags: string[]; renderers: Record<string, CustomBlockRenderer> }) {
  const t = useT();
  const { design, view, schema, data, select, components, theme } = useEditor();
  const [html, setHtml] = useState<string | undefined>();
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      renderEmailInBrowser(design, { data, tokenPrefix, customBlocks: renderers, ...(theme ? { theme } : {}), ...(components ? { components, onMissingComponent: 'skip' as const } : {}) })
        .then((r) => live && setHtml(r.html))
        .catch(() => undefined);
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [design, data, tokenPrefix, renderers, components, theme]);
  // Check the design as it will look: with the theme applied.
  const issues = useMemo(() => checkDesign(view, { html, schema, tokenPrefix, knownTags }), [view, html, schema, tokenPrefix, knownTags]);
  const compat = useMemo(() => (html ? checkClientSupport(html, view) : null), [html, view]);
  const counts = { error: 0, warning: 0, info: 0 };
  issues.forEach((i) => counts[i.level]++);
  return (
    <aside className="mb-inspector mb-quality">
      <div className="mb-inspector-head">
        <span>{t('Check')}</span>
        <button type="button" className="mb-link-btn" onClick={onClose}>{t('Close')}</button>
      </div>
      <div className="mb-inspector-body">
        <div className="mb-quality-summary">
          <span className="is-error">{counts.error} errors</span>
          <span className="is-warning">{counts.warning} warnings</span>
          <span className="is-info">{counts.info} tips</span>
        </div>
        {!issues.length && <div className="mb-muted mb-center">{t('No problems found.')}</div>}
        <ul className="mb-issues">
          {issues.map((i, k) => (
            <li key={k} className={`is-${i.level}`}>
              <button
                type="button"
                onClick={() => {
                  if (i.nodeId && i.nodeKind === 'block') select({ kind: 'block', id: i.nodeId });
                  else if (i.nodeId && i.nodeKind === 'row') select({ kind: 'row', id: i.nodeId });
                  else select({ kind: 'body' });
                  if (i.nodeId) document.querySelector(`[data-node-id="${i.nodeId}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                }}
              >
                <span className="mb-issue-icon">{ICON[i.level]}</span>
                <span>{i.message}</span>
              </button>
            </li>
          ))}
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
                  <span className="mb-issue-icon">{ICON[i.level]}</span>
                  <span>
                    <strong>{i.feature}</strong>
                    {i.count > 1 ? ` (${i.count})` : ''}: {i.message}
                    <span className="mb-compat-clients">{i.clients.length === Object.keys(CLIENTS).length ? 'All clients' : i.clients.map((c) => CLIENTS[c].split(' (')[0]).join(' · ')}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mb-hint mb-quality-note">{t('Checks alt text, links, colour contrast (WCAG AA), image-to-text balance, merge tags and size against Gmail\'s 102 KB cutoff.')}</p>
      </div>
    </aside>
  );
}
