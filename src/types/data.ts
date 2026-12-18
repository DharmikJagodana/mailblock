/** Data an email is filled with: items, fields, locales and the data contract. */

import type { ContractUse, CurrencyDisplay, IssueLevel, KnownFieldType, NumberStyle, PersonKind, SymbolPosition, UnitDisplay } from './enums';
import type { Text } from './text';

/**
 * The data model the renderer reads. It is source-agnostic: an item with typed
 * fields, child items, related items and lists. Your app converts its own
 * records (CRM, database, spreadsheet, project tool) into this shape.
 */

/**
 * Field types. Generic on purpose: an adapter (CRM, database, spreadsheet,
 * project tool) maps its own column types onto these.
 */
/** A field type: one mailblock knows, or any other string a data source uses. */
export type FieldType =
  KnownFieldType | (string & {});

export interface PersonRef {
  id: string;
  name: string;
  email?: string;
  photo?: string;
  title?: string;
  kind?: PersonKind;
}

export interface FileRef {
  name: string;
  url: string;
  isImage?: boolean;
  size?: number;
}

export interface TagRef {
  id?: string;
  name: string;
  color?: string;
}

/**
 * One field value. `text` is always present (the display string); typed
 * properties carry structured data when the source has it.
 */
export interface FieldValue {
  id: string;
  type: FieldType;
  text: string;
  /** Raw JSON value from the API, parsed. */
  value?: unknown;
  // numbers
  number?: number | null;
  symbol?: string;
  direction?: SymbolPosition | string;
  // status
  label?: string;
  color?: string;
  isDone?: boolean;
  // date / datetime / date_range / time
  date?: string | null;
  time?: string | null;
  from?: string | null;
  to?: string | null;
  hour?: number | null;
  minute?: number | null;
  timezone?: string;
  // boolean / rating / progress
  checked?: boolean;
  rating?: number | null;
  percent?: number | null;
  /** breakdown: parts of a whole (e.g. a status rollup). */
  parts?: { label: string; color?: string; count: number }[];
  // link / email / phone
  url?: string;
  urlText?: string;
  email?: string;
  phone?: string;
  // location / country
  address?: string;
  lat?: number;
  lng?: number;
  countryCode?: string;
  // lists
  people?: PersonRef[];
  tags?: TagRef[];
  labels?: string[];
  files?: FileRef[];
  /** relation / lookup: linked item ids. */
  linkedItemIds?: string[];
  /** lookup: one display value per linked item. */
  mirrored?: { itemId: string; text: string }[];
  // audit (created / updated at + by)
  at?: string;
  by?: PersonRef;
  // duration
  durationSeconds?: number;
  running?: boolean;
}

export interface DataItem {
  id: string;
  name: string;
  url?: string;
  group?: { id: string; title: string; color?: string };
  createdAt?: string;
  updatedAt?: string;
  creator?: PersonRef;
  /** Field values by field id. */
  fields: Record<string, FieldValue>;
  /** Child items (subtasks, order lines, invoice lines...). */
  children?: DataItem[];
  /** Related items per relation field id (linked records). */
  related?: Record<string, DataItem[]>;
  updates?: { id: string; body: string; createdAt: string; creator?: PersonRef }[];
}

export interface RenderData {
  item: DataItem;
  /**
   * Extra token namespaces, e.g. { company: { name: 'Acme' } } makes
   * {{company.name}} available.
   */
  globals?: Record<string, Record<string, unknown>>;
  /**
   * Prefixes that point at the current item in merge tags. Default ['item'].
   * Add aliases for existing templates, e.g. ['item', 'record'].
   */
  itemPrefixes?: string[];
  /** Flat fallback map ({"item.status": "Done"}) for tokens not found on the item. */
  vars?: Record<string, string>;
  /**
   * The recipient's locale and time zone for date and number formatting
   * ("de-DE", "Europe/Berlin"). Wins over the email's own format settings.
   */
  locale?: string;
  timezone?: string;
  /** Calendar ("islamic-umalqura", "persian"...) and digits ("arab", "deva"...). */
  calendar?: string;
  numbering?: string;
  /** Default date format: a style ("long", "relative") or a pattern ("dd MMM yyyy"). */
  dateFormat?: string;
  /** Currency used by currency formats that name none ("EUR"). */
  currency?: string;
  /**
   * The person the email goes to: their locale, time zone, calendar, digits,
   * currency, date format and language. Wins over the settings above and the
   * email's own Formats settings.
   */
  recipient?: RecipientLocale;
}

export interface FieldDef {
  id: string;
  title: string;
  type: FieldType;
}

/** The structure the editor uses to fill its field and repeater pickers. */
export interface DataSchema {
  name?: string;
  fields: FieldDef[];
  /** Fields of child items; omit when the source has no children. */
  childFields?: FieldDef[];
  /** Label for child items in the UI, e.g. "Tasks" or "Line items". */
  childLabel?: string;
  /** Fields of related items, keyed by the relation field id. */
  relations?: Record<string, { name: string; fields: FieldDef[] }>;
  /** Extra merge-tag groups (globals), for the merge tag menu. */
  globals?: { namespace: string; label: string; keys: { key: string; label: string }[] }[];
}

