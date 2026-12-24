import type { RenderData } from "../types/data";
import type { MergeTag } from "../types/editor";
import React, { useContext, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { EditorContext } from './context';
import { useIcon, useT, useUiLocale } from './config';
import { useDialogFocus } from './dialog';
import { Field } from './controls';
import { MergeTagInput } from './inputs';
import { InFieldDialogContext } from './fields';
import { setSubject, updateBody } from '../schema/ops';
import { rootScope, replaceTokensText } from '../data/scope';
import { EditorIcon } from '../types/enums';
import { onTop } from './floating';

/**
 * The text a reader sees for a value with merge tags: sample values when the
 * editor shows sample data, otherwise each tag's label in brackets.
 */
export function previewText(value: string, tags: MergeTag[], data: RenderData | null | undefined): string {
  const filled = data ? replaceTokensText(value, rootScope(data)) : value;
  const labels = new Map(tags.map((m) => [m.value, m.label]));
  let out = '';
  let i = 0;
  while (i < filled.length) {
    const open = filled.indexOf('{{', i);
    const close = open < 0 ? -1 : filled.indexOf('}}', open + 2);
    if (open < 0 || close < 0) {
      out += filled.slice(i);
      break;
    }
    const inner = filled.slice(open + 2, close);
    const bar = inner.indexOf('|');
    const path = (bar < 0 ? inner : inner.slice(0, bar)).trim();
    out += `${filled.slice(i, open)}[${labels.get(path) ?? path}]`;
    i = close + 2;
  }
  return out;
}

/** How long one merge tag reads, for character counts. */
export function useTagText(): (tag: string) => string {
  const ctx = useContext(EditorContext);
  const tags = ctx?.mergeTags;
  const data = ctx?.data;
  return useMemo(() => (tag: string) => previewText(`{{${tag}}}`, tags ?? [], data), [tags, data]);
}

/**
 * A large editor for one field, over the whole editor. Esc or the backdrop
 * closes it; edits apply as you type, like the field itself.
 */
export function FieldDialog({ title, anchor, onClose, initial, children, className }: { title: string; anchor: HTMLElement | null; onClose: () => void; initial?: string; children: React.ReactNode; className?: string }) {
  const t = useT();
  const icon = useIcon();
  const { dir, locale } = useUiLocale();
  const dialog = useDialogFocus<HTMLDivElement>(initial);
  const root = (anchor?.closest('.mb-editor') as HTMLElement | null) ?? document.body;
  return createPortal(
    <div
      ref={onTop}
      className="mb-modal mb-scope mb-field-modal"
      dir={dir}
      lang={locale}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      // The dialog sits inside a field's <label> in React: keep its clicks and keys to itself.
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      // Fields stop their own key events, so Esc is caught on the way down. An open tag menu closes first.
      onKeyDownCapture={(e) => {
        if (e.key !== 'Escape' || e.currentTarget.querySelector('.mb-tagpick, .mb-tagpick-backdrop')) return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
    >
      <div className={`mb-modal-panel mb-field-dialog${className ? ` ${className}` : ''}`} role="dialog" aria-modal="true" aria-label={t(title)} ref={dialog.ref} onKeyDown={dialog.onKeyDown}>
        <div className="mb-modal-head">
          <h2>{t(title)}</h2>
          <button type="button" className="mb-btn mb-modal-close" onClick={onClose}>
            {icon(EditorIcon.Close)} {t('Done')}
          </button>
        </div>
        <InFieldDialogContext.Provider value={true}>
          <div className="mb-field-dialog-body">{children}</div>
        </InFieldDialogContext.Provider>
      </div>
    </div>,
    root,
  );
}

/** Subject and preheader together, with how an inbox shows them. */
export function InboxEditor() {
  const ctx = useContext(EditorContext);
  if (!ctx) return null;
  const { design, update } = ctx;
  const preheader = design.body.preheader ?? '';
  const subject = design.meta?.subject ?? '';
  return (
    <div className="mb-inbox-editor">
      <div className="mb-inbox-fields">
        <Field label="Subject" hint="Type {{ or use the merge tag button to add one.">
          <MergeTagInput value={subject} readOnly={ctx.readOnly} onChange={ctx.readOnly ? undefined : (v) => update((d) => setSubject(d, v), 'subject')} placeholder="What the inbox shows first" />
        </Field>
        <Field label="Preheader" hint="Preview text shown after the subject in the inbox">
          <MergeTagInput value={preheader} readOnly={ctx.readOnly} onChange={ctx.readOnly ? undefined : (v) => update((d) => updateBody(d, { preheader: v }), 'body-pre')} />
        </Field>
      </div>
      <InboxPreview subject={subject} preheader={preheader} />
    </div>
  );
}

/** A desktop inbox row and a phone inbox row with this subject and preheader. */
export function InboxPreview({ subject, preheader }: { subject: string; preheader: string }) {
  const t = useT();
  const ctx = useContext(EditorContext);
  const tags = ctx?.mergeTags ?? [];
  const s = previewText(subject, tags, ctx?.data) || t('(no subject)');
  const p = previewText(preheader, tags, ctx?.data);
  const sender = t('Sender');
  const shown = (text: string, empty: string) => (text ? text : <em className="mb-inbox-empty">{empty}</em>);
  const noPreheader = t('The first text of the email');
  return (
    <section className="mb-inbox-preview" aria-label={t('Inbox preview')}>
      <h3>{t('Desktop inbox')}</h3>
      <div className="mb-inbox-row is-desktop" dir="auto">
        <span className="mb-inbox-from">{sender}</span>
        <span className="mb-inbox-line">
          <strong>{s}</strong>
          <span className="mb-inbox-pre"> – {shown(p, noPreheader)}</span>
        </span>
        <span className="mb-inbox-time">9:41</span>
      </div>
      <h3>{t('Phone inbox')}</h3>
      <div className="mb-inbox-row is-phone" dir="auto">
        <div className="mb-inbox-top">
          <span className="mb-inbox-from">{sender}</span>
          <span className="mb-inbox-time">9:41</span>
        </div>
        <strong className="mb-inbox-subject">{s}</strong>
        <span className="mb-inbox-pre">{shown(p, noPreheader)}</span>
      </div>
      <p className="mb-hint">{t('Inboxes cut the subject at about 60 characters on desktop and about 35 on phones. Put what matters first.')}</p>
    </section>
  );
}
