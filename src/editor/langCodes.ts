/** Common language codes, for suggestions in language fields. */
export const LANG_CODES: [string, string][] = [
  ['en', 'English'], ['en-GB', 'English (UK)'], ['en-US', 'English (US)'], ['ar', 'Arabic'], ['de', 'German'], ['es', 'Spanish'], ['fr', 'French'],
  ['it', 'Italian'], ['nl', 'Dutch'], ['pt', 'Portuguese'], ['pt-BR', 'Portuguese (Brazil)'], ['pl', 'Polish'], ['sv', 'Swedish'], ['da', 'Danish'],
  ['nb', 'Norwegian'], ['fi', 'Finnish'], ['tr', 'Turkish'], ['ru', 'Russian'], ['uk', 'Ukrainian'], ['he', 'Hebrew'], ['hi', 'Hindi'],
  ['ur', 'Urdu'], ['fa', 'Persian'], ['zh-CN', 'Chinese (Simplified)'], ['zh-TW', 'Chinese (Traditional)'], ['ja', 'Japanese'], ['ko', 'Korean'],
  ['id', 'Indonesian'], ['ms', 'Malay'], ['th', 'Thai'], ['vi', 'Vietnamese'],
];

/** A readable name for a language code: the given name, the browser's name for it, or the code. */
export function languageName(code: string, given?: string): string {
  if (given) return given;
  const known = LANG_CODES.find(([c]) => c.toLowerCase() === code.toLowerCase());
  if (known) return known[1];
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}
