import type { FieldOptions } from "../types/editor";
import type { ResolvedField } from '../types/internal';
import React, { useContext } from 'react';
import { useConfig } from './config';
/** The built-in field options. Subject and preheader get room to write and an inbox preview. */
export const DEFAULT_FIELDS: Readonly<Record<string, FieldOptions>> = {
  Subject: { rows: 2, expandable: true, maxChars: 60, preview: 'inbox' },
  Preheader: { rows: 2, expandable: true, maxChars: 100, preview: 'inbox' },
  'Alt text': { rows: 2, expandable: true },
};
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
