import 'server-only';
import { renderEmail } from '@mailblock/core/render/node';
import type { EmailDesign } from '@mailblock/core/schema';
import { serverCatalogs } from './store';

/**
 * Render every language version on the server, straight from the host's
 * store. This is what a send pipeline would run; the editor is not involved.
 */
export async function renderAllLanguages(design: EmailDesign) {
  const languages = [null, ...Object.keys(design.translations ?? {})];
  const html: Record<string, string> = {};
  const warnings: string[] = [];
  for (const language of languages) {
    const r = await renderEmail(design, { language, ...serverCatalogs });
    html[language ?? 'main'] = r.html;
    warnings.push(...r.warnings.map((w) => `${language ?? 'main'}: ${typeof w === 'string' ? w : JSON.stringify(w)}`));
    if (r.errors?.length) warnings.push(...r.errors.map((e) => `${language ?? 'main'} error: ${typeof e === 'string' ? e : JSON.stringify(e)}`));
  }
  return { html, warnings };
}
