/**
 * Richer inputs: a text field that shows merge tags as chips, a searchable
 * merge tag picker, and a searchable language picker.
 */
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { EditorContext, type MergeTag } from './context';
import { useT } from './config';
import { LANG_CODES, languageName } from './langCodes';
import { FieldLabelContext } from './controls';

const TAG = /\{\{\s*([a-zA-Z_][\w.\-]*)\s*\}\}/g;

/* ------------------------------------------------------------------ */
/* Merge tag picker                                                    */
/* ------------------------------------------------------------------ */

/** A searchable, grouped list of merge tags. Arrow keys move, Enter picks, Escape closes. */
export function MergeTagMenu({
  tags,
  onPick,
  onClose,
  query: controlledQuery,
  autoFocus = true,
}: {
  tags: MergeTag[];
  onPick: (value: string) => void;
  onClose: () => void;
  /** When set, the search box is hidden and this text filters the list (used for {{ autocomplete). */
  query?: string;
  autoFocus?: boolean;
}) {
  const t = useT();
  const [own, setOwn] = useState('');
  const q = (controlledQuery ?? own).trim().toLowerCase();
  const shown = useMemo(() => tags.filter((m) => !q || `${m.label} ${m.value}`.toLowerCase().includes(q)), [tags, q]);
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const onKey = (e: React.KeyboardEvent | KeyboardEvent) => {
    if (e.key === 'ArrowDown') (e.preventDefault(), setActive((a) => Math.min(a + 1, shown.length - 1)));
    else if (e.key === 'ArrowUp') (e.preventDefault(), setActive((a) => Math.max(a - 1, 0)));
    else if (e.key === 'Enter' || (e.key === 'Tab' && controlledQuery !== undefined)) {
      if (shown[active]) (e.preventDefault(), onPick(shown[active].value));
    } else if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation(), onClose());
    else return false;
    return true;
  };
  // In autocomplete mode the text field keeps focus, so listen on the document.
  const keyRef = useRef(onKey);
  keyRef.current = onKey;
  useEffect(() => {
    if (controlledQuery === undefined) return;
    const h = (e: KeyboardEvent) => keyRef.current(e);
    document.addEventListener('keydown', h, true);
    return () => document.removeEventListener('keydown', h, true);
  }, [controlledQuery === undefined]);

  const groups = Array.from(new Set(shown.map((m) => m.group ?? t('Merge tags'))));
  let i = -1;
  return (
    <div className="mb-tags-menu mb-tagpick" onMouseDown={(e) => e.preventDefault()}>
      {controlledQuery === undefined && (
        <input
          className="mb-input"
          autoFocus={autoFocus}
          placeholder={t('Search merge tags')}
          value={own}
          onChange={(e) => setOwn(e.target.value)}
          onKeyDown={(e) => onKey(e)}
          onMouseDown={(e) => e.stopPropagation()}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
          aria-label={t('Search merge tags')}
        />
      )}
      <div className="mb-tags-list" id={listId} role="listbox" ref={listRef} aria-label={t('Merge tags')}>
        {groups.map((g) => (
          <div key={g} role="group" aria-label={g}>
            <div className="mb-tags-group">{g}</div>
            {shown
              .filter((m) => (m.group ?? t('Merge tags')) === g)
              .map((m) => {
                i++;
                const idx = i;
                return (
                  <div
                    key={m.value}
                    id={`${listId}-${idx}`}
                    data-i={idx}
                    role="option"
                    aria-selected={idx === active}
                    className={`mb-tagpick-item${idx === active ? ' is-active' : ''}`}
                    onMouseEnter={() => setActive(idx)}
                    onClick={() => onPick(m.value)}
                  >
                    <span>{m.label}</span>
                    <code>{m.value}</code>
                  </div>
                );
              })}
          </div>
        ))}
        {!shown.length && <div className="mb-muted mb-tagpick-empty">{t('No matches')}</div>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Merge tag text field                                                */
/* ------------------------------------------------------------------ */

function chip(doc: Document, tag: string, label: string | undefined) {
  const s = doc.createElement('span');
  s.className = `mb-tagchip${label ? '' : ' is-unknown'}`;
  s.contentEditable = 'false';
  s.dataset.tag = tag;
  s.textContent = label ?? tag;
  s.title = `{{${tag}}}`;
  return s;
}

function paint(el: HTMLElement, value: string, labels: Map<string, string>) {
  el.textContent = '';
  let last = 0;
  for (const m of value.matchAll(TAG)) {
    if (m.index! > last) el.append(value.slice(last, m.index));
    el.append(chip(el.ownerDocument, m[1], labels.get(m[1])));
    last = m.index! + m[0].length;
  }
  if (last < value.length) el.append(value.slice(last));
}

function read(el: HTMLElement, multiline: boolean): string {
  let out = '';
  const walk = (n: Node) => {
    if (n.nodeType === 3) out += n.textContent ?? '';
    else if (n instanceof HTMLElement) {
      if (n.dataset.tag) out += `{{${n.dataset.tag}}}`;
      else if (n.tagName === 'BR') out += '\n';
      else {
        const block = n.tagName === 'DIV' || n.tagName === 'P';
        if (block && out && !out.endsWith('\n')) out += '\n';
        n.childNodes.forEach(walk);
      }
    }
  };
  el.childNodes.forEach(walk);
  out = out.replace(/\u00a0/g, ' ').replace(/\u200b/g, '');
  if (!multiline) out = out.replace(/\n+/g, ' ');
  else out = out.replace(/\n$/, '');
  return out;
}

/** Text right before the caret, inside the field. */
function textBeforeCaret(el: HTMLElement): string {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !el.contains(sel.anchorNode)) return '';
  const r = sel.getRangeAt(0);
  if (r.startContainer.nodeType !== 3) return '';
  return (r.startContainer.textContent ?? '').slice(0, r.startOffset);
}

/**
 * A text field for values that can hold merge tags. Tags show as named chips
 * (unknown ones in amber), the { } button opens a searchable picker, and
 * typing {{ suggests tags as you type. The stored value stays plain text with
 * {{tags}}.
 */
export function MergeTagInput({
  value,
  onChange,
  placeholder,
  multiline = false,
  readOnly,
  ariaLabel,
  tags: given,
  lang,
}: {
  value: string;
  onChange?: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  readOnly?: boolean;
  ariaLabel?: string;
  /** Defaults to the editor's merge tags. */
  tags?: MergeTag[];
  lang?: string;
}) {
  const t = useT();
  const ctx = React.useContext(EditorContext);
  const fieldLabel = React.useContext(FieldLabelContext);
  const tags = given ?? ctx?.mergeTags ?? [];
  const labels = useMemo(() => new Map(tags.map((m) => [m.value, m.label])), [tags]);
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);
  const saved = useRef<Range | null>(null);
  const [menu, setMenu] = useState<null | { mode: 'button' } | { mode: 'typed'; query: string }>(null);
  const editable = !!onChange && !readOnly;
  const str = value ?? '';

  // Repaint only when the value changed from outside, so the caret stays put while typing.
  useLayoutEffect(() => {
    if (ref.current && str !== last.current) {
      paint(ref.current, str, labels);
      last.current = str;
    }
  }, [str, labels]);
  // Labels changed (tags loaded later): repaint chips.
  useLayoutEffect(() => {
    if (ref.current && document.activeElement !== ref.current) paint(ref.current, last.current ?? str, labels);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labels]);

  const emit = () => {
    if (!ref.current || !onChange) return;
    const v = read(ref.current, multiline);
    last.current = v;
    if (v !== str) onChange(v);
  };

  const saveRange = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && ref.current?.contains(sel.anchorNode)) saved.current = sel.getRangeAt(0).cloneRange();
  };

  const insert = (tag: string, eraseTyped = 0) => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection()!;
    let r = saved.current && el.contains(saved.current.startContainer) ? saved.current : null;
    if (!r) {
      r = document.createRange();
      r.selectNodeContents(el);
      r.collapse(false);
    }
    sel.removeAllRanges();
    sel.addRange(r);
    if (eraseTyped && r.startContainer.nodeType === 3) {
      const start = Math.max(0, r.startOffset - eraseTyped);
      r.setStart(r.startContainer, start);
    }
    r.deleteContents();
    const c = chip(document, tag, labels.get(tag));
    r.insertNode(c);
    // Put the caret after the chip, with a text node so typing continues normally.
    const after = document.createTextNode(c.nextSibling ? '' : '\u200b');
    c.after(after);
    const nr = document.createRange();
    nr.setStart(after, after.length);
    nr.collapse(true);
    sel.removeAllRanges();
    sel.addRange(nr);
    saveRange();
    const v = read(el, multiline).replace(/\u200b/g, '');
    last.current = v;
    onChange?.(v);
    setMenu(null);
  };

  const onInput = () => {
    emit();
    if (!tags.length || !ref.current) return;
    const before = textBeforeCaret(ref.current);
    const m = /\{\{\s*([\w.\-]*)$/.exec(before);
    if (m) {
      saveRange();
      setMenu({ mode: 'typed', query: m[1] });
    } else if (menu?.mode === 'typed') setMenu(null);
  };

  const typedLen = menu?.mode === 'typed' ? (/\{\{\s*[\w.\-]*$/.exec(ref.current ? textBeforeCaret(ref.current) : '')?.[0].length ?? 0) : 0;

  return (
    <div className={`mb-tagfield-wrap${multiline ? ' is-multiline' : ''}`}>
      <div
        ref={ref}
        className={`mb-input mb-tagfield${multiline ? ' is-multiline' : ''}${readOnly || !onChange ? ' is-readonly' : ''}`}
        contentEditable={editable}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline={multiline}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabel ? undefined : fieldLabel}
        aria-readonly={!editable}
        data-placeholder={placeholder ? t(placeholder) : undefined}
        lang={lang}
        tabIndex={0}
        spellCheck
        onInput={onInput}
        onBlur={() => {
          emit();
          // Turn hand-typed {{tags}} into chips once the field is left.
          if (ref.current) paint(ref.current, last.current ?? str, labels);
          setTimeout(() => setMenu((m) => (m?.mode === 'typed' ? null : m)), 0);
        }}
        onKeyUp={saveRange}
        onMouseUp={saveRange}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (menu?.mode === 'typed' && ['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)) return;
          if (e.key === 'Enter' && !multiline) e.preventDefault();
          else if (e.key === 'Enter' && multiline) {
            e.preventDefault();
            document.execCommand('insertLineBreak');
          }
        }}
        onPaste={(e) => {
          e.preventDefault();
          const text = e.clipboardData.getData('text/plain');
          document.execCommand('insertText', false, multiline ? text : text.replace(/\s*\n+\s*/g, ' '));
        }}
      />
      {editable && tags.length > 0 && (
        <button
          type="button"
          className="mb-tagfield-btn"
          title={t('Insert merge tag')}
          aria-label={t('Insert merge tag')}
          aria-haspopup="listbox"
          aria-expanded={menu?.mode === 'button'}
          onMouseDown={(e) => (e.preventDefault(), saveRange())}
          onClick={() => setMenu(menu?.mode === 'button' ? null : { mode: 'button' })}
        >
          {'{ }'}
        </button>
      )}
      {menu && (
        <>
          {menu.mode === 'button' && <div className="mb-tagpick-backdrop" onMouseDown={() => setMenu(null)} />}
          <MergeTagMenu
            tags={tags}
            query={menu.mode === 'typed' ? menu.query : undefined}
            onPick={(v) => insert(v, menu.mode === 'typed' ? typedLen : 0)}
            onClose={() => {
              setMenu(null);
              ref.current?.focus();
            }}
          />
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Language picker                                                     */
/* ------------------------------------------------------------------ */

/**
 * A searchable language field: type a name or a code, pick from the list, or
 * keep any valid code that is not listed.
 */
export function LanguageInput({
  value,
  onChange,
  onEnter,
  exclude = [],
  placeholder,
  ariaLabel,
}: {
  value: string;
  onChange: (code: string) => void;
  /** Enter pressed with the list closed (e.g. to add the language). */
  onEnter?: () => void;
  exclude?: string[];
  placeholder?: string;
  ariaLabel?: string;
}) {
  const t = useT();
  const fieldLabel = React.useContext(FieldLabelContext);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const listId = useId();
  const ex = new Set(exclude.map((c) => c.toLowerCase()));
  const q = (text ?? '').trim().toLowerCase();
  const shown = LANG_CODES.filter(([c, n]) => !ex.has(c.toLowerCase()) && (!q || c.toLowerCase().startsWith(q) || n.toLowerCase().includes(q)));
  const shownValue = text ?? (value ? `${languageName(value)}${languageName(value) !== value ? ` (${value})` : ''}` : '');

  const pick = (code: string) => {
    onChange(code);
    setText(null);
    setOpen(false);
  };
  const commitTyped = () => {
    if (text === null) return;
    const exact = LANG_CODES.find(([c, n]) => c.toLowerCase() === q || n.toLowerCase() === q);
    if (exact) onChange(exact[0]);
    else if (/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(text.trim())) onChange(text.trim());
    else if (!text.trim()) onChange('');
    setText(null);
  };

  return (
    <div className="mb-combo">
      <input
        className="mb-input"
        role="combobox"
        aria-expanded={open && shown.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[active] ? `${listId}-${active}` : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabel ? undefined : fieldLabel}
        placeholder={placeholder}
        value={shownValue}
        onFocus={(e) => {
          setText(value ?? '');
          setOpen(true);
          setActive(0);
          requestAnimationFrame(() => e.target.select());
        }}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onBlur={() => {
          commitTyped();
          setOpen(false);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'ArrowDown') (e.preventDefault(), setOpen(true), setActive((a) => Math.min(a + 1, shown.length - 1)));
          else if (e.key === 'ArrowUp') (e.preventDefault(), setActive((a) => Math.max(a - 1, 0)));
          else if (e.key === 'Escape') (setOpen(false), setText(null));
          else if (e.key === 'Enter') {
            e.preventDefault();
            if (open && q && shown[active]) pick(shown[active][0]);
            else {
              commitTyped();
              setOpen(false);
              onEnter?.();
            }
          }
        }}
      />
      {open && shown.length > 0 && (
        <div className="mb-combo-list" role="listbox" id={listId} aria-label={t('Languages')} onMouseDown={(e) => e.preventDefault()}>
          {shown.map(([c, n], i) => (
            <div
              key={c}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={`mb-combo-item${i === active ? ' is-active' : ''}${c === value ? ' is-current' : ''}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(c)}
            >
              <span>{n}</span>
              <code>{c}</code>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