export interface RecipientLocale {
  /** BCP 47 locale: "de-DE", "ar-AE", "en-IN", "ja-JP". Drives date and number formats, and picks the language version. */
  locale?: string;
  /** IANA time zone: "Europe/Berlin", "Asia/Dubai". */
  timezone?: string;
  /** "gregory", "islamic-umalqura", "persian", "hebrew", "buddhist", "japanese"... */
  calendar?: string;
  /** Digits: "latn", "arab", "arabext", "deva", "thai"... */
  numbering?: string;
  /** Currency used when a currency format names none: "EUR". */
  currency?: string;
  /** Date format for this reader: a style ("long") or a pattern ("dd/MM/yyyy"). */
  dateFormat?: string;
  /** Language version to send ("de"). Default: picked from languages, then locale. */
  language?: string;
  /**
   * Languages the reader reads, best first: a list (["fr-CA", "fr", "en"],
   * e.g. navigator.languages) or an Accept-Language header
   * ("fr-CA,fr;q=0.9,en;q=0.8"). The first one the email has a version for
   * wins. Without a locale, the first one also sets date and number formats.
   */
  languages?: string[] | string;
}

export interface Scope {
  item: DataItem;
  root: RenderData;
  parent?: Scope;
  /** 0-based position inside a repeater. */
  index?: number;
  /** Extra values (count, total) for templates like "and {{count}} more". */
  extra?: Record<string, string>;
}

export interface TagFilter {
  name: string;
  args: string[];
}

export interface FormatContext {
  /** BCP 47 locale ("en-GB", "ar-AE"); may carry -u-ca-/-u-nu- extensions. */
  locale?: string;
  timezone?: string;
  /** Calendar and digits, added to the locale. */
  calendar?: string;
  numbering?: string;
  dateFormat?: string;
  /** Currency used when a currency format names none. */
  currency?: string;
  /** Reference "now" for relative dates (tests pass a fixed date). */
  now?: Date;
}

export interface Formatted {
  /** Email-safe HTML. */
  html: string;
  /** Plain text (subject lines, list templates, sorting). */
  text: string;
  /** Numeric value when the column has one (totals, sorting). */
  number?: number;
  empty: boolean;
}

export interface LocaleOptions {
  /** Calendar, e.g. "gregory", "islamic-umalqura", "persian", "hebrew", "buddhist", "japanese". */
  calendar?: string;
  /** Digits, e.g. "latn", "arab", "arabext", "deva", "thai", "beng". */
  numbering?: string;
}

export interface NumberSpec {
  style?: NumberStyle;
  decimals?: number | null;
  currency?: string;
  /** How the currency shows: symbol ($), narrowSymbol, code (USD) or name (US dollars). */
  currencyDisplay?: CurrencyDisplay;
  /** For unit: "kilometer", "kilogram", "hour", "percent", "liter"... */
  unit?: string;
  unitDisplay?: UnitDisplay;
  grouping?: boolean;
}

export interface PlainItem {
  id?: string | number;
  name?: string;
  url?: string;
  /** Child items (order lines, subtasks). Also read from the field named by childrenKey. */
  children?: PlainItem[];
  /** Linked items per relation field. */
  related?: Record<string, PlainItem[]>;
  [field: string]: unknown;
}

export interface PlainData {
  item: PlainItem;
  /** Extra namespaces for {{company.name}} style tags. */
  globals?: Record<string, Record<string, unknown>>;
  vars?: Record<string, string>;
  locale?: string;
  timezone?: string;
  calendar?: string;
  numbering?: string;
  currency?: string;
  dateFormat?: string;
  /** The person the email goes to: { locale, timezone, calendar, numbering, currency, dateFormat, language }. */
  recipient?: RecipientLocale;
}

export interface FromPlainOptions {
  /** Field types; without it they are guessed. */
  schema?: DataSchema | null;
  /** A field holding the child items when they aren't under "children", e.g. "lines". */
  childrenKey?: string;
}

export interface ContractField {
  /** "item.status", "company.name", "item.children[].qty", or a list itself: "item.children[]". */
  path: string;
  /** Field type from the data schema ("number", "date"...), "list" for lists, or "unknown". */
  type: string;
  /** Must have a value for the email to read right. Fields only used in conditions, or with a fallback, are optional. */
  required: boolean;
  /** Where the template uses it. */
  usedIn: { nodeId?: string; where: string; whereText?: Text; as: ContractUse }[];
  description?: string;
  example?: string;
  /** For list entries: the list it belongs to ("item.children[]"). */
  list?: string;
}

export interface DataContract {
  fields: ContractField[];
}

export interface ContractOptions {
  schema?: DataSchema | null;
  /** Merge tag prefix for the item. Default "item". */
  tokenPrefix?: string;
  /** Tags your send pipeline fills ("unsubscribe_url"); left out of the contract. */
  knownTags?: string[];
}

export interface DataIssue {
  path: string;
  level: typeof IssueLevel.Error | typeof IssueLevel.Warning;
  message: string;
  /** The message as a translatable template. */
  text?: Text;
}
