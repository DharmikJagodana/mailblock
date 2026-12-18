/**
 * Every warning mailblock reports (in render results, imports and checks),
 * in one place. Each entry takes the values it names and returns the sentence.
 */
export const WarningText = {
  // Design
  unknownSchemaVersion: (got: unknown, used: number) => `Unknown schemaVersion ${got}; treated as ${used}.`,
  droppedBlockType: (type: unknown) => `Dropped unknown block type "${type}".`,
  // Components and themes
  inComponent: (name: string, warning: string) => `${name}: ${warning}`,
  unknownSlot: (slotId: string) => `Unknown slot "${slotId}".`,
  slotMissingBlock: (slotId: string) => `Slot "${slotId}" points at a missing block.`,
  slotValueMismatch: (slotId: string, target: string) => `Slot "${slotId}": value doesn't fit ${target}.`,
  noSurface: (name: string) => `Theme has no surface "${name}"; the default colours are used.`,
  noVariant: (name: string) => `Theme has no variant "${name}"; its default style is used.`,
  noToken: (token: string) => `Theme has no token ${token}.`,
  noThemeSource: (themeId: string) => `The design uses theme "${themeId}" but no themes option was given; the base theme is used.`,
  // Content
  imageFormat: () => 'SVG and WebP images do not show in Gmail or Outlook on Windows; use PNG or JPG.',
  tooLong: (length: number, max: number) => `${length} characters; about ${max} reads best here.`,
  emptyAlt: () => 'Empty alt text: fine for decoration, otherwise describe the image.',
  // Rendering
  gmailClip: (sizeKb: number, limitKb: number) => `Email is ${sizeKb} KB; Gmail clips messages over ${limitKb} KB. Lower repeater limits or remove content.`,
  noLanguage: (language: string) => `No "${language}" version of this email; rendered the default language.`,
  unresolvedComponent: (id: string) => `Linked component "${id}" was not resolved and is left out. Pass the components option to render it.`,
  timerNoEnd: () => 'Countdown timer has no end time.',
  noCustomRenderer: (kind: string) => `No renderer for custom block "${kind}".`,
  unknownBlockType: (type: string) => `Unknown block type ${type}`,
  repeaterNeedsData: () => 'Repeater blocks need item data; rendered as a placeholder.',
  // Template export
  liquidRelativeDate: (path: string) => `Liquid output: the "relative" date format on {{${path}}} has no Liquid version, so the date shows as it is.`,
  liquidTimeZone: (path: string) => `Liquid output: the time zone on {{${path}}} is left out; Liquid formats dates in the platform's time zone.`,
  liquidNoFilter: (format: string, path: string) => `Liquid output: the ${format} format on {{${path}}} has no standard Liquid filter, so the value shows as it is.`,
  handlebarsFormats: (path: string, formats: string[]) => `Handlebars output: formats on {{${path}}} (${formats.join(', ')}) are left out; the value shows with its default format.`,
  liquidNotContains: () => 'Liquid output: "does not contain" only works as the only rule of a condition; it was left out.',
  handlebarsHelpers: () => 'Handlebars output uses the helpers eq, ne, contains, gt, gte, lt, lte, and, or and not. Register them, or use an email platform that provides them.',
  liquidLimitWithFilter: () => 'Liquid output: the item limit is ignored when the repeat also has a filter.',
  handlebarsNoSort: () => "Handlebars output can't sort; items keep their data order.",
  handlebarsNoLimit: () => "Handlebars output can't limit the number of items.",
  handlebarsNoTotals: () => 'Handlebars output has no totals row.',
  liquidTotals: () => 'Liquid output supports only sum and count totals.',
  liquidTotalsIgnoreFilter: () => 'Liquid output: totals add up all items, including ones the filter hides.',
  // Unlayer import
  unlayerBlockCondition: (label: string, type: string) => `Display condition "${label}" on a ${type} block was not converted; add a condition in the new editor.`,
  unlayerRowCondition: (label: string) => `Row display condition "${label}" was not converted; add a condition in the new editor.`,
  unlayerNoEquivalent: (type: string, placeholder: boolean) => `Unlayer "${type}" block has no native equivalent; kept as an HTML block${placeholder ? ' placeholder' : ''}.`,
} as const;
