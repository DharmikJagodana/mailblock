import { focusIntent } from './focus';
import React, { useEffect, useRef, useState } from 'react';
import { sanitizeRichText } from '../render/sanitize';
import { useEditor } from './context';
import { useIcon, useT } from './config';

interface Props {
  html: string;
  onChange: (html: string) => void;
  style?: React.CSSProperties;
  tag?: 'div' | 'h1' | 'h2' | 'h3' | 'h4';
  /** Headings are one line: no lists. */
  inline?: boolean;
}

/**
 * Inline rich text editing on the canvas. Uses contentEditable and the
 * browser's editing commands; the stored HTML is sanitised on every change.
 */
export function RichText({ html, onChange, style, tag = 'div', inline }: Props) {
  const ref = useRef<HTMLElement>(null);
  const last = useRef(html);

  useEffect(() => {
    // Only overwrite the DOM when the value changed from outside (undo, inspector).
    if (ref.current && html !== last.current) {
      ref.current.innerHTML = html;
      last.current = html;
    }
  }, [html]);

  useEffect(() => {
    if (ref.current) ref.current.innerHTML = html;
    // Selected with the keyboard: wait for Enter before editing.
    if (focusIntent.keyboard) focusIntent.keyboard = false;
    else ref.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const emit = () => {
    if (!ref.current) return;
    const clean = sanitizeRichText(ref.current.innerHTML);
    last.current = clean;
    onChange(clean);
  };

  const Tag = tag as any;
  return (
    <div className="mb-richtext">
      <Toolbar target={ref} onChange={emit} inline={inline} />
      <Tag
        ref={ref}
        className="mb-editable"
        contentEditable
        suppressContentEditableWarning
        style={style}
        onInput={emit}
        onBlur={emit}
        onPaste={(e: React.ClipboardEvent) => {
          // Clean paste: keep text and line breaks only.
          e.preventDefault();
          const text = e.clipboardData.getData('text/plain');
          document.execCommand('insertText', false, text);
        }}
        onKeyDown={(e: React.KeyboardEvent) => {
          e.stopPropagation();
          // Escape leaves the text and returns focus to its block.
          if (e.key === 'Escape') {
            emit();
            (ref.current?.closest('.mb-block') as HTMLElement | null)?.focus();
          }
        }}
      />
    </div>
  );
}

function Toolbar({ target, onChange, inline }: { target: React.RefObject<HTMLElement>; onChange: () => void; inline?: boolean }) {
  const t = useT();
  const { mergeTags } = useEditor();
  const [tagsOpen, setTagsOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const savedRange = useRef<Range | null>(null);

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && target.current?.contains(sel.anchorNode)) savedRange.current = sel.getRangeAt(0).cloneRange();
  };
  const restoreSelection = () => {
    target.current?.focus();
    const sel = window.getSelection();
    if (savedRange.current && sel) {
      sel.removeAllRanges();
      sel.addRange(savedRange.current);
    }
  };
  const cmd = (name: string, value?: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    restoreSelection();
    document.execCommand(name, false, value);
    onChange();
  };
  const link = (e: React.MouseEvent) => {
    e.preventDefault();
    saveSelection();
    const url = window.prompt('Link URL (https://…, mailto:…, or a merge tag)');
    restoreSelection();
    if (url) document.execCommand('createLink', false, url);
    onChange();
  };
  const insertTag = (value: string) => {
    restoreSelection();
    document.execCommand('insertText', false, `{{${value}}}`);
    setTagsOpen(false);
    setFilter('');
    onChange();
  };

  const shown = mergeTags.filter((t) => !filter || `${t.label} ${t.value}`.toLowerCase().includes(filter.toLowerCase()));
  const groups = Array.from(new Set(shown.map((t) => t.group ?? 'Merge tags')));

  return (
    <div className="mb-rt-toolbar" onMouseDown={saveSelection}>
      <button type="button" title={t('Bold')} onMouseDown={cmd('bold')}><b>B</b></button>
      <button type="button" title={t('Italic')} onMouseDown={cmd('italic')}><i>I</i></button>
      <button type="button" title={t('Underline')} onMouseDown={cmd('underline')}><u>U</u></button>
      <button type="button" title={t('Strikethrough')} onMouseDown={cmd('strikeThrough')}><s>S</s></button>
      <button type="button" title={t('Link')} onMouseDown={link}>🔗</button>
      {!inline && (
        <>
          <button type="button" title={t('Bulleted list')} onMouseDown={cmd('insertUnorderedList')}>•≡</button>
          <button type="button" title={t('Numbered list')} onMouseDown={cmd('insertOrderedList')}>1≡</button>
        </>
      )}
      <button type="button" title={t('Clear formatting')} onMouseDown={cmd('removeFormat')}>⌫</button>
      {mergeTags.length > 0 && (
        <div className="mb-tags">
          <button
            type="button"
            className="mb-tags-btn"
            onMouseDown={(e) => {
              e.preventDefault();
              saveSelection();
              setTagsOpen(!tagsOpen);
            }}
          >
            {'{{ }}'} Merge tags
          </button>
          {tagsOpen && (
            <div className="mb-tags-menu" onMouseDown={(e) => e.stopPropagation()}>
              <input className="mb-input" autoFocus placeholder={t('Search')} value={filter} onChange={(e) => setFilter(e.target.value)} />
              <div className="mb-tags-list">
                {groups.map((g) => (
                  <div key={g}>
                    <div className="mb-tags-group">{g}</div>
                    {shown
                      .filter((t) => (t.group ?? 'Merge tags') === g)
                      .map((t) => (
                        <button type="button" key={t.value} onMouseDown={(e) => (e.preventDefault(), insertTag(t.value))}>
                          <span>{t.label}</span>
                          <code>{`{{${t.value}}}`}</code>
                        </button>
                      ))}
                  </div>
                ))}
                {!shown.length && <div className="mb-muted">{t('No matches')}</div>}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
