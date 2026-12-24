import type { TagFilter } from "../types/data";
import type { MergeTag, Translate } from "../types/editor";
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { EditorContext } from './context';
import { useIcon, useT, useUiLocale } from './config';
import { displayNames, languageCodes, languageName, localeCodes, localeName } from './langCodes';
import { timeZones, validLocale } from '../data/dates';
import { mergeTagRe, parseFilters, stringifyFilters } from '../data/filters';
import { filtersLabel, kindOfType, TagFormatPanel } from './formats';
import { Field, FieldLabelContext } from './controls';
import { InFieldDialogContext, useCurrentField, visibleLength } from './fields';
import { FieldDialog, InboxEditor, useTagText } from './FieldDialog';
import { EditorIcon, FormatKind } from '../types/enums';
import { useFloating } from './floating';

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
  const pop = useFloating<HTMLDivElement>();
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
    <div className="mb-tags-menu mb-tagpick" ref={pop} onMouseDown={(e) => e.preventDefault()}>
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

/** "item.due | date: \"long\"" → { path: "item.due", filters: [...] } */
function splitTag(inner: string): { path: string; filters: TagFilter[] } {
  const bar = inner.indexOf('|');
  return bar < 0 ? { path: inner.trim(), filters: [] } : { path: inner.slice(0, bar).trim(), filters: parseFilters(inner.slice(bar)) };
}

function chip(doc: Document, inner: string, labels: Map<string, string>, t: Translate, editable = false) {
  const { path, filters } = splitTag(inner);
  const label = labels.get(path);
  const s = doc.createElement('span');
  s.className = `mb-tagchip${label ? '' : ' is-unknown'}${filters.length ? ' has-format' : ''}`;
  s.contentEditable = 'false';
  s.dataset.tag = `${path}${stringifyFilters(filters)}`;
  const fmt = filtersLabel(filters, t);
  s.textContent = (label ?? path) + (fmt ? ` · ${fmt}` : '');
  const code = `{{${s.dataset.tag}}}`;
  s.title = editable ? t('{tag} (click to change its format)', { tag: code }) : code;
  if (editable) {
    s.setAttribute('role', 'button');
    s.tabIndex = -1;
  }
  return s;
}

