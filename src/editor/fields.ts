import React, { useContext } from 'react';
import { useConfig } from './config';

/**
 * How one inspector field looks and behaves. Fields are named by their English
 * label, the same name `hiddenSections` and `data-mb-field` use.
 *
 * Set your own through `config.inspector.fields`; anything you leave out keeps
 * the built-in default from {@link DEFAULT_FIELDS}.
 */
export interface FieldOptions {
  /** Hide the field. */
  hidden?: boolean;
  /** Show another label (English, translated like the rest of the editor). */
  label?: string;
  /** Replace the hint under the field, or false for none. */
  hint?: string | false;
  /**
   * Lines a one-line text field shows before it scrolls. Above 1 the text wraps
   * instead of scrolling sideways; the value stays on one line.
   */
  rows?: number;
  /** Offer a large editor for the field (the expand button, or Ctrl/Cmd+Shift+E). */
  expandable?: boolean;
  /** A recommended length: the field counts characters and warns past it. */
  maxChars?: number;
  /** What the large editor shows next to the field. 'inbox' previews subject and preheader as an inbox list. */
  preview?: 'inbox';
}

/** The built-in field options. Subject and preheader get room to write and an inbox preview. */
export const DEFAULT_FIELDS: Readonly<Record<string, FieldOptions>> = {
  Subject: { rows: 2, expandable: true, maxChars: 60, preview: 'inbox' },
  Preheader: { rows: 2, expandable: true, maxChars: 100, preview: 'inbox' },
  'Alt text': { rows: 2, expandable: true },
};

/** The options of the field being rendered, with its English label. */
export interface ResolvedField extends FieldOptions {
  name: string;
}

export const FieldOptionsContext = React.createContext<ResolvedField | null>(null);

/** True inside the large field editor, so its own fields don't offer to expand again. */
export const InFieldDialogContext = React.createContext(false);

/** Merges a field's built-in options with the app's. */
export function resolveField(name: string, overrides?: Record<string, FieldOptions>): ResolvedField {
  return { name, ...DEFAULT_FIELDS[name], ...overrides?.[name] };
}

export function useFieldOptions(name: string): ResolvedField {
  const config = useConfig();
  return resolveField(name, config.inspector ? config.inspector.fields : undefined);
}

/** The options of the enclosing Field, if any. */
export const useCurrentField = () => useContext(FieldOptionsContext);

/**
 * Characters as a reader sees them: a merge tag counts as its sample value when
 * one is given, otherwise as its label.
 */
export function visibleLength(value: string, tagText: (tag: string) => string): number {
  let n = 0;
  let i = 0;
  while (i < value.length) {
    const open = value.indexOf('{{', i);
    if (open < 0) {
      n += [...value.slice(i)].length;
      break;
    }
    const close = value.indexOf('}}', open + 2);
    if (close < 0) {
      n += [...value.slice(i)].length;
      break;
    }
    n += [...value.slice(i, open)].length + [...tagText(value.slice(open + 2, close))].length;
    i = close + 2;
  }
  return n;
}
