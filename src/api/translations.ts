/**
 * Several language versions of one email. The layout, style and data stay
 * shared; each extra language holds its own words, links and images, keyed by
 * the same content keys as getContent / setContent ("email.subject",
 * "<blockId>.html"...). Every translation remembers the source text it was
 * made from, so a later change to the source marks it outdated.
 *
 * The default language is body.lang (or "en"). Render a language with
 * renderEmail(design, { language: 'de' }) or localizeDesign(design, 'de').
 */
import type { Text } from '../text';
import type { EmailDesign, LanguageVersion } from '../schema/types';
import { contentFields, setContent, type ContentField } from './content';
import { MailblocksError } from './functions';

/** Content kinds that differ per language (custom block values and timer end times stay shared). */
const TRANSLATABLE: ContentField['kind'][] = ['text', 'richText', 'url', 'imageUrl', 'list', 'table'];

const RTL = new Set(['ar', 'he', 'fa', 'ur', 'yi', 'ps', 'ckb', 'dv', 'sd', 'ug']);
/** True for languages written right to left (Arabic, Hebrew, Persian, Urdu...). */
export const isRtlLanguage = (code: string) => RTL.has(code.trim().toLowerCase().split(/[-_]/)[0]);

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');
/** Text with every tag removed (repeated until none is left), for checks and labels; never used as HTML. */
export function textOnly(html: string): string {
  let out = html;
  for (let prev = ''; prev !== out; ) {
    prev = out;
    out = out.replace(/<[^<>]*>/g, '');
  }
  return out.replace(/[<>]/g, '');
}
const empty = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && !textOnly(v).trim()) || (Array.isArray(v) && !v.length);
const LANG = /^[a-zA-Z]{2,3}([-_][a-zA-Z0-9]{2,8})*$/;

export function defaultLanguage(design: EmailDesign): string {
  return design.body.lang?.trim() || 'en';
}

/** The fields a translator fills: every content field except custom values and dates. */
export function translatableFields(design: EmailDesign): ContentField[] {
  return contentFields(design).filter((f) => TRANSLATABLE.includes(f.kind) && !(f.kind === 'url' && /^\s*\{\{[^}]+\}\}\s*$/.test(String(f.value ?? ''))));
}

export type TranslationState = 'missing' | 'outdated' | 'done';

export interface TranslationField extends ContentField {
  /** The default-language value (same as `value`). */
  source: unknown;
  /** The translation, or undefined. */
  text: unknown;
  state: TranslationState;
}

export interface TranslationStatus {
  language: string;
  name?: string;
  fields: TranslationField[];
  total: number;
  done: number;
  missing: number;
  outdated: number;
}

export interface LanguageSummary {
  code: string;
  name?: string;
  isDefault: boolean;
  direction: 'ltr' | 'rtl';
  total: number;
  done: number;
  missing: number;
  outdated: number;
}

/** Status of one language: each field's source, translation and whether it's missing or outdated. */
export function translationStatus(design: EmailDesign, language: string): TranslationStatus {
  const v = design.translations?.[language];
  if (!v) throw new MailblocksError('not_found', `No "${language}" version. Add it with add_language.`);
  const fields = translatableFields(design).map((f): TranslationField => {
    const t = v.content[f.key];
    // Empty source needs no translation (an unused link, say).
    const state: TranslationState = empty(f.value) ? 'done' : !t || empty(t.text) ? 'missing' : same(t.source, f.value) ? 'done' : 'outdated';
    return { ...f, source: f.value, text: t?.text, state };
  });
  const count = (s: TranslationState) => fields.filter((f) => f.state === s && !empty(f.source)).length;
  const total = fields.filter((f) => !empty(f.source)).length;
  return { language, name: v.name, fields, total, done: count('done'), missing: count('missing'), outdated: count('outdated') };
}

/** Every language of the design, default first, with progress. */
export function listLanguages(design: EmailDesign): LanguageSummary[] {
  const def = defaultLanguage(design);
  const total = translatableFields(design).filter((f) => !empty(f.value)).length;
  const out: LanguageSummary[] = [{ code: def, isDefault: true, direction: design.body.direction, total, done: total, missing: 0, outdated: 0 }];
  for (const [code, v] of Object.entries(design.translations ?? {})) {
    const s = translationStatus(design, code);
    out.push({ code, name: v.name, isDefault: false, direction: v.direction ?? (isRtlLanguage(code) ? 'rtl' : 'ltr'), total: s.total, done: s.done, missing: s.missing, outdated: s.outdated });
  }
  return out;
}