function paint(el: HTMLElement, value: string, labels: Map<string, string>, t: Translate, editable = false) {
  el.textContent = '';
  let last = 0;
  for (const m of value.matchAll(mergeTagRe())) {
    if (m.index! > last) el.append(value.slice(last, m.index));
    el.append(chip(el.ownerDocument, `${m[1]}${m[2] ?? ''}`, labels, t, editable));
    last = m.index! + m[0].length;
  }
  if (last < value.length) el.append(value.slice(last));
  // A caret can't sit before or after a chip at the very edge of the field, so End or Home
  // and typing would go nowhere. An empty-looking character gives it a place; read() drops it.
  if (editable && el.lastChild instanceof HTMLElement) el.append('\u200b');
  if (editable && el.firstChild instanceof HTMLElement) el.prepend('\u200b');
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
  rows: rowsProp,
  maxChars: maxProp,
  expandable: expandProp,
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
  /** Lines shown before scrolling; above 1 a one-line value wraps. Default: the field's options. */
  rows?: number;
  /** Recommended length; shows a character count. Default: the field's options. */
  maxChars?: number;
  /** Offer the large editor. Default: the field's options. */
  expandable?: boolean;
}) {
  const t = useT();
  const icon = useIcon();
  const ctx = React.useContext(EditorContext);
  const fieldLabel = React.useContext(FieldLabelContext);
  const field = useCurrentField();
  const inDialog = React.useContext(InFieldDialogContext);
  const tagText = useTagText();
  const [expanded, setExpanded] = useState(false);
  const tags = given ?? ctx?.mergeTags ?? [];
  const labels = useMemo(() => new Map(tags.map((m) => [m.value, m.label])), [tags]);
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);
  const saved = useRef<Range | null>(null);
  const [menu, setMenu] = useState<null | { mode: 'button' } | { mode: 'typed'; query: string }>(null);
  const editable = !!onChange && !readOnly;
  const str = value ?? '';
  const rows = rowsProp ?? (inDialog ? Math.max(3, field?.rows ?? 1) : field?.rows) ?? 1;
  const wrap = !multiline && rows > 1;
  const maxChars = maxProp ?? field?.maxChars;
  const canExpand = editable && !inDialog && (expandProp ?? field?.expandable ?? false);
  const count = maxChars ? visibleLength(str, tagText) : 0;

  // Repaint only when the value changed from outside, so the caret stays put while typing.
  useLayoutEffect(() => {
    if (ref.current && str !== last.current) {
      paint(ref.current, str, labels, t, editable);
      last.current = str;
    }
  }, [str, labels]);
  // Labels changed (tags loaded later): repaint chips.
  useLayoutEffect(() => {
    if (ref.current && document.activeElement !== ref.current) paint(ref.current, last.current ?? str, labels, t, editable);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labels, t]);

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
    const c = chip(document, tag, labels, t, true);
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
    // Dates and numbers: offer their formats right away.
    const k = kindOfType(tags.find((m) => m.value === splitTag(tag).path)?.type);
    if (k === FormatKind.Date || k === 'number') setFormatting(c);
  };

  // The chip whose format is being changed, by position: the field repaints its chips on blur.
  const [formatAt, setFormatAt] = useState<null | { index: number; tag: string }>(null);
  const setFormatting = (c: HTMLElement | null) => {
    if (!c || !ref.current) return setFormatAt(null);
    const index = Array.from(ref.current.querySelectorAll('.mb-tagchip')).indexOf(c);
    setFormatAt(index < 0 ? null : { index, tag: c.dataset.tag ?? '' });
  };
  const applyFormat = (filters: TagFilter[]) => {
    const at = formatAt;
    setFormatAt(null);
    const c = at && ref.current ? ref.current.querySelectorAll<HTMLElement>('.mb-tagchip')[at.index] : null;
    if (!c || !ref.current) return;
    const { path } = splitTag(c.dataset.tag ?? '');
    c.replaceWith(chip(document, `${path}${stringifyFilters(filters)}`, labels, t, true));
    const v = read(ref.current, multiline).replace(/\u200b/g, '');
    last.current = v;
    onChange?.(v);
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
    <div className={`mb-tagfield-wrap${multiline ? ' is-multiline' : ''}${canExpand ? ' has-expand' : ''}`} style={wrap ? ({ '--mb-field-rows': rows } as React.CSSProperties) : undefined}>
      <div
        ref={ref}
        className={`mb-input mb-tagfield${multiline ? ' is-multiline' : ''}${wrap ? ' is-wrap' : ''}${readOnly || !onChange ? ' is-readonly' : ''}`}
        contentEditable={editable}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline={multiline}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabel ? undefined : fieldLabel}
        aria-readonly={!editable}
        data-placeholder={placeholder ? t(placeholder) : undefined}
        lang={lang}
        // The content's own direction, not the interface's: English with {{tags}} reads left to right in an Arabic editor.
        dir="auto"
        tabIndex={0}
        spellCheck
        onInput={onInput}
        onBlur={() => {
          emit();
          // Turn hand-typed {{tags}} into chips once the field is left.
          if (ref.current) paint(ref.current, last.current ?? str, labels, t, editable);
          // Show the start of a long value again, not wherever the caret left it.
          if (ref.current && !multiline) (ref.current.scrollLeft = 0), (ref.current.scrollTop = 0);
          setTimeout(() => setMenu((m) => (m?.mode === 'typed' ? null : m)), 0);
        }}
        onKeyUp={saveRange}
        onMouseUp={saveRange}
        onMouseDown={(e) => {
          // A chip opens its format panel (on mouse down: the field may repaint its chips once it takes focus).
          const c = (e.target as HTMLElement).closest<HTMLElement>('.mb-tagchip');
          if (c && editable && e.button === 0 && ref.current?.contains(c)) {
            e.preventDefault();
            setMenu(null);
            setFormatting(c);
          }
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (canExpand && e.shiftKey && (e.ctrlKey || e.metaKey) && e.code === 'KeyE') {
            e.preventDefault();
            emit();
            setExpanded(true);
            return;
          }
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
      {editable && (tags.length > 0 || canExpand) && (
        <div className="mb-tagfield-actions">
          {canExpand && (
            <button
              type="button"
              className="mb-tagfield-expand"
              title={t('Open large editor ({keys})', { keys: 'Ctrl+Shift+E' })}
              aria-label={t('Open large editor')}
              aria-haspopup="dialog"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => (emit(), setExpanded(true))}
            >
              {icon(EditorIcon.Fullscreen)}
            </button>
          )}
          {tags.length > 0 && (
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
        </div>
      )}
      {maxChars ? (
        <span className={`mb-tagfield-count${count > maxChars ? ' is-over' : ''}`} aria-live="polite">
          {count > maxChars ? t('{n} over the {max} that most inboxes show', { n: count - maxChars, max: maxChars }) : `${count} / ${maxChars}`}
        </span>
      ) : null}
      {expanded && (
        <FieldDialog
          title={field?.preview === 'inbox' ? 'Subject and preheader' : (field?.label ?? field?.name ?? 'Text')}
          anchor={ref.current}
          initial={field?.name ? `[data-mb-field="${field.name}"] [contenteditable=true]` : '[contenteditable=true]'}
          className={field?.preview === 'inbox' ? 'is-inbox' : undefined}
          onClose={() => (setExpanded(false), setTimeout(() => ref.current?.focus(), 0))}
        >
          {field?.preview === 'inbox' ? (
            <InboxEditor />
          ) : (
            <Field label={field?.name ?? 'Text'}>
              <MergeTagInput value={str} onChange={onChange} placeholder={placeholder} multiline={multiline} tags={given} lang={lang} rows={Math.max(6, rows)} maxChars={maxChars} />
            </Field>
          )}
        </FieldDialog>
      )}
      {formatAt && (
        <>
          <div className="mb-tagpick-backdrop" onMouseDown={() => setFormatAt(null)} />
          <TagFormatPanel
            key={`${formatAt.index}:${formatAt.tag}`}
            label={labels.get(splitTag(formatAt.tag).path) ?? splitTag(formatAt.tag).path}
            type={tags.find((m) => m.value === splitTag(formatAt.tag).path)?.type}
            filters={splitTag(formatAt.tag).filters}
            onApply={applyFormat}
            onClose={() => setFormatAt(null)}
          />
        </>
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
/* Searchable pickers: language, locale, time zone, currency           */
/* ------------------------------------------------------------------ */

/**
 * A searchable field over a list of codes: type a name or a code, pick from
 * the list, or keep a typed value that `accept` allows.
 */
export function ComboInput({
  value,
  onChange,
  options,
  display,
  accept,
  onEnter,
  exclude = [],
  placeholder,
  ariaLabel,
  listLabel,
  matchAnywhere = false,
  max = 150,
}: {
  value: string;
  onChange: (code: string) => void;
  /** [code, name] pairs. */
  options: [string, string][];
  /** Text shown for the current value when the field isn't being edited. */
  display?: (code: string) => string;
  /** A typed value that isn't listed: return the code to keep, or null. */
  accept?: (typed: string) => string | null;
  /** Enter pressed with the list closed (e.g. to add the language). */
  onEnter?: () => void;
  exclude?: string[];
  placeholder?: string;
  ariaLabel?: string;
  listLabel: string;
  /** Match the search anywhere in the code ("dubai" finds Asia/Dubai), not only at its start. */
  matchAnywhere?: boolean;
  max?: number;
}) {
  const t = useT();
  const fieldLabel = React.useContext(FieldLabelContext);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const floatingList = useFloating(listRef);
  const ex = new Set(exclude.map((c) => c.toLowerCase()));
  const q = (text ?? '').trim().toLowerCase();
  const shown = useMemo(
    () =>
      options
        .filter(([c, n]) => {
          if (ex.has(c.toLowerCase())) return false;
          if (!q) return true;
          const lc = c.toLowerCase();
          return (matchAnywhere ? lc.replace(/_/g, ' ').includes(q) : lc.startsWith(q)) || n.toLowerCase().includes(q);
        })
        .slice(0, max),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [options, q, exclude.join(','), matchAnywhere, max]
  );
  const show = display ?? ((c: string) => {
    const n = options.find(([x]) => x === c)?.[1];
    return n && n !== c ? `${n} (${c})` : c;
  });
  const shownValue = text ?? (value ? show(value) : '');
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const pick = (code: string) => {
    onChange(code);
    setText(null);
    setOpen(false);
  };
  const commitTyped = () => {
    if (text === null) return;
    const exact = options.find(([c, n]) => c.toLowerCase() === q || n.toLowerCase() === q);
    const typed = text.trim();
    if (exact) onChange(exact[0]);
    else if (!typed) onChange('');
    else {
      const ok = accept?.(typed);
      if (ok) onChange(ok);
    }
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
        <div className="mb-combo-list" role="listbox" id={listId} ref={floatingList} aria-label={t(listLabel)} onMouseDown={(e) => e.preventDefault()}>
          {shown.map(([c, n], i) => (
            <div
              key={c}
              id={`${listId}-${i}`}
              data-i={i}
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

const BCP47 = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i;

/** A searchable language field (content language, language versions). */
export function LanguageInput(props: {
  value: string;
  onChange: (code: string) => void;
  onEnter?: () => void;
  exclude?: string[];
  placeholder?: string;
  ariaLabel?: string;
}) {
  const t = useT();
  const { locale } = useUiLocale();
  const options = useMemo(() => languageCodes(locale), [locale]);
  return (
    <ComboInput
      {...props}
      options={options}
      listLabel={t('Languages')}
      display={(v) => `${languageName(v, undefined, locale)}${languageName(v, undefined, locale) !== v ? ` (${v})` : ''}`}
      accept={(x) => (BCP47.test(x) ? x : null)}
    />
  );
}

/** A searchable locale field (language plus region) for date and number formats. */
export function LocaleInput(props: { value: string; onChange: (code: string) => void; placeholder?: string; ariaLabel?: string }) {
  const t = useT();
  const { locale } = useUiLocale();
  const options = useMemo(() => localeCodes(locale), [locale]);
  return (
    <ComboInput
      {...props}
      options={options}
      listLabel={t('Locales')}
      display={(v) => `${localeName(v, locale)} (${v})`}
      accept={(x) => (BCP47.test(x) && validLocale(x) ? x : null)}
    />
  );
}

/** A searchable IANA time zone field. */
export function TimeZoneInput(props: { value: string; onChange: (tz: string) => void; placeholder?: string; ariaLabel?: string }) {
  const t = useT();
  const options = useMemo(() => timeZones().map((z) => [z, zoneLabel(z)] as [string, string]), []);
  return <ComboInput {...props} options={options} listLabel={t('Time zones')} display={(v) => v.replace(/_/g, ' ')} matchAnywhere max={600} accept={(x) => (validZone(x) ? x : null)} />;
}

/** A searchable currency field (ISO 4217 codes). */
export function CurrencyInput(props: { value: string; onChange: (code: string) => void; placeholder?: string; ariaLabel?: string }) {
  const t = useT();
  const { locale } = useUiLocale();
  const options = useMemo(() => currencyCodes(locale), [locale]);
  return <ComboInput {...props} options={options} listLabel={t('Currencies')} accept={(x) => (/^[a-z]{3}$/i.test(x) ? x.toUpperCase() : null)} />;
}

function zoneLabel(z: string): string {
  try {
    const off = new Intl.DateTimeFormat('en-US', { timeZone: z, timeZoneName: 'shortOffset' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value;
    return `${z.split('/').pop()!.replace(/_/g, ' ')}${off ? ` · ${off}` : ''}`;
  } catch {
    return z;
  }
}

function validZone(z: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: z });
    return true;
  } catch {
    return false;
  }
}

const COMMON_CURRENCIES = ['USD', 'EUR', 'GBP', 'AED', 'SAR', 'INR', 'JPY', 'CNY', 'CAD', 'AUD', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'BRL', 'MXN', 'ZAR', 'SGD', 'HKD', 'KRW', 'TRY', 'EGP', 'QAR', 'KWD'];
const currencyLists = new Map<string, [string, string][]>();
function currencyCodes(uiLocale: string): [string, string][] {
  if (currencyLists.has(uiLocale)) return currencyLists.get(uiLocale)!;
  const sv = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
  let codes = COMMON_CURRENCIES;
  try {
    if (sv) codes = [...COMMON_CURRENCIES, ...sv('currency').filter((c) => !COMMON_CURRENCIES.includes(c))];
  } catch {
    /* older runtimes */
  }
  const names = displayNames(uiLocale, 'currency');
  const list = codes.map((c) => [c, names?.of(c) ?? c] as [string, string]);
  currencyLists.set(uiLocale, list);
  return list;
}

const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

/**
 * A date and time: the browser's picker for plain values (2026-12-31T18:00),
 * a merge tag field when the value is a tag, and a text field for anything
 * else (an offset or seconds the picker can't show), each with a way back.
 */
export function DateTimeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useT();
  const fieldLabel = React.useContext(FieldLabelContext);
  const v = value ?? '';
  const back = (
    <button type="button" className="mb-btn mb-btn-ghost mb-btn-start" onClick={() => onChange('')}>
      {t('Pick a date instead')}
    </button>
  );
  if (v.includes('{{')) {
    return (
      <div className="mb-stack">
        <MergeTagInput value={v} onChange={onChange} expandable={false} />
        {back}
      </div>
    );
  }
  if (v && !LOCAL_DATE_TIME.test(v)) {
    return (
      <div className="mb-stack">
        <input className="mb-input" dir="ltr" value={v} aria-labelledby={fieldLabel} onChange={(e) => onChange(e.target.value)} />
        {back}
      </div>
    );
  }
  return <input type="datetime-local" className="mb-input" dir="ltr" value={v} aria-labelledby={fieldLabel} onChange={(e) => onChange(e.target.value)} />;
}
