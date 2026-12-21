/**
 * Named values for every fixed set of strings mailblock uses.
 *
 * Each enum is a plain object plus a type of the same name, so you can write
 * `BlockType.Button` or the string `'button'`: both type-check, and designs stay
 * plain JSON. Add new values here, never as string unions in other files.
 */

/** The values of an enum, as a non-empty tuple (for zod and loops). */
export const enumValues = <T extends Record<string, string>>(e: T) => Object.values(e) as [T[keyof T], ...T[keyof T][]];

/** Whether a string is one of an enum's values. */
export const isEnumValue = <T extends Record<string, string>>(e: T, v: unknown): v is T[keyof T] => typeof v === 'string' && (Object.values(e) as string[]).includes(v);

// ---- Design ----------------------------------------------------------------

/** Every kind of block a design can hold. */
export const BlockType = {
  Text: 'text',
  Heading: 'heading',
  Image: 'image',
  Button: 'button',
  Divider: 'divider',
  Spacer: 'spacer',
  Html: 'html',
  Social: 'social',
  Menu: 'menu',
  Video: 'video',
  Table: 'table',
  Field: 'field',
  Repeater: 'repeater',
  Timer: 'timer',
  Custom: 'custom',
} as const;
export type BlockType = (typeof BlockType)[keyof typeof BlockType];

/** Screen size an email is viewed on. */
export const Device = {
  Desktop: 'desktop',
  Mobile: 'mobile',
} as const;
export type Device = (typeof Device)[keyof typeof Device];

/** Text direction. */
export const Direction = {
  Ltr: 'ltr',
  Rtl: 'rtl',
} as const;
export type Direction = (typeof Direction)[keyof typeof Direction];

/** Horizontal alignment. */
export const Align = {
  Left: 'left',
  Center: 'center',
  Right: 'right',
} as const;
export type Align = (typeof Align)[keyof typeof Align];

/** Horizontal alignment for text, which can also justify. */
export const TextAlign = {
  Left: 'left',
  Center: 'center',
  Right: 'right',
  Justify: 'justify',
} as const;
export type TextAlign = (typeof TextAlign)[keyof typeof TextAlign];

/** Vertical alignment. */
export const VAlign = {
  Top: 'top',
  Middle: 'middle',
  Bottom: 'bottom',
} as const;
export type VAlign = (typeof VAlign)[keyof typeof VAlign];

/** Line style for borders and dividers. */
export const BorderStyle = {
  Solid: 'solid',
  Dashed: 'dashed',
  Dotted: 'dotted',
} as const;
export type BorderStyle = (typeof BorderStyle)[keyof typeof BorderStyle];

/** Networks the social block has icons for. */
export const SocialNetwork = {
  Facebook: 'facebook',
  X: 'x',
  Instagram: 'instagram',
  Linkedin: 'linkedin',
  Youtube: 'youtube',
  Tiktok: 'tiktok',
  Pinterest: 'pinterest',
  Github: 'github',
  Whatsapp: 'whatsapp',
  Web: 'web',
  Email: 'email',
} as const;
export type SocialNetwork = (typeof SocialNetwork)[keyof typeof SocialNetwork];

/** Shape of social icons. */
export const SocialShape = {
  Circle: 'circle',
  Square: 'square',
  Rounded: 'rounded',
} as const;
export type SocialShape = (typeof SocialShape)[keyof typeof SocialShape];

/** Layout direction for menus and social icons. */
export const Orientation = {
  Horizontal: 'horizontal',
  Vertical: 'vertical',
} as const;
export type Orientation = (typeof Orientation)[keyof typeof Orientation];

/** How a field value is displayed. Auto picks by field type. */
export const FieldRenderer = {
  Auto: 'auto',
  Text: 'text',
  Number: 'number',
  Date: 'date',
  DateRange: 'dateRange',
  Pill: 'pill',
  Chips: 'chips',
  Link: 'link',
  Rating: 'rating',
  Progress: 'progress',
  Boolean: 'boolean',
  Person: 'person',
  Image: 'image',
  Address: 'address',
  Color: 'color',
} as const;
export type FieldRenderer = (typeof FieldRenderer)[keyof typeof FieldRenderer];

/** Where a field block puts its label. */
export const LabelPosition = {
  None: 'none',
  Left: 'left',
  Top: 'top',
} as const;
export type LabelPosition = (typeof LabelPosition)[keyof typeof LabelPosition];

