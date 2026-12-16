/** Fills a new browser database with a few templates, shared parts and themes. */
import { DEFAULT_STARTERS } from '../../src/editor';
import { createDesign } from '../../src/schema/defaults';
import type { EmailDesign } from '../../src/schema/types';
import { seedDemoLibrary } from '../../playground/library';
import { withVersions } from '../../playground/versions';
import { dealSchema } from './shared';
import type { Library } from './store';

export const SEED_VERSION = '1';

export function starterDesign(starterId: string | null): EmailDesign {
  const d = createDesign();
  const s = DEFAULT_STARTERS.find((x) => x.id === starterId);
  if (s) {
    d.rows = s.rows({ schema: dealSchema, tokenPrefix: 'item' });
    d.meta = { ...(d.meta ?? {}), subject: s.name };
    d.body.preheader = s.description ?? '';
  }
  return d;
}

export async function seed(lib: Library) {
  if (lib.getMeta('seeded') === SEED_VERSION) return;
  // The quote email: data, a table, cards, a countdown, shared header and footer, a theme and three languages.
  const quote = await seedDemoLibrary(lib, 'quote', 'Quote with live data');
  await lib.createTemplateVersion('quote', withVersions(quote), { note: 'Added German, Arabic and Hebrew', createdBy: 'Demo' });
  lib.renameTemplate('quote', 'Quote with live data', 'Deal data, a line items table, a countdown and three languages.');
  for (const s of DEFAULT_STARTERS.filter((x) => x.id !== 'item-update')) {
    await lib.createTemplateVersion(s.id, starterDesign(s.id), { name: s.name, description: s.description, note: 'Created from a starter', createdBy: 'Demo' });
  }
  lib.setMeta('seeded', SEED_VERSION);
}
