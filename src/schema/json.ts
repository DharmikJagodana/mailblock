/**
 * JSON in and out of the editor's format. Your app stores the string (or the
 * object) wherever it likes; mailblocks never saves anything itself.
 */
import type { EmailDesign, ExportJsonOptions, ImportJsonResult, ValidationIssue } from '../types';
import { normalizeDesign } from './normalize';
import { validateDesign } from './zod';
import { ErrorText } from '../catalog';

/** The design as a JSON string, normalised to the current schema version. */
export function exportJson(design: EmailDesign, options: ExportJsonOptions = {}): string {
  const d = normalizeDesign(design).design;
  return options.pretty === false ? JSON.stringify(d) : JSON.stringify(d, null, 2);
}

/** Read a design from a JSON string or object. Never throws on bad shapes: it repairs what it can and reports the rest. */
export function importJson(input: string | unknown): ImportJsonResult {
  let raw: unknown = input;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input);
    } catch (e) {
      throw new SyntaxError(ErrorText.notJson(e instanceof Error ? e.message : String(e)));
    }
  }
  const { design, warnings } = normalizeDesign(raw);
  return { design, warnings, issues: validateDesign(design).issues };
}
