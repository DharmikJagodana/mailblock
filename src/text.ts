/**
 * Text that people read in the editor (check results, data problems, client
 * support notes) as a template plus values, so the editor can translate it.
 * The template is the English sentence and doubles as the translation key;
 * `english()` gives the plain English string.
 */
export interface Text {
  /** English template with {placeholders}, e.g. "Button is about {h}px tall". */
  key: string;
  /** Values for the placeholders. A Text value is translated too. */
  params?: Record<string, string | number | Text>;
}

export const text = (key: string, params?: Text['params']): Text => (params ? { key, params } : { key });

const isText = (v: unknown): v is Text => !!v && typeof v === 'object' && typeof (v as Text).key === 'string';

/** Fill a template: "{n} rows" + { n: 3 } → "3 rows". Unknown placeholders stay as written. */
export function fillTemplate(template: string, params: Record<string, unknown> | undefined, inner: (t: Text) => string = english): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (m, k: string) => {
    if (!(k in params)) return m;
    const v = params[k];
    return isText(v) ? inner(v) : String(v);
  });
}

/** The English sentence for a Text. */
export function english(t: Text): string {
  return fillTemplate(t.key, t.params);
}

/** Readable block names, shared by the editor's palette and the check messages. */
export const BLOCK_NAMES: Record<string, string> = {
  heading: 'Heading',
  text: 'Text',
  image: 'Image',
  button: 'Button',
  divider: 'Divider',
  spacer: 'Spacer',
  social: 'Social',
  menu: 'Menu',
  video: 'Video',
  table: 'Table',
  html: 'HTML',
  field: 'Data field',
  repeater: 'Repeating table / list',
  timer: 'Countdown',
  custom: 'Custom',
};
