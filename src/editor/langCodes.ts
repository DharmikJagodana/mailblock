/** Common language codes, for suggestions in language fields. */
export const LANG_CODES: [string, string][] = [
  ['en', 'English'], ['en-GB', 'English (UK)'], ['en-US', 'English (US)'], ['ar', 'Arabic'], ['de', 'German'], ['es', 'Spanish'], ['fr', 'French'],
  ['it', 'Italian'], ['nl', 'Dutch'], ['pt', 'Portuguese'], ['pt-BR', 'Portuguese (Brazil)'], ['pl', 'Polish'], ['sv', 'Swedish'], ['da', 'Danish'],
  ['nb', 'Norwegian'], ['fi', 'Finnish'], ['tr', 'Turkish'], ['ru', 'Russian'], ['uk', 'Ukrainian'], ['he', 'Hebrew'], ['hi', 'Hindi'],
  ['ur', 'Urdu'], ['fa', 'Persian'], ['zh-CN', 'Chinese (Simplified)'], ['zh-TW', 'Chinese (Traditional)'], ['ja', 'Japanese'], ['ko', 'Korean'],
  ['id', 'Indonesian'], ['ms', 'Malay'], ['th', 'Thai'], ['vi', 'Vietnamese'], ['bn', 'Bengali'], ['ta', 'Tamil'], ['te', 'Telugu'],
  ['mr', 'Marathi'], ['gu', 'Gujarati'], ['kn', 'Kannada'], ['ml', 'Malayalam'], ['pa', 'Punjabi'], ['cs', 'Czech'], ['sk', 'Slovak'], ['hu', 'Hungarian'],
  ['ro', 'Romanian'], ['bg', 'Bulgarian'], ['el', 'Greek'], ['hr', 'Croatian'], ['sr', 'Serbian'], ['sl', 'Slovenian'], ['lt', 'Lithuanian'],
  ['lv', 'Latvian'], ['et', 'Estonian'], ['is', 'Icelandic'], ['ga', 'Irish'], ['ca', 'Catalan'], ['eu', 'Basque'], ['gl', 'Galician'],
  ['sw', 'Swahili'], ['am', 'Amharic'], ['af', 'Afrikaans'], ['zu', 'Zulu'], ['fil', 'Filipino'], ['kk', 'Kazakh'], ['uz', 'Uzbek'], ['az', 'Azerbaijani'],
  ['ka', 'Georgian'], ['hy', 'Armenian'], ['ne', 'Nepali'], ['si', 'Sinhala'], ['km', 'Khmer'], ['lo', 'Lao'], ['my', 'Burmese'], ['mn', 'Mongolian'],
  ['zh-HK', 'Chinese (Hong Kong)'], ['es-MX', 'Spanish (Mexico)'], ['es-419', 'Spanish (Latin America)'], ['fr-CA', 'French (Canada)'], ['pt-PT', 'Portuguese (Portugal)'],
];

/**
 * Locales (language plus region) for date and number formats. Region
 * matters: en-US writes 12/15/2026, en-GB 15/12/2026, de-CH 1'234.50.
 */
