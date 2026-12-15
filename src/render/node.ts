/** Server entry: render with the Node MJML compiler. */
import mjml2html from 'mjml';
import type { EmailDesign } from '../schema/types';
import { renderWith, RenderOptions, RenderResult } from './render';

export function renderEmail(design: EmailDesign, opts: RenderOptions = {}): Promise<RenderResult> {
  return renderWith(mjml2html as any, design, opts);
}

import { renderRequestWith, RenderEnv, RenderResponse } from './request';
/** JSON in, HTML out (see RenderRequestSchema). */
export function renderJson(request: unknown, env: RenderEnv = {}): Promise<RenderResponse> {
  return renderRequestWith(mjml2html as any, request, env);
}
