import type { ComponentCatalog, CustomBlockContext, DataSchema, EmailDesign, Issue, RenderData, RepeatSpec, ResolvedTheme, SaveComponentRequest, ThemeCatalog } from '../types';
import type { EditorCtx } from '../types/internal';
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
