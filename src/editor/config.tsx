/**
 * Editor configuration: text, icons, which blocks and panels show, and slots for
 * your own UI. Pass it as <EmailEditor config={...}>. Everything is optional;
 * the defaults are the English editor with every block and panel.
 *
 * Text is keyed by its English wording ("gettext" style), so a translation is a
 * plain object: { 'Undo': 'Rückgängig', 'Move up': 'Nach oben' }. Placeholders
 * look like {name}: 'Row {n}'.
 */
import React, { createContext, useContext } from 'react';
import type { BlockType } from '../schema/types';
import { SVG_ICONS } from './design/icons';
import type { i18n as I18n } from 'i18next';
import { createEditorI18n, localeDirection } from './i18n';
import { fillTemplate, type Text } from '../text';
import type { StarterTemplate } from './Starter';

export type IconName =
  | BlockType
  | 'undo' | 'redo' | 'desktop' | 'mobile' | 'customWidth' | 'check' | 'preview'
  | 'drag' | 'moveUp' | 'moveDown' | 'duplicate' | 'delete' | 'saveRow' | 'lock' | 'linked'
  | 'group' | 'expand' | 'collapse' | 'data'
  | 'blocks' | 'settings' | 'close' | 'error' | 'warning' | 'info'
  | 'keyboard' | 'history' | 'search' | 'globe' | 'dataContract' | 'more' | 'chevronDown' | 'sampleData';

export const DEFAULT_ICONS: Record<IconName, React.ReactNode> = SVG_ICONS;

export type SidebarTab = 'blocks' | 'rows' | 'layers';

export interface EditorSlots {
  /** Above or below the left sidebar's tabs and content. */
  sidebarTop?: React.ReactNode;
  sidebarBottom?: React.ReactNode;
  /** Above or below the inspector's sections. */
  inspectorTop?: React.ReactNode;
  inspectorBottom?: React.ReactNode;
  /** Left side of the top bar, before undo and redo. */
  toolbarStart?: React.ReactNode;
  /** Shown on an empty canvas instead of the default hint. */
  emptyCanvas?: React.ReactNode;
}

export interface EditorConfig {
  /**
   * Language of the editor's own interface, a BCP 47 tag ("ar-AE", "de",
   * "fr-CA"). Picks the built-in translation (falling back from region to
   * language to English), the reading direction and how dates and numbers
   * in panels are written. Default "en".
   */
  locale?: string;
  /** Reading direction of the interface. Default: the locale's own (Arabic, Hebrew, Persian and Urdu read right to left). */
  dir?: 'ltr' | 'rtl';
  /** More translations, by locale: { "pt-BR": { Undo: "Desfazer", ... } }. Keys are the English text (see EDITOR_MESSAGES). */
  locales?: Record<string, Record<string, string>>;
  /** Single strings that win over every translation, keyed by the English text. */
  messages?: Record<string, string>;
  /** Or translate on the fly (return undefined to keep the English). */
  translate?: (text: string) => string | undefined;
  /** Replace any icon with your own (an SVG component, an icon font glyph, a string). */
  icons?: Partial<Record<IconName, React.ReactNode>>;
  /**
   * Which blocks the palette offers, in order. Built-in types by name, your own as
   * "custom:<kind>". Default: all of them. Blocks already in a design still render.
   */
  blocks?: (BlockType | `custom:${string}`)[];
  /** Left sidebar: false hides it; tabs picks and orders the tabs. */
  sidebar?: false | { tabs?: SidebarTab[]; defaultTab?: SidebarTab };
  /** Right inspector: false hides it; hiddenSections hides sections by their English title. */
  inspector?: false | { hiddenSections?: string[] };
  /** Your own UI in fixed places. */
  slots?: EditorSlots;
  /**
   * Layouts an empty email offers to start from. Default: Announcement,
   * Newsletter and (with a data schema) Item update. false shows only the
   * drag hint. slots.emptyCanvas replaces the whole screen.
   */
  starters?: StarterTemplate[] | false;
}

export type Translate = (text: string, vars?: Record<string, string | number>) => string;

export function createTranslator(config?: Pick<EditorConfig, 'messages' | 'translate'> | null, i18n?: I18n | null): Translate {
  const messages = config?.messages;
  const fn = config?.translate;
  return (text, vars) => {
    const count = typeof vars?.n === 'number' ? vars.n : typeof vars?.count === 'number' ? vars.count : undefined;
    let out =
      messages?.[text] ??
      fn?.(text) ??
      (i18n ? (i18n.t(text, { defaultValue: text, skipInterpolation: true, ...(count !== undefined ? { count } : {}) }) as string) : text);
    return fillTemplate(out, vars);
  };
}

export interface ResolvedConfig {
  t: Translate;
  icon: (name: IconName) => React.ReactNode;
  config: EditorConfig;
  /** Interface locale and direction. */
  locale: string;
  dir: 'ltr' | 'rtl';
}

const identity: ResolvedConfig = { t: createTranslator(null), icon: (n) => DEFAULT_ICONS[n], config: {}, locale: 'en', dir: 'ltr' };

export const ConfigContext = createContext<ResolvedConfig>(identity);

/**
 * Resolve the config. `loaded` holds translations loaded on demand (the
 * built-in one for the locale); config.locales and config.messages win over it.
 */
export function resolveConfig(config: EditorConfig = {}, loaded: Record<string, Record<string, string>> = {}): ResolvedConfig {
  const icons = { ...DEFAULT_ICONS, ...(config.icons ?? {}) };
  const locale = config.locale || 'en';
  const locales: Record<string, Record<string, string>> = { ...loaded };
  for (const [k, v] of Object.entries(config.locales ?? {})) locales[k] = { ...(locales[k] ?? {}), ...v };
  const i18n = Object.keys(locales).length ? createEditorI18n(locale, locales) : null;
  return { t: createTranslator(config, i18n), icon: (n) => icons[n], config, locale, dir: config.dir ?? localeDirection(locale) };
}

/** The interface locale and direction of the current editor. */
export const useUiLocale = () => {
  const c = useContext(ConfigContext);
  return { locale: c.locale, dir: c.dir };
};

/** The translator for the current editor (English outside an editor). */
export const useT = (): Translate => useContext(ConfigContext).t;

/** Translate a Text from the core (check results, data problems): its template, then each value that is a Text itself. */
export function translateText(t: Translate, x: Text): string {
  const vars: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(x.params ?? {})) vars[k] = typeof v === 'object' ? translateText(t, v) : v;
  return t(x.key, vars);
}

/** tx(issue.text, issue.message): the translated Text, or the plain fallback when there is none. */
export const useTx = () => {
  const t = useT();
  return (x: Text | undefined | null, fallback = ''): string => (x ? translateText(t, x) : fallback);
};
export const useIcon = () => useContext(ConfigContext).icon;
export const useConfig = () => useContext(ConfigContext).config;

/** Translates its text child: <T>Undo</T>, or <T vars={{ n: 2 }}>{'{n} columns'}</T>. */
export function T({ children, vars }: { children: string; vars?: Record<string, string | number> }) {
  return <>{useT()(children, vars)}</>;
}
