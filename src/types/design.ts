/** The email design: rows, columns, blocks, body, and the shapes that describe edits to it. */

import type { AggregateFn, Align, BlockType, BorderStyle, ChangeTarget, ConditionMatch, ConditionOp, DesignChangeKind, Device, Direction, FieldRenderer, LabelPosition, ListStyle, NumberStyle, Orientation, RepeaterLayout, SocialNetwork, SocialShape, SortDirection, VAlign, TextAlign, NodeKind } from './enums';
import type { BlockPropsSchemas } from '../schema/zod';
import type { SCHEMA_VERSION } from '../schema/version';

/** CSS-style padding, e.g. "10px" or "10px 20px". */
export type Padding = string;

export interface Border {
  width: number;
  style: BorderStyle;
  color: string;
}

export interface WebFont {
  /** Family name as used in font stacks, e.g. "Inter". */
  name: string;
  /** Stylesheet URL, e.g. a Google Fonts css2 link. */
  url: string;
}

export interface DarkModeColors {
  backgroundColor: string;
  contentBackgroundColor: string;
  textColor: string;
  linkColor: string;
}

export interface BodyProps {
  /** Content width in px (Unlayer default 600). */
  width: number;
  backgroundColor: string;
  /** Default background behind rows' content area. */
  contentBackgroundColor: string;
  fontFamily: string;
  fontSize: number;
  textColor: string;
  linkColor: string;
  linkUnderline: boolean;
  /** Hidden inbox preview text. Supports merge tags. */
  preheader: string;
  /** Text direction for RTL languages. */
  direction: Direction;
  /** Language of the content as a BCP 47 tag ("en", "de-CH"); the html lang attribute. Screen readers use it. */
  lang?: string;
  /** Formats for dates and numbers. Each recipient's own locale and time zone, when the data or the render call gives one, wins. */
  formats?: EmailFormats;
  /** Free CSS appended to the <head> (power users). */
  customCss: string;
  /** Web fonts loaded in the head (clients that support them; others use the fallback stack). */
  webFonts?: WebFont[];
  /** Colours used when the reader's mail app is in dark mode (Apple Mail, Outlook apps, some others). */
  darkMode?: DarkModeColors | null;
}

/** Default formats for the email's dates and numbers. */
export interface EmailFormats {
  /** BCP 47 locale for names, order and digits ("en-GB", "de-CH", "ar-AE"). Defaults to the content language. */
  locale?: string;
  /** IANA time zone for values with a time ("Asia/Dubai"). Default UTC. */
  timezone?: string;
  /** Calendar ("gregory", "islamic-umalqura", "persian", "hebrew", "buddhist"...). Default: usual for the locale. */
  calendar?: string;
  /** Digits ("latn", "arab", "deva"...). Default: usual for the locale. */
  numbering?: string;
  /** Default date format: a style (short, medium, long, full, relative, long-time...) or a pattern ("dd/MM/yyyy"). */
  dateFormat?: string;
  /** Default currency code for currency formats ("USD", "EUR", "AED"). */
  currency?: string;
}

/** Where a repeater or a repeated row takes its array from. */
/**
 * Where a repeater gets its items from.
 * - children: the item's child items (subtasks, order lines...).
 * - related: items linked through a relation field (linked records,
 *   dependency); falls back to mirrored values when the items are not loaded.
 * - list: one entry per value in a list field (people, files, tags, dropdown
 *   labels, mirrored values).
 * - updates: the item's updates / comments.
 */
export type DataSource =
  | { kind: 'children' }
  | { kind: 'related'; field: string }
  | { kind: 'list'; field: string }
  | { kind: 'updates' };

export interface ConditionRule {
  /** A data path, e.g. "item.status", "item.name", "company.name". */
  path: string;
  op: ConditionOp;
  value?: string;
}

export interface Condition {
  match: ConditionMatch;
  rules: ConditionRule[];
}

export interface SortSpec {
  path: string;
  dir: SortDirection;
}

export interface RepeatSpec {
  source: DataSource;
  filter?: Condition | null;
  sort?: SortSpec | null;
  /** Max items rendered; 0 = no limit. */
  limit: number;
  /** Text shown under a cut list, e.g. "and {{count}} more". Empty = none. */
  moreText: string;
}

export interface Visibility {
  /** Hide the node on this device (CSS media query). */
  hideOn?: Device | null;
  condition?: Condition | null;
}

export interface RowProps {
  backgroundColor: string;
  contentBackgroundColor: string;
  backgroundImage: string;
  padding: Padding;
  /** Columns stack on mobile (default). false keeps them side by side. */
  stackOnMobile: boolean;
  /** Section background spans the full email width. */
  fullWidth: boolean;
  borderRadius: number;
}

