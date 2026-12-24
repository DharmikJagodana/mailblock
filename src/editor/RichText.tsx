import type { RichTextProps } from '../types/internal';
import { focusIntent } from './focus';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { sanitizeRichText } from '../render/sanitize';
import { useEditor } from './context';
import { useIcon, useT } from './config';
import { MergeTagMenu } from './inputs';
import { EditorIcon } from '../types/enums';

const coarsePointer = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/** Where the pointer last went down, so editing can start at the clicked spot rather than the start. */
let lastPointer: { x: number; y: number; at: number } | null = null;
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', (e) => (lastPointer = { x: e.clientX, y: e.clientY, at: Date.now() }), true);
}

function placeCaretAtPointer(el: HTMLElement): void {
  const p = lastPointer;
  if (!p || Date.now() - p.at > 800) return;
  const r = el.getBoundingClientRect();
  if (p.x < r.left || p.x > r.right || p.y < r.top || p.y > r.bottom) return;
  const doc = el.ownerDocument as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };
  let range: Range | null = null;
  if (doc.caretPositionFromPoint) {
    const pos = doc.caretPositionFromPoint(p.x, p.y);
    if (pos) {
      range = doc.createRange();
      range.setStart(pos.offsetNode, pos.offset);
    }
  } else if (doc.caretRangeFromPoint) range = doc.caretRangeFromPoint(p.x, p.y);
  if (!range || !el.contains(range.startContainer)) return;
  range.collapse(true);
  const sel = doc.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

/**
 * Inline rich text editing on the canvas. Uses contentEditable and the
 * browser's editing commands; the stored HTML is sanitised on every change.
 */
export function RichText({ html, onChange, style, tag = 'div', inline }: RichTextProps) {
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
    // On a touch screen the first tap only selects, so the keyboard and the
    // formatting bar don't cover the email; tapping the text again edits it.
    else if (!coarsePointer()) {
      ref.current?.focus();
      if (ref.current) placeCaretAtPointer(ref.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A new heading level swaps the element; give the new one its text.
  const firstTag = useRef(true);
  useEffect(() => {
    if (firstTag.current) {
      firstTag.current = false;
      return;
    }
    if (ref.current) ref.current.innerHTML = last.current;
  }, [tag]);

  const emit = () => {
    if (!ref.current) return;
    const clean = sanitizeRichText(ref.current.innerHTML);
    // Leaving the text without changing it adds no undo step.
    if (clean === last.current) return;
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

function Toolbar({ target, onChange, inline }: { target: React.RefObject<HTMLElement | null>; onChange: () => void; inline?: boolean }) {
  const icon = useIcon();
  const t = useT();
  const { mergeTags, formatSlot } = useEditor();
  const [tagsOpen, setTagsOpen] = useState(false);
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
    const url = window.prompt(t('Link URL (https://…, mailto:…, or a merge tag)'));
    restoreSelection();
    if (url) document.execCommand('createLink', false, url);
    onChange();
  };
  const insertTag = (value: string) => {
    restoreSelection();
    document.execCommand('insertText', false, `{{${value}}}`);
    setTagsOpen(false);
    onChange();
  };

  const bar = (
    <div className="mb-rt-toolbar" onMouseDown={saveSelection}>
      {/* The buttons scroll sideways on narrow screens; the tag menu sits outside that scroller so it isn't cut off. */}
      <div className="mb-rt-toolbar-scroll">
        <button type="button" title={t('Bold')} aria-label={t('Bold')} onMouseDown={cmd('bold')}><b>B</b></button>
        <button type="button" title={t('Italic')} aria-label={t('Italic')} onMouseDown={cmd('italic')}><i>I</i></button>
        <button type="button" title={t('Underline')} aria-label={t('Underline')} onMouseDown={cmd('underline')}><u>U</u></button>
        <button type="button" title={t('Strikethrough')} aria-label={t('Strikethrough')} onMouseDown={cmd('strikeThrough')}><s>S</s></button>
        <button type="button" title={t('Link')} aria-label={t('Link')} onMouseDown={link}>{icon(EditorIcon.Link)}</button>
        {!inline && (
          <>
            <button type="button" title={t('Bulleted list')} aria-label={t('Bulleted list')} onMouseDown={cmd('insertUnorderedList')}>•≡</button>
            <button type="button" title={t('Numbered list')} aria-label={t('Numbered list')} onMouseDown={cmd('insertOrderedList')}>1≡</button>
          </>
        )}
        <button type="button" title={t('Clear formatting')} aria-label={t('Clear formatting')} onMouseDown={cmd('removeFormat')}>{icon(EditorIcon.ClearFormat)}</button>
        {mergeTags.length > 0 && (
          <button
            type="button"
            className="mb-tags-btn"
            title={t('Merge tags')}
            aria-label={t('Merge tags')}
            aria-expanded={tagsOpen}
            onMouseDown={(e) => {
              e.preventDefault();
              saveSelection();
              setTagsOpen(!tagsOpen);
            }}
          >
            {'{{ }}'} <span className="mb-tags-label">{t('Merge tags')}</span>
          </button>
        )}
      </div>
      {mergeTags.length > 0 && tagsOpen && (
        <MergeTagMenu
          tags={mergeTags}
          onPick={insertTag}
          onClose={() => {
            setTagsOpen(false);
            restoreSelection();
          }}
        />
      )}
    </div>
  );
  // Clicks in the bar are not clicks on the block it belongs to.
  return formatSlot ? createPortal(<div onClick={(e) => e.stopPropagation()}>{bar}</div>, formatSlot) : bar;
}
