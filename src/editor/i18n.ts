/**
 * The editor's own language: which translation its buttons, panels and hints
 * use, and which way it reads (left to right or right to left).
 *
 * Translations are plain objects keyed by the English text, one per language:
 *   { "Undo": "تراجع", "{n} columns": "{n} أعمدة" }
 * Built-in ones load on demand; pass your own with config.locales, or
 * override single strings with config.messages. Lookups fall back from the
 * full locale to its language to English (de-CH → de → en), using i18next.
 */
import type { EditorMessages } from '../types';
import i18next, { type i18n as I18n } from 'i18next';
import { Direction } from '../types/enums';

/** Translations that ship with the editor, loaded only when used. */
export const BUILT_IN_LOCALES: Record<string, () => Promise<{ default: EditorMessages }>> = {
  ar: () => import('./locales/ar'),
  de: () => import('./locales/de'),
  es: () => import('./locales/es'),
  fr: () => import('./locales/fr'),
  he: () => import('./locales/he'),
};

/** Languages written right to left. */
const RTL = new Set(['ar', 'arc', 'ckb', 'dv', 'fa', 'he', 'iw', 'ks', 'ku', 'ps', 'sd', 'ug', 'ur', 'yi']);

export const baseLanguage = (locale: string) => locale.split(/[-_]/)[0].toLowerCase();

/** "ar-AE" → "rtl". Uses Intl.Locale text info where the runtime has it. */
export function localeDirection(locale: string | undefined | null): Direction {
  if (!locale) return Direction.Ltr;
  try {
    const L = new Intl.Locale(locale) as Intl.Locale & { textInfo?: { direction?: string }; getTextInfo?: () => { direction?: string } };
    const dir = L.getTextInfo?.().direction ?? L.textInfo?.direction;
    if (dir === 'rtl' || dir === 'ltr') return dir;
  } catch {
    /* not a valid tag: fall through */
  }
  return RTL.has(baseLanguage(locale)) ? Direction.Rtl : Direction.Ltr;
}

/**
 * The reader's own language for the editor: the first of the browser's
 * languages (navigator.languages) that the editor has a translation for,
 * built in or in `extra` (your config.locales). English counts as one.
 * The full tag is kept ("de-AT"), so panels write dates and numbers the
 * Austrian way. "en" outside a browser or when none fits.
 */
export function browserLocale(extra: string[] = [], languages?: readonly string[]): string {
  const list = languages ?? (typeof navigator !== 'undefined' ? (navigator.languages?.length ? navigator.languages : [navigator.language]) : []);
  const have = new Set(['en', ...Object.keys(BUILT_IN_LOCALES), ...extra].map((x) => x.toLowerCase()));
  for (const tag of list) {
    if (!tag) continue;
    if (have.has(tag.toLowerCase()) || have.has(baseLanguage(tag))) {
      try {
        return Intl.getCanonicalLocales(tag)[0];
      } catch {
        return baseLanguage(tag);
      }
    }
  }
  return 'en';
}

/** The built-in translation for a locale: the exact one, else its language's. */
/** Old codes some systems still send (older Android and Java report Hebrew as "iw"). */
const LEGACY_CODES: Record<string, string> = { iw: 'he', in: 'id', ji: 'yi' };

export function builtInFor(locale: string): string | null {
  const want = locale.toLowerCase();
  const base = baseLanguage(locale);
  const lang = LEGACY_CODES[base] ?? base;
  const keys = Object.keys(BUILT_IN_LOCALES);
  return keys.find((k) => k.toLowerCase() === want) ?? keys.find((k) => k.toLowerCase() === lang) ?? null;
}

/** Load the built-in translation for a locale (resolves to null when there is none). */
export async function loadBuiltInLocale(locale: string): Promise<{ locale: string; messages: EditorMessages } | null> {
  const key = builtInFor(locale);
  if (!key) return null;
  const mod = await BUILT_IN_LOCALES[key]();
  return { locale: key, messages: mod.default };
}

/**
 * An i18next instance for the editor, separate from any i18next your app
 * uses. Keys are the English text, so no key or namespace separators, and
 * placeholders ({n}) are filled by the editor, not by i18next.
 */
export function createEditorI18n(locale: string, locales: Record<string, EditorMessages> = {}): I18n {
  const inst = i18next.createInstance();
  inst.init({
    lng: locale || 'en',
    fallbackLng: 'en',
    load: 'all',
    keySeparator: false,
    nsSeparator: false,
    returnEmptyString: false,
    returnNull: false,
    initAsync: false,
    showSupportNotice: false,
    resources: Object.fromEntries(Object.entries(locales).map(([lng, msgs]) => [lng, { translation: msgs }])),
    interpolation: { escapeValue: false },
  } as Parameters<I18n['init']>[0]);
  return inst;
}
