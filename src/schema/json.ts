/**
 * JSON in and out of the editor's format. Your app stores the string (or the
 * object) wherever it likes; mailblocks never saves anything itself.
 */
import { normalizeDesign } from './normalize';
import type { EmailDesign } from './types';
import { validateDesign, type ValidationIssue } from './zod';

export interface ExportJsonOptions {
  /** Indent the JSON (default true). */
  pretty?: boolean;
}

/** The design as a JSON string, normalised to the current schema version. */
export function exportJson(design: EmailDesign, options: ExportJsonOptions = {}): string {
  const d = normalizeDesign(design).design;
  return options.pretty === false ? JSON.stringify(d) : JSON.stringify(d, null, 2);
}

export interface ImportJsonResult {
  design: EmailDesign;
  /** Things that were repaired or defaulted while reading (old versions, missing ids). */
  warnings: string[];
  /** Problems left after repair. Empty when the design is valid. */
  issues: ValidationIssue[];
}

/** Read a design from a JSON string or object. Never throws on bad shapes: it repairs what it can and reports the rest. */
export function importJson(input: string | unknown): ImportJsonResult {
  let raw: unknown = input;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input);
    } catch (e) {
      throw new SyntaxError(`Not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const { design, warnings } = normalizeDesign(raw);
  return { design, warnings, issues: validateDesign(design).issues };
}
