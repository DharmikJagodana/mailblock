import type { EmailDesign, ExportJsonOptions, ImportJsonResult, ValidationIssue } from "../types/design";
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
  // normalizeDesign makes something usable out of anything; say what it had to throw away,
  // so a server can't mistake garbage for an empty email.
  const shape: ValidationIssue[] = [];
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== 'object' || Array.isArray(r) || (r.rows === undefined && r.body === undefined)) shape.push({ path: 'design', message: ErrorText.notADesign() });
  else {
    if (r.rows !== undefined && !Array.isArray(r.rows)) shape.push({ path: 'design.rows', message: ErrorText.partNotUsable('rows', 'a list') });
    if (r.body !== undefined && (typeof r.body !== 'object' || r.body === null || Array.isArray(r.body))) shape.push({ path: 'design.body', message: ErrorText.partNotUsable('body', 'an object') });
  }
  return { design, warnings, issues: [...shape, ...validateDesign(design).issues] };
}
