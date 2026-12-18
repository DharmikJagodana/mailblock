/** Language versions of an email. */

import type { ContentField } from './api';
import type { Direction, TranslationState } from './enums';
import type { Text } from './text';

export interface TranslationField extends ContentField {
  /** The default-language value (same as `value`). */
  source: unknown;
  /** The translation, or undefined. */
  text: unknown;
  state: TranslationState;
}

export interface TranslationStatus {
  language: string;
  name?: string;
  fields: TranslationField[];
  total: number;
  done: number;
  missing: number;
  outdated: number;
}

export interface LanguageSummary {
  code: string;
  name?: string;
  isDefault: boolean;
  direction: Direction;
  total: number;
  done: number;
  missing: number;
  outdated: number;
}

/** A file for a translator or translation service: each field's source and the current translation. */
export interface TranslationFile {
  format: 'mailblock-translation';
  version: 1;
  sourceLanguage: string;
  language: string;
  fields: { key: string; where: string; whereText?: Text; hint: string; maxLength?: number; source: unknown; text: unknown; state: TranslationState }[];
}
