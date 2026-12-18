/** Browser entry: loads mjml-browser lazily (about 1 MB) the first time it is needed. */
import type { EmailDesign, MjmlCompiler, RenderEnv, RenderOptions, RenderResponse, RenderResult } from '../types';
import { renderWith } from './render';

let compiler: Promise<MjmlCompiler> | null = null;

export function loadBrowserCompiler(): Promise<MjmlCompiler> {
  if (!compiler) {
    compiler = import('mjml-browser').then((m: any) => (m.default ?? m) as MjmlCompiler);
  }
  return compiler;
}

export async function renderEmailInBrowser(design: EmailDesign, opts: RenderOptions = {}): Promise<RenderResult> {
  return renderWith(await loadBrowserCompiler(), design, opts);
}

import { renderRequestWith } from './request';
/** JSON in, HTML out, in the browser. */
export async function renderJsonInBrowser(request: unknown, env: RenderEnv = {}): Promise<RenderResponse> {
  return renderRequestWith(await loadBrowserCompiler(), request, env);
}