/** Totals a repeater column can show. */
export const AggregateFn = {
  Sum: 'sum',
  Avg: 'avg',
  Min: 'min',
  Max: 'max',
  Count: 'count',
} as const;
export type AggregateFn = (typeof AggregateFn)[keyof typeof AggregateFn];

/** How a repeater lays out items. */
export const RepeaterLayout = {
  Table: 'table',
  List: 'list',
} as const;
export type RepeaterLayout = (typeof RepeaterLayout)[keyof typeof RepeaterLayout];

/** Marker style for list layouts. */
export const ListStyle = {
  Bullets: 'bullets',
  Numbers: 'numbers',
  Plain: 'plain',
} as const;
export type ListStyle = (typeof ListStyle)[keyof typeof ListStyle];

/** Comparison used by a display condition rule. */
export const ConditionOp = {
  Eq: 'eq',
  Neq: 'neq',
  Contains: 'contains',
  NotContains: 'notContains',
  Empty: 'empty',
  NotEmpty: 'notEmpty',
  Gt: 'gt',
  Gte: 'gte',
  Lt: 'lt',
  Lte: 'lte',
  IsDone: 'isDone',
  IsNotDone: 'isNotDone',
} as const;
export type ConditionOp = (typeof ConditionOp)[keyof typeof ConditionOp];

/** Whether all or any condition rules must hold. */
export const ConditionMatch = {
  All: 'all',
  Any: 'any',
} as const;
export type ConditionMatch = (typeof ConditionMatch)[keyof typeof ConditionMatch];

/** Sort order. */
export const SortDirection = {
  Asc: 'asc',
  Desc: 'desc',
} as const;
export type SortDirection = (typeof SortDirection)[keyof typeof SortDirection];

/** Number formats. */
export const NumberStyle = {
  Number: 'number',
  Currency: 'currency',
  Percent: 'percent',
  Compact: 'compact',
  Unit: 'unit',
  Accounting: 'accounting',
} as const;
export type NumberStyle = (typeof NumberStyle)[keyof typeof NumberStyle];

/** How a row repeats: not at all, on its own, or with the other rows of its group. */
export const RepeatMode = {
  Off: 'off',
  Row: 'row',
  Rows: 'rows',
} as const;
export type RepeatMode = (typeof RepeatMode)[keyof typeof RepeatMode];

/** The parts of a design a selection or issue can point at. */
export const NodeKind = {
  Body: 'body',
  Row: 'row',
  Group: 'group',
  Column: 'column',
  Block: 'block',
} as const;
export type NodeKind = (typeof NodeKind)[keyof typeof NodeKind];

/** What happened to a part of the design between two versions. */
export const DesignChangeKind = {
  Added: 'added',
  Removed: 'removed',
  Changed: 'changed',
  Moved: 'moved',
} as const;
export type DesignChangeKind = (typeof DesignChangeKind)[keyof typeof DesignChangeKind];

/** Which part of the design a change is about. */
export const ChangeTarget = {
  Body: 'body',
  Row: 'row',
  Block: 'block',
  Group: 'group',
  Theme: 'theme',
  Subject: 'subject',
  Translation: 'translation',
  Contract: 'contract',
} as const;
export type ChangeTarget = (typeof ChangeTarget)[keyof typeof ChangeTarget];

/** What caused a change to the editor's design, as onChange reports it. */
export const ChangeSource = {
  /** Someone edited the design in the editor. */
  Edit: 'edit',
  Undo: 'undo',
  Redo: 'redo',
} as const;
export type ChangeSource = (typeof ChangeSource)[keyof typeof ChangeSource];

/** Which part of the editor an error reported through onError came from. */
export const EditorErrorSource = {
  /** onUploadImage rejected. */
  Upload: 'upload',
  /** onSave rejected. */
  Save: 'save',
  /** onSaveComponent rejected, or a component couldn't be inserted or detached. */
  Component: 'component',
  /** A component, theme or version couldn't be loaded from your catalog or version source. */
  Load: 'load',
  /** The preview couldn't be rendered. */
  Render: 'render',
} as const;
export type EditorErrorSource = (typeof EditorErrorSource)[keyof typeof EditorErrorSource];

/** Start or end of a list. */
export const Edge = {
  Start: 'start',
  End: 'end',
} as const;
export type Edge = (typeof Edge)[keyof typeof Edge];

