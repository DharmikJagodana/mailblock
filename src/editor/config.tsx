/**
 * Editor configuration: text, icons, which blocks and panels show, and slots for
 * your own UI. Pass it as <EmailEditor config={...}>. Everything is optional;
 * the defaults are the English editor with every block and panel.
 *
 * Text is keyed by its English wording ("gettext" style), so a translation is a
 * plain object: { 'Undo': 'Rückgängig', 'Move up': 'Nach oben' }. Placeholders
 * look like {name}: 'Row {n}'.
 */
import type { BlockType, EditorConfig, FieldOptions, IconName, StarterTemplate, Text, Translate } from '../types';
import type { ResolvedConfig } from '../types/internal';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { SVG_ICONS } from './design/icons';
import type { i18n as I18n } from 'i18next';
import { baseLanguage, browserLocale, builtInFor, createEditorI18n, loadBuiltInLocale, localeDirection } from './i18n';
import { fillTemplate } from '../text';
import { Direction } from '../types/enums';

export const DEFAULT_ICONS: Record<IconName, React.ReactNode> = SVG_ICONS;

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

export const DEFAULT_RESOLVED_CONFIG: ResolvedConfig = { t: createTranslator(null), icon: (n) => DEFAULT_ICONS[n], config: {}, locale: 'en', dir: Direction.Ltr };

export const ConfigContext = createContext<ResolvedConfig>(DEFAULT_RESOLVED_CONFIG);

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

/**
 * The config with its interface language worked out: config.locale, or
 * (without one, or "auto") the browser's languages, following them when they
 * change. The built-in translation for that language loads on demand.
 */
export function useResolvedConfig(config: EditorConfig | undefined): ResolvedConfig {
  const extra = config?.locales;
  const auto = !config?.locale || config.locale === 'auto';
  const [browserLang, setBrowserLang] = useState(() => browserLocale(Object.keys(extra ?? {})));
  useEffect(() => {
    if (!auto || typeof window === 'undefined') return;
    const update = () => setBrowserLang(browserLocale(Object.keys(extra ?? {})));
    update();
    window.addEventListener('languagechange', update);
    return () => window.removeEventListener('languagechange', update);
  }, [auto, extra]);
  const uiLocale = auto ? browserLang : config!.locale!;
  const [loaded, setLoaded] = useState<Record<string, Record<string, string>>>({});
  useEffect(() => {
    let live = true;
    if (baseLanguage(uiLocale) === 'en' && !builtInFor(uiLocale)) {
      setLoaded({});
      return;
    }
    loadBuiltInLocale(uiLocale)
      .then((r) => live && setLoaded(r ? { [r.locale]: r.messages } : {}))
      .catch(() => live && setLoaded({}));
    return () => {
      live = false;
    };
  }, [uiLocale]);
  return useMemo(() => resolveConfig({ ...config, locale: uiLocale }, loaded), [config, uiLocale, loaded]);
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