/**
 * Which version of a component or template to use: "latest", a version
 * number (3), "v3", or any tag the owner set ("stable", "black-friday").
 */
export type VersionSpec = string | number;

/** A row that stands for a central component, resolved when the email renders. */
export interface ComponentRef {
  componentId: string;
  /** Default "latest". */
  version: VersionSpec;
  /** Values for the component's slots, by slot id. */
  overrides?: Record<string, unknown>;
}

/** Which theme a template uses, at which version, with optional local token changes. */
export interface ThemeRef {
  themeId: string;
  /** "latest", a number, "v3" or a tag. Default "latest". */
  version: VersionSpec;
  /** Token values that differ for this template only, e.g. { color: { primary: "#0f766e" } }. */
  overrides?: Record<string, Record<string, string | number>>;
}

/** Theme hooks shared by rows, columns and groups. */
export interface Themed {
  /** Named style preset from the theme, e.g. "hero", "card", "outline". */
  variant?: string | null;
  /** Named surface from the theme ("default", "muted", "inverse", "brand"...). Blocks inside take their colours from it. */
  surface?: string | null;
}

export interface Row extends Visibility, Themed {
  id: string;
  /** Column ratios, Unlayer style: [1,1] = 50/50, [1,2] = 33/67. */
  cells: number[];
  columns: Column[];
  props: RowProps;
  /** Repeat the whole row once per array item (cards layout). */
  repeat?: RepeatSpec | null;
  /** Optional name shown in the layers panel and saved rows. */
  name?: string;
  /** Id of the repeating group this row belongs to (see EmailDesign.groups). */
  group?: string | null;
  /** Locked rows (and everything in them) can't be edited, moved or deleted by users without lock rights. */
  locked?: boolean;
  /**
   * Set on a linked row: it stands for a central component and its own
   * columns are an empty placeholder. Rendering replaces it with the
   * component's rows at the chosen version.
   */
  component?: ComponentRef | null;
}

/**
 * A container around consecutive rows. With `repeat`, the whole set of rows is
 * rendered once per item (e.g. three rows per product). Rows join a group by
 * carrying its id in `row.group`; the rows must sit next to each other.
 */
export interface RowGroup extends Visibility, Themed {
  id: string;
  name?: string;
  repeat: RepeatSpec | null;
  /** Space between repetitions, in px. The email background shows through. */
  gap: number;
}

export interface ColumnProps {
  backgroundColor: string;
  padding: Padding;
  border: Border | null;
  borderRadius: number;
  verticalAlign: VAlign;
}

export interface Column extends Themed {
  id: string;
  props: ColumnProps;
  blocks: Block[];
}

export interface BlockBase<T extends BlockType, P> extends Visibility {
  id: string;
  /** Locked blocks can't be edited, moved or deleted by users without lock rights. */
  locked?: boolean;
  /** Named style preset from the theme, e.g. "outline" for a button or "h2" for a heading. */
  variant?: string | null;
  type: T;
  props: P;
}

export interface CommonBlockProps {
  /** Outer padding around the block. */
  padding: Padding;
  backgroundColor: string;
}

export interface TextProps extends CommonBlockProps {
  /** Sanitised inline HTML; merge tags are plain {{tokens}}. */
  html: string;
  fontFamily: string;
  fontSize: number;
  color: string;
  align: Align | typeof TextAlign.Justify;
  lineHeight: number;
  letterSpacing: number;
}

export interface HeadingProps extends TextProps {
  level: 1 | 2 | 3 | 4;
  fontWeight: number;
}

export interface ImageProps extends CommonBlockProps {
  src: string;
  alt: string;
  /** Purely decorative: rendered with an empty alt so screen readers skip it. */
  decorative?: boolean;
  href: string;
  /** Width in px; 0 = full column width. */
  width: number;
  align: Align;
  borderRadius: number;
}

export interface ButtonProps extends CommonBlockProps {
  text: string;
  href: string;
  align: Align;
  buttonColor: string;
  textColor: string;
  fontSize: number;
  fontWeight: number;
  innerPadding: Padding;
  borderRadius: number;
  fullWidth: boolean;
  border: Border | null;
}

export interface DividerProps extends CommonBlockProps {
  color: string;
  thickness: number;
  style: Border['style'];
  /** Percent of the column width. */
  widthPercent: number;
  align: Align;
}

export interface SpacerProps extends CommonBlockProps {
  height: number;
}

export interface HtmlProps extends CommonBlockProps {
  html: string;
}

export interface SocialProps extends CommonBlockProps {
  icons: { network: SocialNetwork; href: string }[];
  iconSize: number;
  spacing: number;
  align: Align;
  shape: SocialShape;
}