export function addLanguage(design: EmailDesign, input: { language: string; name?: string; direction?: 'ltr' | 'rtl' }): { design: EmailDesign } {
  const code = input.language.trim();
  if (!LANG.test(code)) throw new MailblocksError('invalid_input', `"${code}" isn't a language code such as de, fr or pt-BR.`);
  if (code === defaultLanguage(design)) throw new MailblocksError('invalid_input', `"${code}" is the email's main language.`);
  if (design.translations?.[code]) return { design };
  const v: LanguageVersion = { content: {}, ...(input.name ? { name: input.name } : {}), ...(input.direction ? { direction: input.direction } : {}) };
  return { design: { ...design, translations: { ...(design.translations ?? {}), [code]: v } } };
}

export function removeLanguage(design: EmailDesign, input: { language: string }): { design: EmailDesign } {
  if (!design.translations?.[input.language]) return { design };
  const { [input.language]: _gone, ...rest } = design.translations;
  return { design: { ...design, translations: Object.keys(rest).length ? rest : undefined } };
}

/**
 * Write translations by content key. Each records the current source text, so
 * it counts as up to date. A null or empty value removes the translation.
 * Unknown keys are refused.
 */
export function setTranslation(design: EmailDesign, input: { language: string; content: Record<string, unknown> }): { design: EmailDesign } {
  const v = design.translations?.[input.language];
  if (!v) throw new MailblocksError('not_found', `No "${input.language}" version. Add it with add_language.`);
  const fields = new Map(translatableFields(design).map((f) => [f.key, f]));
  const content = { ...v.content };
  for (const [key, text] of Object.entries(input.content)) {
    const f = fields.get(key);
    if (!f) throw new MailblocksError('invalid_input', `"${key}" isn't translatable content. See translation status for the keys.`);
    if (text === null || text === undefined || (typeof text === 'string' && !text.trim())) delete content[key];
    else content[key] = { text, source: f.value };
  }
  return { design: { ...design, translations: { ...design.translations, [input.language]: { ...v, content } } } };
}

/** Mark translations as up to date with the current source without changing them (after a source fix that needs no re-translation). */
export function confirmTranslations(design: EmailDesign, input: { language: string; keys?: string[] }): { design: EmailDesign } {
  const v = design.translations?.[input.language];
  if (!v) throw new MailblocksError('not_found', `No "${input.language}" version.`);
  const fields = new Map(translatableFields(design).map((f) => [f.key, f]));
  const content = { ...v.content };
  for (const key of input.keys ?? Object.keys(content)) {
    if (content[key] && fields.has(key)) content[key] = { ...content[key], source: fields.get(key)!.value };
  }
  return { design: { ...design, translations: { ...design.translations, [input.language]: { ...v, content } } } };
}

/**
 * The design in one language: its translations written in (missing ones keep
 * the default text), body.lang set and right-to-left languages flipped. The
 * result has no translations of its own. The default language returns the
 * design without its translations.
 */
export function localizeDesign(design: EmailDesign, language?: string | null): EmailDesign {
  const { translations, ...base } = design;
  if (!language || language === defaultLanguage(design) || !translations?.[language]) return base as EmailDesign;
  const v = translations[language];
  const keys = new Set(translatableFields(design).map((f) => f.key));
  const content = Object.fromEntries(Object.entries(v.content).filter(([k, t]) => keys.has(k) && !empty(t.text)).map(([k, t]) => [k, t.text]));
  let out = base as EmailDesign;
  try {
    out = setContent(out, { content }).design;
  } catch {
    // A translation that no longer fits its field (the block changed type): write the ones that do, one by one.
    for (const [k, t] of Object.entries(content)) {
      try {
        out = setContent(out, { content: { [k]: t } }).design;
      } catch {
        /* skip */
      }
    }
  }
  const direction = v.direction ?? (isRtlLanguage(language) ? 'rtl' : design.body.direction);
  // A layout made for one reading direction mirrors for the other: start-aligned text and asymmetric padding swap sides.
  if ((direction === 'rtl') !== (design.body.direction === 'rtl')) out = mirrorDesign(out);
  // The email's format locale is for its main language; another language version uses its own (de-CH stays for de, en-GB doesn't carry to de).
  const langOf = (x: string) => x.split(/[-_]/)[0].toLowerCase();
  const f = out.body.formats;
  const formats = f?.locale && langOf(f.locale) !== langOf(language) ? { ...f, locale: undefined } : f;
  return { ...out, body: { ...out.body, lang: language, direction, ...(formats ? { formats } : {}) } };
}

/**
 * The design mirrored for the other reading direction: left and right
 * alignments swap, and four-side paddings ("8px 24px 8px 0") swap their
 * left and right sides. Column order is left to the renderer, which lays
 * columns out right to left for right-to-left emails.
 */