/** How strictly imported JSON is checked. */
export const ImportPolicy = {
  Off: 'off',
  Warn: 'warn',
  Strict: 'strict',
} as const;
export type ImportPolicy = (typeof ImportPolicy)[keyof typeof ImportPolicy];

// ---- Data ------------------------------------------------------------------

/** Field types mailblock knows how to show. A data source may send others (see FieldType). */
export const KnownFieldType = {
  Text: 'text',
  LongText: 'long_text',
  RichText: 'rich_text',
  Number: 'number',
  Status: 'status',
  Date: 'date',
  Datetime: 'datetime',
  DateRange: 'date_range',
  Time: 'time',
  Boolean: 'boolean',
  Rating: 'rating',
  Progress: 'progress',
  Breakdown: 'breakdown',
  Email: 'email',
  Phone: 'phone',
  Link: 'link',
  Location: 'location',
  Country: 'country',
  Color: 'color',
  Id: 'id',
  Audit: 'audit',
  Duration: 'duration',
  People: 'people',
  Tags: 'tags',
  Files: 'files',
  Relation: 'relation',
  Lookup: 'lookup',
} as const;
export type KnownFieldType = (typeof KnownFieldType)[keyof typeof KnownFieldType];

/** Whether a person reference is a person or a team. */
export const PersonKind = {
  Person: 'person',
  Team: 'team',
} as const;
export type PersonKind = (typeof PersonKind)[keyof typeof PersonKind];

/** Side a currency or unit symbol goes on. */
export const SymbolPosition = {
  Left: 'left',
  Right: 'right',
} as const;
export type SymbolPosition = (typeof SymbolPosition)[keyof typeof SymbolPosition];

/** How a currency is written. */
export const CurrencyDisplay = {
  Symbol: 'symbol',
  NarrowSymbol: 'narrowSymbol',
  Code: 'code',
  Name: 'name',
} as const;
export type CurrencyDisplay = (typeof CurrencyDisplay)[keyof typeof CurrencyDisplay];

/** How a unit is written. */
export const UnitDisplay = {
  Short: 'short',
  Long: 'long',
  Narrow: 'narrow',
} as const;
export type UnitDisplay = (typeof UnitDisplay)[keyof typeof UnitDisplay];

/** How a data path is used in the email. */
export const ContractUse = {
  Text: 'text',
  Link: 'link',
  Image: 'image',
  Field: 'field',
  List: 'list',
  Condition: 'condition',
  Date: 'date',
} as const;
export type ContractUse = (typeof ContractUse)[keyof typeof ContractUse];

/** Format filters a merge tag can carry: {{item.date | date: "long"}}. */
export const FormatFilter = {
  Date: 'date',
  Number: 'number',
  Currency: 'currency',
  Percent: 'percent',
  Compact: 'compact',
  Unit: 'unit',
  Accounting: 'accounting',
  Default: 'default',
  Upper: 'upper',
  Lower: 'lower',
  Capitalize: 'capitalize',
} as const;
export type FormatFilter = (typeof FormatFilter)[keyof typeof FormatFilter];

/** Named date formats. */
export const DateStyle = {
  Short: 'short',
  Medium: 'medium',
  Long: 'long',
  Full: 'full',
  Iso: 'iso',
  Relative: 'relative',
  Time: 'time',
  ShortTime: 'short-time',
  MediumTime: 'medium-time',
  LongTime: 'long-time',
  FullTime: 'full-time',
  MonthYear: 'month-year',
  DayMonth: 'day-month',
  Weekday: 'weekday',
  Year: 'year',
} as const;
export type DateStyle = (typeof DateStyle)[keyof typeof DateStyle];

// ---- Rendering -------------------------------------------------------------

/** Template languages an email can be exported to. */
export const TemplateLanguage = {
  Liquid: 'liquid',
  Handlebars: 'handlebars',
} as const;
export type TemplateLanguage = (typeof TemplateLanguage)[keyof typeof TemplateLanguage];

/** What to do when a linked component or version is missing. */
export const MissingComponentPolicy = {
  Error: 'error',
  Skip: 'skip',
} as const;
export type MissingComponentPolicy = (typeof MissingComponentPolicy)[keyof typeof MissingComponentPolicy];

// ---- Checks ----------------------------------------------------------------

/** What is wrong with a link. */
export const LinkProblem = {
  Empty: 'empty',
  Invalid: 'invalid',
} as const;
export type LinkProblem = (typeof LinkProblem)[keyof typeof LinkProblem];