export const LOCALE_TAGS: string[] = [
  'en-US', 'en-GB', 'en-AU', 'en-CA', 'en-IE', 'en-IN', 'en-NZ', 'en-SG', 'en-ZA', 'en-AE', 'en-PH', 'en-NG', 'en-KE', 'en-PK', 'en-HK', 'en-MY',
  'ar-AE', 'ar-SA', 'ar-EG', 'ar-QA', 'ar-KW', 'ar-BH', 'ar-OM', 'ar-JO', 'ar-LB', 'ar-MA', 'ar-DZ', 'ar-TN', 'ar-IQ',
  'de-DE', 'de-AT', 'de-CH', 'fr-FR', 'fr-BE', 'fr-CA', 'fr-CH', 'fr-MA', 'fr-SN', 'it-IT', 'it-CH', 'es-ES', 'es-MX', 'es-AR', 'es-CO', 'es-CL', 'es-PE', 'es-US', 'es-419',
  'pt-BR', 'pt-PT', 'nl-NL', 'nl-BE', 'sv-SE', 'da-DK', 'nb-NO', 'fi-FI', 'is-IS', 'pl-PL', 'cs-CZ', 'sk-SK', 'hu-HU', 'ro-RO', 'bg-BG', 'el-GR',
  'hr-HR', 'sr-RS', 'sl-SI', 'lt-LT', 'lv-LV', 'et-EE', 'uk-UA', 'ru-RU', 'tr-TR', 'he-IL', 'fa-IR', 'ur-PK', 'hi-IN', 'bn-BD', 'bn-IN', 'ta-IN',
  'te-IN', 'mr-IN', 'gu-IN', 'kn-IN', 'ml-IN', 'pa-IN', 'ne-NP', 'si-LK', 'zh-CN', 'zh-TW', 'zh-HK', 'zh-SG', 'ja-JP', 'ko-KR', 'th-TH', 'vi-VN',
  'id-ID', 'ms-MY', 'fil-PH', 'km-KH', 'lo-LA', 'my-MM', 'mn-MN', 'kk-KZ', 'uz-UZ', 'az-AZ', 'ka-GE', 'hy-AM', 'sw-KE', 'am-ET', 'af-ZA', 'zu-ZA',
  'ca-ES', 'eu-ES', 'gl-ES', 'ga-IE',
];

const namers = new Map<string, Intl.DisplayNames | null>();
/** Names of languages or currencies in the editor's own language, falling back to English. */
export function displayNames(uiLocale: string, type: Extract<Intl.DisplayNamesOptions['type'], 'language' | 'currency'>): Intl.DisplayNames | null {
  const key = `${uiLocale}|${type}`;
  if (!namers.has(key)) {
    let n: Intl.DisplayNames | null = null;
    try {
      n = new Intl.DisplayNames([uiLocale, 'en'], { type, fallback: 'code' });
    } catch {
      /* old browser or unknown locale */
    }
    namers.set(key, n);
  }
  return namers.get(key)!;
}

const nameOf = (uiLocale: string, code: string): string | undefined => {
  try {
    return displayNames(uiLocale, 'language')?.of(code.split(/-u-/i)[0]);
  } catch {
    return undefined;
  }
};

const localeLists = new Map<string, [string, string][]>();
/** LOCALE_TAGS with readable names ("German (Switzerland)") in the editor's language. */
export function localeCodes(uiLocale = 'en'): [string, string][] {
  if (!localeLists.has(uiLocale)) localeLists.set(uiLocale, LOCALE_TAGS.map((c) => [c, nameOf(uiLocale, c) ?? c] as [string, string]));
  return localeLists.get(uiLocale)!;
}

/** A readable name for a locale tag in the editor's language: "German (Switzerland)", "الألمانية (سويسرا)". */
export function localeName(code: string, uiLocale = 'en'): string {
  return nameOf(uiLocale, code) ?? code;
}

const languageLists = new Map<string, [string, string][]>();
/** LANG_CODES with names in the editor's language. */
export function languageCodes(uiLocale = 'en'): [string, string][] {
  if (!languageLists.has(uiLocale)) languageLists.set(uiLocale, LANG_CODES.map(([c, en]) => [c, nameOf(uiLocale, c) ?? en] as [string, string]));
  return languageLists.get(uiLocale)!;
}

/**
 * A readable name for a language code in the editor's language. A name the
 * email gives wins, unless it is just the English name the editor once filled in.
 */
export function languageName(code: string, given?: string, uiLocale = 'en'): string {
  const english = LANG_CODES.find(([c]) => c.toLowerCase() === code.toLowerCase())?.[1] ?? nameOf('en', code);
  if (given && given !== english) return given;
  return nameOf(uiLocale, code) ?? english ?? code;
}