export interface MenuProps extends CommonBlockProps {
  items: { text: string; href: string }[];
  align: Align;
  fontSize: number;
  color: string;
  separator: string;
  /** Separator colour; empty = the item colour, faded. */
  separatorColor?: string;
  layout: Orientation;
  itemPadding: Padding;
}

export interface VideoProps extends CommonBlockProps {
  /** YouTube or Vimeo URL; the email shows a thumbnail with a play icon. */
  url: string;
  thumbnail: string;
  alt: string;
  width: number;
  align: Align;
}

export interface TableStyle {
  headerBackground: string;
  headerColor: string;
  headerFontWeight: number;
  borderColor: string;
  borderWidth: number;
  stripe: boolean;
  stripeColor: string;
  fontSize: number;
  color: string;
  cellPadding: Padding;
}

export interface TableProps extends CommonBlockProps, TableStyle {
  showHeader: boolean;
  headers: string[];
  /** rows[r][c] holds inline HTML with merge tags. */
  rows: string[][];
}

export interface FieldFormat {
  /** For numbers. */
  decimals?: number | null;
  thousands?: boolean;
  currency?: string;
  /** How a number shows: plain, currency, percent (25 → 25%), compact (1.2K), unit, or accounting (negatives in brackets). */
  numberStyle?: NumberStyle;
  /** Unit for numberStyle "unit": kilometer, kilogram, hour, liter... */
  unit?: string;
  /** For dates: a style (short, medium, long, full, relative, long-time...) or a pattern of tokens yyyy MM dd HH mm MMM MMMM EEE. */
  dateFormat?: string;
  timezone?: string;
  /** For pills: use the value's own colour ('auto') or a fixed one. */
  pillColor?: 'auto' | string;
  /** For links: text shown instead of the URL. */
  linkText?: string;
  /** For booleans. */
  trueText?: string;
  falseText?: string;
  /** For chips / people: max shown before "+N". */
  maxItems?: number;
  separator?: string;
}

export interface FieldProps extends CommonBlockProps {
  /** "name", a field id, or a special key ("item.url", "company.name"). */
  path: string;
  renderer: FieldRenderer;
  format: FieldFormat;
  label: string;
  labelPosition: LabelPosition;
  prefix: string;
  suffix: string;
  fallback: string;
  fontFamily: string;
  fontSize: number;
  color: string;
  labelColor: string;
  align: Align;
  fontWeight: number;
}

export interface RepeaterColumn {
  id: string;
  header: string;
  /** "name", a column id on the source items, or "index". */
  path: string;
  renderer: FieldRenderer;
  format: FieldFormat;
  align: Align;
  /** Width in percent; 0 = auto. */
  width: number;
  /** Optional total shown in the summary row. */
  aggregate?: AggregateFn | null;
  /** Hide this column on mobile to keep tables readable. */
  hideOnMobile?: boolean;
}

export interface RepeaterProps extends CommonBlockProps, TableStyle, RepeatSpec {
  layout: RepeaterLayout;
  columns: RepeaterColumn[];
  showHeader: boolean;
  showTotals: boolean;
  totalsLabel: string;
  emptyText: string;
  /** For list layout: a line template with merge tags, e.g. "{{item.name}} – {{item.status}}". */
  listTemplate: string;
  listStyle: ListStyle;
  align: Align;
}

export interface TimerProps extends CommonBlockProps {
  /** End time: ISO date-time ("2026-12-31T18:00") or a merge tag ("{{item.close_date}}"). */
  endAt: string;
  /** IANA zone the end time is in when it has no offset. Empty = UTC. */
  timezone: string;
  /**
   * Image URL of an animated countdown served by your timer endpoint, with
   * placeholders {end} {bg} {color} {labelColor} {fontSize} {labels}. Empty =
   * a static countdown worked out when the email is rendered.
   */
  imageUrl: string;
  showDays: boolean;
  showSeconds: boolean;
  labels: { days: string; hours: string; minutes: string; seconds: string };
  digitBackground: string;
  digitColor: string;
  labelColor: string;
  fontSize: number;
  align: Align;
  /** Shown instead once the time has passed. */
  expiredText: string;
  width: number;
}

/** A block type supplied by the host app through the plugin API. */
export interface CustomProps extends CommonBlockProps {
  /** Which registered custom block this is, e.g. "product-card". */
  kind: string;
  values: Record<string, unknown>;
}

export type TextBlock = BlockBase<typeof BlockType.Text, TextProps>;

export type HeadingBlock = BlockBase<typeof BlockType.Heading, HeadingProps>;

export type ImageBlock = BlockBase<typeof BlockType.Image, ImageProps>;

export type ButtonBlock = BlockBase<typeof BlockType.Button, ButtonProps>;

export type DividerBlock = BlockBase<typeof BlockType.Divider, DividerProps>;

