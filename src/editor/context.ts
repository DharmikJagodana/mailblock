import type { DataSchema, RenderData } from "../types/data";
import type { EmailDesign, RepeatSpec } from "../types/design";
import type { ComponentCatalog, SaveComponentRequest, ThemeCatalog } from "../types/library";
import type { Issue } from "../types/quality";
import type { CustomBlockContext } from "../types/render";
import type { ResolvedTheme } from "../types/theme";
import type { EditorCtx, SectionStrip } from '../types/internal';
import { createContext, useContext } from 'react';
import { ErrorText } from '../catalog';
export const EditorContext = createContext<EditorCtx | null>(null);

export function useEditor(): EditorCtx {
  const ctx = useContext(EditorContext);
  if (!ctx) throw new Error(ErrorText.outsideEditor());
  return ctx;
}

/** Repeat specs that wrap the current canvas node (group, repeated row), outermost first. */
export const WithinContext = createContext<RepeatSpec[]>([]);
export const useWithin = () => useContext(WithinContext);

/** Set by the dock on small screens; see SectionStrip. */
export const SectionStripContext = createContext<SectionStrip | null>(null);
