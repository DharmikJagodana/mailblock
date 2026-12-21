import type { ShortcutGroup } from "../types/editor";
import React, { useEffect, useRef } from 'react';
import { useIcon, useT } from './config';
import { EditorIcon } from '../types/enums';
import { onTop } from './floating';

const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
/** Key names that some keyboards print differently (Strg, Umschalt, Entf…). */
const KEY_LABELS: Record<string, string> = { Ctrl: 'Ctrl', Shift: 'Shift', Alt: 'Alt', Esc: 'Esc', Tab: 'Tab', Enter: 'Enter', Delete: 'Delete' };

/**
 * The editor's shortcuts. Each entry lists alternatives; each alternative is the keys pressed together.
 * `canSave` adds Save, which works when your app passes onSave.
 */
export function editorShortcuts(mac = isMac(), canSave = false): ShortcutGroup[] {
  const mod = mac ? '⌘' : 'Ctrl';
  const alt = mac ? '⌥' : 'Alt';
  return [
    {
      title: 'General',
      items: [
        ...(canSave ? [{ keys: [[mod, 'S']], label: 'Save' }] : []),
        { keys: [[mod, 'Z']], label: 'Undo' },
        { keys: [[mod, 'Shift', 'Z'], [mod, 'Y']], label: 'Redo' },
        { keys: [['/']], label: 'Search blocks' },
        { keys: [['?']], label: 'Show keyboard shortcuts' },
        { keys: [['Esc']], label: 'Close a panel, or select the next level up' },
      ],
    },
    {
      title: 'On the canvas',
      items: [
        { keys: [['Tab']], label: 'Go to the next block' },
        { keys: [['↑'], ['↓']], label: 'Go to the block above or below' },
        { keys: [['Enter']], label: 'Edit the selected block' },
        { keys: [['Esc']], label: 'Stop editing text' },
        { keys: [[alt, '↑'], [alt, '↓']], label: 'Move the selected block or row' },
        { keys: [['Delete']], label: 'Delete the selected block or row' },
      ],
    },
    {
      title: 'Copy and paste',
      items: [
        { keys: [[mod, 'C']], label: 'Copy the selected block or row' },
        { keys: [[mod, 'X']], label: 'Cut' },
        { keys: [[mod, 'V']], label: 'Paste below the selection' },
        { keys: [[mod, 'D']], label: 'Duplicate' },
      ],
    },
  ];
}

export function ShortcutsDialog({ onClose, canSave = false }: { onClose: () => void; /** List Ctrl+S (Save). */ canSave?: boolean }) {
  const t = useT();
  const icon = useIcon();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button')?.focus();
    return () => back?.focus?.({ preventScroll: true });
  }, []);
  return (
    <div className="mb-modal" ref={onTop} onClick={onClose}>
      <div
        ref={ref}
        className="mb-modal-panel mb-shortcuts"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mb-shortcuts-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') (e.stopPropagation(), onClose());
          if (e.key === 'Tab') e.preventDefault(); // one control: keep focus on Close
        }}
      >
        <div className="mb-modal-head">
          <h2 id="mb-shortcuts-title">{t('Keyboard shortcuts')}</h2>
          <button type="button" className="mb-icon-btn" onClick={onClose} aria-label={t('Close')}>{icon(EditorIcon.Close)}</button>
        </div>
        <div className="mb-modal-body mb-shortcuts-body">
          {editorShortcuts(undefined, canSave).map((g) => (
            <section key={g.title}>
              <h3>{t(g.title)}</h3>
              <dl>
                {g.items.map((it) => (
                  <div key={it.label} className="mb-shortcut">
                    <dt>{t(it.label)}</dt>
                    <dd>
                      {it.keys.map((combo, i) => (
                        <React.Fragment key={i}>
                          {i > 0 && <span className="mb-muted"> {t('or')} </span>}
                          {combo.map((k, j) => (
                            <React.Fragment key={j}>
                              {j > 0 && <span aria-hidden="true">+</span>}
                              <kbd>{KEY_LABELS[k] ? t(KEY_LABELS[k]) : k}</kbd>
                            </React.Fragment>
                          ))}
                        </React.Fragment>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
