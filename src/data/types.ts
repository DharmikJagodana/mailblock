/**
 * The data model the renderer reads. It is source-agnostic: an item with typed
 * fields, child items, related items and lists. Your app converts its own
 * records (CRM, database, spreadsheet, project tool) into this shape.
 */

/**
 * Field types. Generic on purpose: an adapter (CRM, database, spreadsheet,
 * project tool) maps its own column types onto these.
 */
export type FieldType =
  | 'text'
  | 'long_text'
  | 'rich_text'
  | 'number'
  | 'status'
  | 'date'
  | 'datetime'
  | 'date_range'
  | 'time'
  | 'boolean'
  | 'rating'
  | 'progress'
  | 'breakdown'
  | 'email'
  | 'phone'
  | 'link'
  | 'location'
  | 'country'
  | 'color'
  | 'id'
  | 'audit'
  | 'duration'
  | 'people'
  | 'tags'
  | 'files'
  | 'relation'
  | 'lookup'
  | (string & {});

export interface PersonRef {
  id: string;
  name: string;
  email?: string;
  photo?: string;
  title?: string;
  kind?: 'person' | 'team';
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
  direction?: 'left' | 'right' | string;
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
  recipient?: import('./locale').RecipientLocale;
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
