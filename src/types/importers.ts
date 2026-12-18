/** Importers from other editors. */

import type { EmailDesign } from './design';

export interface UnlayerImportResult {
  design: EmailDesign;
  warnings: string[];
  stats: { rows: number; blocks: number; converted: number; fallback: number };
}