/** How serious a problem is. */
export const IssueLevel = {
  Error: 'error',
  Warning: 'warning',
  Info: 'info',
} as const;
export type IssueLevel = (typeof IssueLevel)[keyof typeof IssueLevel];

/** What a quality issue is about. */
export const IssueCode = {
  ImageAlt: 'image-alt',
  ImageSrc: 'image-src',
  LinkEmpty: 'link-empty',
  LinkInvalid: 'link-invalid',
  Contrast: 'contrast',
  ImageRatio: 'image-ratio',
  Size: 'size',
  Preheader: 'preheader',
  MergeTag: 'merge-tag',
  HeadingOrder: 'heading-order',
  TimerEnd: 'timer-end',
  EmptyRow: 'empty-row',
  NarrowColumns: 'narrow-columns',
  LinkText: 'link-text',
  Lang: 'lang',
  TableHeader: 'table-header',
  SmallText: 'small-text',
  TapTarget: 'tap-target',
  Translation: 'translation',
} as const;
export type IssueCode = (typeof IssueCode)[keyof typeof IssueCode];

/** Email clients the compatibility check knows. */
export const ClientId = {
  AppleMail: 'apple-mail',
  IosMail: 'ios-mail',
  GmailWeb: 'gmail-web',
  GmailApp: 'gmail-app',
  OutlookWindows: 'outlook-windows',
  OutlookNew: 'outlook-new',
  OutlookMac: 'outlook-mac',
  OutlookMobile: 'outlook-mobile',
  Yahoo: 'yahoo',
  Samsung: 'samsung',
  Thunderbird: 'thunderbird',
} as const;
export type ClientId = (typeof ClientId)[keyof typeof ClientId];

// ---- Design functions ------------------------------------------------------