export function mirrorDesign(design: EmailDesign): EmailDesign {
  const swap = (v: unknown) => (v === 'left' ? 'right' : v === 'right' ? 'left' : v);
  const pad = (v: unknown) => {
    if (typeof v !== 'string') return v;
    const parts = v.trim().split(/\s+/);
    return parts.length === 4 ? [parts[0], parts[3], parts[2], parts[1]].join(' ') : v;
  };
  const props = <T extends object>(p: T): T => {
    const out = { ...p } as Record<string, unknown>;
    for (const [k, v] of Object.entries(out)) {
      if (k === 'align' || /Align$/.test(k)) out[k] = swap(v);
      else if (k === 'padding' || /Padding$/.test(k)) out[k] = pad(v);
      else if (k === 'columns' && Array.isArray(v)) out[k] = v.map((c) => (c && typeof c === 'object' && !Array.isArray(c) ? props(c as object) : c));
    }
    return out as T;
  };
  return {
    ...design,
    rows: design.rows.map((r) => ({
      ...r,
      props: props(r.props),
      columns: r.columns.map((c) => ({ ...c, ...(c.props ? { props: props(c.props) } : {}), blocks: c.blocks.map((b) => ({ ...b, props: props(b.props as object) }) as typeof b) })),
    })),
  };
}

/** A file for a translator or translation service: each field's source and the current translation. */
export interface TranslationFile {
  format: 'mailblock-translation';
  version: 1;
  sourceLanguage: string;
  language: string;
  fields: { key: string; where: string; whereText?: Text; hint: string; maxLength?: number; source: unknown; text: unknown; state: TranslationState }[];
}

export function exportTranslations(design: EmailDesign, input: { language: string; onlyMissing?: boolean }): TranslationFile {
  const s = translationStatus(design, input.language);
  return {
    format: 'mailblock-translation',
    version: 1,
    sourceLanguage: defaultLanguage(design),
    language: input.language,
    fields: s.fields
      .filter((f) => !empty(f.source) && (!input.onlyMissing || f.state !== 'done'))
      .map((f) => ({ key: f.key, where: f.where, ...(f.whereText ? { whereText: f.whereText } : {}), hint: f.hint, ...(f.maxLength ? { maxLength: f.maxLength } : {}), source: f.source, text: f.text ?? null, state: f.state })),
  };
}

/**
 * Read a translation file back. Fields whose source changed since the export
 * are still written but stay marked outdated; unknown keys are reported.
 */
export function importTranslations(design: EmailDesign, input: { file: TranslationFile | string; language?: string }): { design: EmailDesign; imported: number; skipped: string[]; outdated: string[] } {
  const file: TranslationFile = typeof input.file === 'string' ? JSON.parse(input.file) : input.file;
  if (file?.format !== 'mailblock-translation' || !Array.isArray(file.fields)) throw new MailblocksError('invalid_input', 'Not a mailblock translation file.');
  const language = input.language ?? file.language;
  let next = design.translations?.[language] ? design : addLanguage(design, { language }).design;
  const fields = new Map(translatableFields(next).map((f) => [f.key, f]));
  const skipped: string[] = [];
  const outdated: string[] = [];
  const v = next.translations![language];
  const content = { ...v.content };
  let imported = 0;
  for (const f of file.fields) {
    const cur = fields.get(f.key);
    if (!cur) {
      skipped.push(f.key);
      continue;
    }
    if (empty(f.text)) continue;
    // Keep the source the translator saw, so a changed source shows as outdated.
    content[f.key] = { text: f.text, source: f.source };
    if (!same(f.source, cur.value)) outdated.push(f.key);
    imported++;
  }
  next = { ...next, translations: { ...next.translations, [language]: { ...v, content } } };
  return { design: next, imported, skipped, outdated };
}

/**
 * Make an edit while showing one language: the edit runs on the localized
 * design, and the words, links and images it changed are saved as that
 * language's translations. Layout and style changes don't belong to a
 * language, so they are left out and `dropped` is true.
 */
export function editInLanguage(design: EmailDesign, language: string, edit: (localized: EmailDesign) => EmailDesign): { design: EmailDesign; changed: string[]; dropped: boolean } {
  const before = localizeDesign(design, language);
  const after = edit(before);
  if (after === before) return { design, changed: [], dropped: false };
  const was = new Map(translatableFields(before).map((f) => [f.key, f.value]));
  const changes: Record<string, unknown> = {};
  for (const f of translatableFields(after)) if (was.has(f.key) && !same(was.get(f.key), f.value)) changes[f.key] = f.value;
  const keys = Object.keys(changes);
  const write = (d: EmailDesign) => {
    try {
      return keys.length ? setContent(d, { content: changes }).design : d;
    } catch {
      return d;
    }
  };
  // Same content written into both: if they still differ, the edit changed more than words.
  const dropped = JSON.stringify(write(before)) !== JSON.stringify(write(after));
  if (!keys.length) return { design, changed: [], dropped };
  return { design: setTranslation(design, { language, content: changes }).design, changed: keys, dropped };
}
