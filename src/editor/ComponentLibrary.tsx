import React, { useState } from 'react';
import { insertComponent, instantiate } from '../api/components';
import { getComponentAt } from '../library/manage';
import { linkVersion } from '../library/versions';
import { useEditor } from './context';
import { useIcon, useT } from './config';
import { useComponents } from './hooks';
import { EditorErrorSource, NodeKind } from '../types/enums';

/** Central components from your store, inserted as a live link or as an editable copy. */
export function ComponentLibrary() {
  const t = useT();
  const { components, update, select, selection, design, readOnly, reportError, defaultComponentVersion } = useEditor();
  const list = useComponents(components);
  const [error, setError] = useState('');
  if (!components) return null;
  const after = selection.kind === NodeKind.Row ? design.rows.findIndex((r) => r.id === selection.id) + 1 : design.rows.length;
  return (
    <>
      <div className="mb-palette-title">
        {t('Components')} <button type="button" className="mb-link-btn" onClick={list.reload}>{t('Refresh')}</button>
      </div>
      {list.loading && <p className="mb-hint">{t('Loading…')}</p>}
      {list.error && <p className="mb-error">{list.error.message}</p>}
      {list.data && !list.data.length && <p className="mb-hint">{t('No components yet. Select rows and choose “Save as component”.')}</p>}
      <div className="mb-component-list">
        {(list.data ?? []).map((c) => (
          <div key={c.id} className="mb-component-item">
            <div className="mb-component-main">
              <strong>{c.name}</strong>
              <span className="mb-muted">
                v{c.latestVersion}
                {Object.keys(c.tags).length ? ` · ${Object.keys(c.tags).join(', ')}` : ''}
              </span>
            </div>
            {!readOnly && (
              <div className="mb-component-actions">
                <button
                  type="button"
                  className="mb-btn"
                  title={t('Insert a live link: changes to the component reach this template')}
                  onClick={() => {
                    let id = '';
                    update((d) => {
                      const r = insertComponent(d, { componentId: c.id, version: linkVersion(c, defaultComponentVersion), position: Math.min(after, d.rows.length) });
                      id = r.id;
                      return r.design;
                    });
                    setTimeout(() => id && select({ kind: 'row', id }));
                  }}
                >
                  {t('Link')}
                </button>
                <button
                  type="button"
                  className="mb-btn"
                  title={t('Insert an editable copy of the latest version')}
                  onClick={async () => {
                    setError('');
                    try {
                      const v = await getComponentAt(components, c.id, 'latest');
                      const inst = instantiate(v);
                      update((d) => {
                        const rows = [...d.rows];
                        rows.splice(Math.min(after, rows.length), 0, ...inst.rows);
                        return { ...d, rows, groups: { ...(d.groups ?? {}), ...inst.groups } };
                      });
                    } catch (e) {
                      reportError?.(EditorErrorSource.Component, e);
                      setError(e instanceof Error ? e.message : String(e));
                    }
                  }}
                >
                  {t('Copy')}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {list.hasMore && (
        <button type="button" className="mb-btn" disabled={list.loadingMore} onClick={() => void list.loadMore()}>
          {list.loadingMore ? t('Loading…') : t('Load more components')}
        </button>
      )}
      {list.moreFailed && <p className="mb-error">{t('Couldn’t load more components.')}</p>}
      {error && <p className="mb-error">{error}</p>}
    </>
  );
}
