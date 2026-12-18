/** Plain text helpers. */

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
