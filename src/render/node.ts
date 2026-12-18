/** Server entry: render with the Node MJML compiler. */
import type { EmailDesign, RenderEnv, RenderOptions, RenderResponse, RenderResult } from '../types';
import mjml2html from 'mjml';
import { renderWith } from './render';

export function renderEmail(design: EmailDesign, opts: RenderOptions = {}): Promise<RenderResult> {
  return renderWith(mjml2html as any, design, opts);
}

import { renderRequestWith } from './request';
/** JSON in, HTML out (see RenderRequestSchema). */
export function renderJson(request: unknown, env: RenderEnv = {}): Promise<RenderResponse> {
  return renderRequestWith(mjml2html as any, request, env);
}