export type SpacerBlock = BlockBase<typeof BlockType.Spacer, SpacerProps>;

export type HtmlBlock = BlockBase<typeof BlockType.Html, HtmlProps>;

export type SocialBlock = BlockBase<typeof BlockType.Social, SocialProps>;

export type MenuBlock = BlockBase<typeof BlockType.Menu, MenuProps>;

export type VideoBlock = BlockBase<typeof BlockType.Video, VideoProps>;

export type TableBlock = BlockBase<typeof BlockType.Table, TableProps>;

export type FieldBlock = BlockBase<typeof BlockType.Field, FieldProps>;

export type RepeaterBlock = BlockBase<typeof BlockType.Repeater, RepeaterProps>;

export type TimerBlock = BlockBase<typeof BlockType.Timer, TimerProps>;

export type CustomBlock = BlockBase<typeof BlockType.Custom, CustomProps>;

export type Block =
  | TextBlock
  | HeadingBlock
  | ImageBlock
  | ButtonBlock
  | DividerBlock
  | SpacerBlock
  | HtmlBlock
  | SocialBlock
  | MenuBlock
  | VideoBlock
  | TableBlock
  | FieldBlock
  | RepeaterBlock
  | TimerBlock
  | CustomBlock;

export type BlockOf<T extends BlockType> = Extract<Block, { type: T }>;

export type PropsOf<T extends BlockType> = BlockOf<T>['props'];

/** Metadata stored with a design. */
export interface DesignMeta {
  /**
   * The subject line; merge tags allowed. This is its only home: the editor's
   * Email settings edit it, translations translate it (content key "email.subject")
   * and renderRequest sends it.
   */
  subject?: string;
  [key: string]: unknown;
}

export interface EmailDesign {
  schemaVersion: typeof SCHEMA_VERSION;
  body: BodyProps;
  rows: Row[];
  /** Repeating groups (containers of consecutive rows), by id. */
  groups?: Record<string, RowGroup>;
  /** The theme this design follows. Without one, the design's own values are used as they are. */
  theme?: ThemeRef | null;
  /** The subject line and free metadata (importer warnings, source, etc). */
  meta?: DesignMeta;
  /**
   * Other language versions of this email, by language code ("de", "ar-AE").
   * The design itself is the default language (body.lang).
   */
  translations?: Record<string, LanguageVersion>;
  /** What the author said about the data this email needs, on top of what is inferred from its merge tags. */
  contract?: ContractOverrides;
}

/** One extra language: its own words, links and images by content key (see getContent). */
export interface LanguageVersion {
  /** Display name, e.g. "Deutsch". */
  name?: string;
  /** Overrides the direction implied by the language code. */
  direction?: Direction;
  /** text = the translation; source = the default-language value it was made from (to spot outdated ones). */
  content: Record<string, { text: unknown; source: unknown }>;
}

/** Author notes on the data contract, by data path ("item.status", "company.name", "item.children[].qty"). */
export interface ContractOverrides {
  fields?: Record<string, { required?: boolean; description?: string; example?: string; type?: string }>;
}

export interface DesignChange {
  kind: DesignChangeKind;
  node: ChangeTarget;
  /** Id of the row or block (missing for body and theme). */
  id?: string;
  /** Block type for block changes ("text", "button"...). */
  blockType?: string;
  /** Row number, from 1, in the newer design (the older one for removals). */
  row?: number;
  /** Prop names that changed, for "changed". */
  props?: string[];
  /** For translation changes: the language code ("de"). */
  language?: string;
  /** For translation changes: the content keys that changed ("b_x1.html", "email.subject"). */
  keys?: string[];
  /** One sentence: "Button text changed in row 2". */
  summary: string;
}

export type NodeRef =
  | { kind: typeof NodeKind.Body }
  | { kind: typeof NodeKind.Row; rowId: string }
  | { kind: typeof NodeKind.Column; rowId: string; columnId: string }
  | { kind: typeof NodeKind.Block; blockId: string };

export interface BlockLocation {
  rowIndex: number;
  columnIndex: number;
  blockIndex: number;
  row: Row;
  column: Column;
  block: Block;
}

export interface RowRun {
  /** Group id, or null for a row outside any group. */
  group: string | null;
  rows: Row[];
  start: number;
}

export interface ExportJsonOptions {
  /** Indent the JSON (default true). */
  pretty?: boolean;
}

export interface ImportJsonResult {
  design: EmailDesign;
  /** Things that were repaired or defaulted while reading (old versions, missing ids). */
  warnings: string[];
  /** Problems left after repair. Empty when the design is valid. */
  issues: ValidationIssue[];
}

export type BlockTypeName = keyof typeof BlockPropsSchemas;

export interface ValidationIssue {
  path: string;
  message: string;
}
