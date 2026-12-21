/**
 * A problem marker on a row or block in the canvas: a small red or amber dot.
 * Clicking it shows what's wrong with a one-click fix, or a button that jumps
 * to the setting that fixes it.
 */
import type { NodeKind } from '../types/enums';
import React from 'react';
import { useEditor } from './context';
import { useIcon, useT, useTx } from './config';
import { applyIssueFix, ISSUE_FIELD_LABELS } from './QualityPanel';
import { focusInspectorField } from './focus';
import { IssueLevel } from '../types/enums';
import { useFloating } from './floating';

export function IssueMarker({ nodeId, kind }: { nodeId: string; kind: typeof NodeKind.Row | typeof NodeKind.Block }) {
  const t = useT();
  const pop = useFloating<HTMLDivElement>();
  const tx = useTx();
  const icon = useIcon();
  const { issues, openIssue, setOpenIssue, update, select, linked, readOnly } = useEditor();
  const list = issues?.get(nodeId);
  if (!list?.length || linked || !setOpenIssue) return null;
  const level = list.some((i) => i.level === IssueLevel.Error) ? 'error' : 'warning';
  const open = openIssue === nodeId;
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const focusField = (field: string) => {
    select(kind === 'row' ? { kind: 'row', id: nodeId } : { kind: 'block', id: nodeId });
    setOpenIssue(null);
    focusInspectorField(field);
  };
  return (
    <div className={`mb-issue-marker is-${level}${open ? ' is-open' : ''}`} onClick={stop} onPointerDown={stop}>
      <button
        type="button"
        className="mb-issue-dot"
        aria-expanded={open}
        aria-label={t(list.length === 1 ? '1 problem here' : '{n} problems here', { n: list.length })}
        title={list[0].message}
        onClick={() => setOpenIssue(open ? null : nodeId)}
      >
        {list.length > 1 ? list.length : '!'}
      </button>
      {open && (
        <div className="mb-issue-pop" ref={pop} role="dialog" aria-label={t('Problems')} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setOpenIssue(null))}>
          {list.map((i, k) => {
            const field = ISSUE_FIELD_LABELS[i.code];
            return (
              <div key={k} className={`mb-issue-pop-item is-${i.level}`}>
                <span className={`mb-issue-icon is-${i.level}`}>{icon(i.level)}</span>
                <div className="mb-issue-pop-body">
                  <span>{tx(i.text, i.message)}</span>
                  {!readOnly && (i.fix || field) && (
                    <div className="mb-issue-actions">
                      {i.fix && <button type="button" className="mb-btn mb-btn-primary" onClick={() => { applyIssueFix(i, update, select); setOpenIssue(null); }}>{tx(i.fix.labelText, i.fix.label)}</button>}
                      {field && <button type="button" className="mb-btn" onClick={() => focusField(field[0])}>{t(field[1])}</button>}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
