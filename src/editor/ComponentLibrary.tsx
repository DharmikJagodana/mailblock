import React, { useState } from 'react';
import { insertComponent, instantiate } from '../api/components';
import { getComponentAt } from '../library/manage';
import { useEditor } from './context';
import { useComponents } from './hooks';

/** Central components from your store, inserted as a live link or as an editable copy. */
export function ComponentLibrary() {
  const { components, update, select, selection, design, readOnly } = useEditor();
  const list = useComponents(components);
  const [error, setError] = useState('');
  if (!components) return null;
  const after = selection.kind === 'row' ? design.rows.findIndex((r) => r.id === selection.id) + 1 : design.rows.length;
  return (
    <>
      <div className="mb-palette-title">
        Components <button type="button" className="mb-link-btn" onClick={list.reload}>Refresh</button>
      </div>
      {list.loading && <p className="mb-hint">Loading…</p>}
      {list.error && <p className="mb-error">{list.error.message}</p>}
      {list.data && !list.data.length && <p className="mb-hint">No components yet. Select rows and choose “Save as component”.</p>}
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
                  title="Insert a live link: changes to the component reach this template"
                  onClick={() => {
                    let id = '';
                    update((d) => {
                      const r = insertComponent(d, { componentId: c.id, version: 'latest', position: Math.min(after, d.rows.length) });
                      id = r.id;
                      return r.design;
                    });
                    setTimeout(() => id && select({ kind: 'row', id }));
                  }}
                >
                  Link
                </button>
                <button
                  type="button"
                  className="mb-btn"
                  title="Insert an editable copy of the latest version"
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
                      setError(e instanceof Error ? e.message : String(e));
                    }
                  }}
                >
                  Copy
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {error && <p className="mb-error">{error}</p>}
    </>
  );
}
