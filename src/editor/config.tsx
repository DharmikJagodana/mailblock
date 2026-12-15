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
  /** Translations, keyed by the English text. */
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

export function createTranslator(config?: Pick<EditorConfig, 'messages' | 'translate'> | null): Translate {
  const messages = config?.messages;
  const fn = config?.translate;
  return (text, vars) => {
    let out = messages?.[text] ?? fn?.(text) ?? text;
    if (vars) for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v));
    return out;
  };
}

export interface ResolvedConfig {
  t: Translate;
  icon: (name: IconName) => React.ReactNode;
  config: EditorConfig;
}

const identity: ResolvedConfig = { t: createTranslator(null), icon: (n) => DEFAULT_ICONS[n], config: {} };

export const ConfigContext = createContext<ResolvedConfig>(identity);

export function resolveConfig(config: EditorConfig = {}): ResolvedConfig {
  const icons = { ...DEFAULT_ICONS, ...(config.icons ?? {}) };
  return { t: createTranslator(config), icon: (n) => icons[n], config };
}

/** The translator for the current editor (English outside an editor). */
export const useT = (): Translate => useContext(ConfigContext).t;
export const useIcon = () => useContext(ConfigContext).icon;
export const useConfig = () => useContext(ConfigContext).config;

/** Translates its text child: <T>Undo</T>, or <T vars={{ n: 2 }}>{'{n} columns'}</T>. */
export function T({ children, vars }: { children: string; vars?: Record<string, string | number> }) {
  return <>{useT()(children, vars)}</>;
}