/** Error codes thrown by design functions. */
export const ErrorCode = {
  NotFound: 'not_found',
  InvalidInput: 'invalid_input',
  InvalidPosition: 'invalid_position',
  NotAllowed: 'not_allowed',
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

/** Kinds of editable content a design exposes. */
export const ContentKind = {
  Text: 'text',
  RichText: 'richText',
  Url: 'url',
  ImageUrl: 'imageUrl',
  List: 'list',
  Table: 'table',
  DateTime: 'dateTime',
  Values: 'values',
} as const;
export type ContentKind = (typeof ContentKind)[keyof typeof ContentKind];

/** Which fields the Languages panel lists. */
export const TranslationFilter = {
  Todo: 'todo',
  All: 'all',
} as const;
export type TranslationFilter = (typeof TranslationFilter)[keyof typeof TranslationFilter];

/** Whether a translated field is missing, outdated or done. */
export const TranslationState = {
  Missing: 'missing',
  Outdated: 'outdated',
  Done: 'done',
} as const;
export type TranslationState = (typeof TranslationState)[keyof typeof TranslationState];

// ---- HTML utilities --------------------------------------------------------

/** Where in the HTML a merge tag sits. */
export const TagWhere = {
  Text: 'text',
  Url: 'url',
  Attribute: 'attribute',
  Subject: 'subject',
} as const;
export type TagWhere = (typeof TagWhere)[keyof typeof TagWhere];

/** What to do with merge tags that have no value. */
export const MissingTagPolicy = {
  Keep: 'keep',
  Remove: 'remove',
} as const;
export type MissingTagPolicy = (typeof MissingTagPolicy)[keyof typeof MissingTagPolicy];

/** Kinds of links found in email HTML. */
export const LinkKind = {
  Anchor: 'anchor',
  Area: 'area',
  VmlButton: 'vml-button',
  Vml: 'vml',
  Outlook: 'outlook',
  Text: 'text',
} as const;
export type LinkKind = (typeof LinkKind)[keyof typeof LinkKind];

/** Why a link was flagged as unsafe. */
export const UnsafeLinkReason = {
  Script: 'script',
  File: 'file',
  Data: 'data',
} as const;
export type UnsafeLinkReason = (typeof UnsafeLinkReason)[keyof typeof UnsafeLinkReason];

// ---- Themes ----------------------------------------------------------------

/** Groups of theme tokens. */
export const TokenGroup = {
  Color: 'color',
  Font: 'font',
  Size: 'size',
  Radius: 'radius',
  Weight: 'weight',
  LineHeight: 'lineHeight',
} as const;
export type TokenGroup = (typeof TokenGroup)[keyof typeof TokenGroup];

// ---- Editor ----------------------------------------------------------------

/** Editor colour scheme. */
export const EditorColorScheme = {
  Light: 'light',
  Dark: 'dark',
  System: 'system',
} as const;
export type EditorColorScheme = (typeof EditorColorScheme)[keyof typeof EditorColorScheme];

/** Editor spacing. */
export const Density = {
  Comfortable: 'comfortable',
  Compact: 'compact',
} as const;
export type Density = (typeof Density)[keyof typeof Density];

/** Palette group a block appears in. */
export const BlockGroup = {
  Content: 'content',
  Data: 'data',
} as const;
export type BlockGroup = (typeof BlockGroup)[keyof typeof BlockGroup];

/** Input kinds for custom block settings. */
export const CustomFieldKind = {
  Text: 'text',
  Textarea: 'textarea',
  Number: 'number',
  Color: 'color',
  Image: 'image',
  Url: 'url',
  Select: 'select',
  Toggle: 'toggle',
} as const;
export type CustomFieldKind = (typeof CustomFieldKind)[keyof typeof CustomFieldKind];

/** Tabs in the editor sidebar. */
export const SidebarTab = {
  Blocks: 'blocks',
  Rows: 'rows',
  Layers: 'layers',
} as const;
export type SidebarTab = (typeof SidebarTab)[keyof typeof SidebarTab];

/** Side panels the editor can open. */
export const EditorPanel = {
  Check: 'check',
  Languages: 'languages',
  Data: 'data',
  Versions: 'versions',
} as const;
export type EditorPanel = (typeof EditorPanel)[keyof typeof EditorPanel];

/** Tabs in the preview dialog. */
export const PreviewTab = {
  Email: 'email',
  Html: 'html',
  Text: 'text',
  Template: 'template',
} as const;
export type PreviewTab = (typeof PreviewTab)[keyof typeof PreviewTab];

/** Colour schemes the preview can simulate. */
export const PreviewScheme = {
  Light: 'light',
  Dark: 'dark',
  Inverted: 'inverted',
} as const;
export type PreviewScheme = (typeof PreviewScheme)[keyof typeof PreviewScheme];

/** Icons the editor draws. Replace any of them through config.icons. */
export const EditorIcon = {
  Undo: 'undo',
  Redo: 'redo',
  Desktop: 'desktop',
  Mobile: 'mobile',
  CustomWidth: 'customWidth',
  Check: 'check',
  Preview: 'preview',
  Drag: 'drag',
  MoveUp: 'moveUp',
  MoveDown: 'moveDown',
  Duplicate: 'duplicate',
  Delete: 'delete',
  SaveRow: 'saveRow',
  Lock: 'lock',
  Linked: 'linked',
  Group: 'group',
  Expand: 'expand',
  Collapse: 'collapse',
  Data: 'data',
  Blocks: 'blocks',
  Settings: 'settings',
  Close: 'close',
  Error: 'error',
  Warning: 'warning',
  Info: 'info',
  Keyboard: 'keyboard',
  History: 'history',
  Search: 'search',
  Globe: 'globe',
  DataContract: 'dataContract',
  More: 'more',
  ChevronDown: 'chevronDown',
  SampleData: 'sampleData',
  Fullscreen: 'fullscreen',
  Plus: 'plus',
  Minus: 'minus',
  Link: 'link',
  ClearFormat: 'clearFormat',
  Repeat: 'repeat',
  Row: 'row',
  AlignLeft: 'alignLeft',
  AlignCenter: 'alignCenter',
  AlignRight: 'alignRight',
  AlignJustify: 'alignJustify',
} as const;
export type EditorIcon = (typeof EditorIcon)[keyof typeof EditorIcon];

/** Drawers the editor opens on narrow screens. */
export const EditorDrawer = {
  Sidebar: 'sidebar',
  Inspector: 'inspector',
} as const;
export type EditorDrawer = (typeof EditorDrawer)[keyof typeof EditorDrawer];

/** Which format controls a merge tag gets. */
export const FormatKind = {
  Date: 'date',
  Number: 'number',
  Text: 'text',
} as const;
export type FormatKind = (typeof FormatKind)[keyof typeof FormatKind];

/** Device choices in the Hide on control. */
export const DeviceChoice = {
  All: 'all',
  Desktop: 'desktop',
  Mobile: 'mobile',
} as const;
export type DeviceChoice = (typeof DeviceChoice)[keyof typeof DeviceChoice];
