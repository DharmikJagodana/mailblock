import type { EmailDesign } from "../types/design";
import type { RenderOptions, RenderResult } from "../types/render";

/**
 * renderEmailInBrowser, loaded on first use. The editor renders only for
 * preview, checks, history and export, so the renderer (and mjml-browser,
 * which it loads in turn) stays out of the editor's first load.
 */
export function renderEmailLazily(design: EmailDesign, opts: RenderOptions = {}): Promise<RenderResult> {
  return import('./browser').then((m) => m.renderEmailInBrowser(design, opts));
}
