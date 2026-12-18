import type { Block, BlockOf, BodyProps, Column, ColumnProps, EmailDesign, PropsOf, RepeaterColumn, Row, RowProps, TableStyle } from "../types/design";
import type { BlockType } from "../types/enums";
import {
  SCHEMA_VERSION
} from './version';
import { Align, BorderStyle, Direction, FieldRenderer, LabelPosition, ListStyle, Orientation, RepeaterLayout, SocialNetwork, SocialShape, TextAlign, VAlign } from '../types/enums';

let counter = 0;
/** Short unique id. Random part keeps ids unique across sessions and pastes. */
export function newId(prefix = 'n'): string {
  counter = (counter + 1) % 1679616;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${rand}${counter.toString(36)}`;
}

export const DEFAULT_FONT = 'Arial, Helvetica, sans-serif';

export const FONT_STACKS: { label: string; value: string }[] = [
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Helvetica', value: 'Helvetica, Arial, sans-serif' },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Tahoma', value: 'Tahoma, Verdana, sans-serif' },
  { label: 'Trebuchet MS', value: "'Trebuchet MS', Helvetica, sans-serif" },
  { label: 'Georgia', value: 'Georgia, Times, serif' },
  { label: 'Times New Roman', value: "'Times New Roman', Times, serif" },
  { label: 'Courier New', value: "'Courier New', Courier, monospace" },
  { label: 'Lucida Sans', value: "'Lucida Sans Unicode', 'Lucida Grande', sans-serif" },
];

export function defaultBody(): BodyProps {
  return {
    width: 600,
    backgroundColor: '#f2f3f5',
    contentBackgroundColor: '#ffffff',
    fontFamily: DEFAULT_FONT,
    fontSize: 14,
    textColor: '#1f2328',
    linkColor: '#0a66c2',
    linkUnderline: true,
    preheader: '',
    direction: Direction.Ltr,
    customCss: '',
  };
}

export function defaultRowProps(): RowProps {
  return {
    backgroundColor: '',
    contentBackgroundColor: '',
    backgroundImage: '',
    padding: '0px',
    stackOnMobile: true,
    fullWidth: false,
    borderRadius: 0,
  };
}

export function defaultColumnProps(): ColumnProps {
  return {
    backgroundColor: '',
    padding: '0px',
    border: null,
    borderRadius: 0,
    verticalAlign: VAlign.Top,
  };
}

export function defaultTableStyle(): TableStyle {
  return {
    headerBackground: '#f2f3f5',
    headerColor: '#1f2328',
    headerFontWeight: 700,
    borderColor: '#d9dce1',
    borderWidth: 1,
    stripe: true,
    stripeColor: '#fafbfc',
    fontSize: 13,
    color: '#1f2328',
    cellPadding: '8px 10px',
  };
}

const common = { padding: '10px', backgroundColor: '' };

export function defaultProps<T extends BlockType>(type: T): PropsOf<T> {
  const p: { [K in BlockType]: PropsOf<K> } = {
    text: {
      ...common,
      html: '<p>Write something here. Use merge tags like {{item.name}}.</p>',
      fontFamily: '',
      fontSize: 14,
      color: '',
      align: TextAlign.Left,
      lineHeight: 1.5,
      letterSpacing: 0,
    },
    heading: {
      ...common,
      html: 'Heading',
      level: 1,
      fontFamily: '',
      fontSize: 26,
      fontWeight: 700,
      color: '',
      align: TextAlign.Left,
      lineHeight: 1.3,
      letterSpacing: 0,
    },
    image: {
      ...common,
      src: '',
      alt: '',
      href: '',
      width: 0,
      align: Align.Center,
      borderRadius: 0,
    },
    button: {
      ...common,
      text: 'Get started',
      href: '',
      align: Align.Center,
      buttonColor: '#0a66c2',
      textColor: '#ffffff',
      fontSize: 14,
      fontWeight: 600,
      innerPadding: '14px 24px',
      borderRadius: 6,
      fullWidth: false,
      border: null,
    },
    divider: {
      ...common,
      color: '#d9dce1',
      thickness: 1,
      style: BorderStyle.Solid,
      widthPercent: 100,
      align: Align.Center,
    },
    spacer: { ...common, padding: '0px', height: 24 },
    html: { ...common, html: '<div style="text-align:center">Custom HTML</div>' },
    social: {
      ...common,
      icons: [
        { network: SocialNetwork.Facebook, href: 'https://facebook.com/' },
        { network: SocialNetwork.X, href: 'https://x.com/' },
        { network: SocialNetwork.Linkedin, href: 'https://linkedin.com/' },
        { network: SocialNetwork.Instagram, href: 'https://instagram.com/' },
      ],
      iconSize: 28,
      spacing: 6,
      align: Align.Center,
      shape: SocialShape.Circle,
    },
    menu: {
      ...common,
      items: [
        { text: 'Home', href: 'https://' },
        { text: 'Blog', href: 'https://' },
        { text: 'Contact', href: 'https://' },
      ],
      align: Align.Center,
      fontSize: 14,
      color: '',
      separator: '|',
      layout: Orientation.Horizontal,
      itemPadding: '4px 10px',
    },
    video: { ...common, url: '', thumbnail: '', alt: 'Watch the video', width: 0, align: Align.Center },
    table: {
      ...common,
      ...defaultTableStyle(),
      showHeader: true,
      headers: ['Column 1', 'Column 2'],
      rows: [
        ['Cell', 'Cell'],
        ['Cell', 'Cell'],
      ],
    },
    field: {
      ...common,
      path: 'name',
      renderer: FieldRenderer.Auto,
      format: {},
      label: '',
      labelPosition: LabelPosition.None,
      prefix: '',
      suffix: '',
      fallback: '',
      fontFamily: '',
      fontSize: 14,
      color: '',
      labelColor: '#6b7280',
      align: Align.Left,
      fontWeight: 400,
    },
    repeater: {
      ...common,
      ...defaultTableStyle(),
      source: { kind: 'children' },
      filter: null,
      sort: null,
      limit: 50,
      moreText: 'and {{count}} more',
      layout: RepeaterLayout.Table,
      columns: [defaultRepeaterColumn('name', 'Name')],
      showHeader: true,
      showTotals: false,
      totalsLabel: 'Total',
      emptyText: 'Nothing to show.',
      listTemplate: '{{item.name}}',
      listStyle: ListStyle.Bullets,
      align: Align.Left,
    },
    timer: {
      ...common,
      endAt: '',
      timezone: '',
      imageUrl: '',
      showDays: true,
      showSeconds: false,
      labels: { days: 'Days', hours: 'Hours', minutes: 'Minutes', seconds: 'Seconds' },
      digitBackground: '#1f2328',
      digitColor: '#ffffff',
      labelColor: '#6b7280',
      fontSize: 28,
      align: Align.Center,
      expiredText: 'This offer has ended.',
      width: 0,
    },
    custom: { ...common, kind: '', values: {} },
  };
  return structuredCloneSafe(p[type]) as unknown as PropsOf<T>;
}

export function defaultRepeaterColumn(path: string, header: string): RepeaterColumn {
  return {
    id: newId('rc'),
    header,
    path,
    renderer: FieldRenderer.Auto,
    format: {},
    align: Align.Left,
    width: 0,
    aggregate: null,
    hideOnMobile: false,
  };
}

export function createBlock<T extends BlockType>(type: T, props?: Partial<PropsOf<T>>): BlockOf<T> {
  return {
    id: newId('b'),
    type,
    props: { ...defaultProps(type), ...(props ?? {}) },
  } as unknown as BlockOf<T>;
}

export function createColumn(blocks: Block[] = []): Column {
  return { id: newId('c'), props: defaultColumnProps(), blocks };
}

export function createRow(cells: number[] = [1], blocksPerColumn: Block[][] = []): Row {
  return {
    id: newId('r'),
    cells: [...cells],
    columns: cells.map((_, i) => createColumn(blocksPerColumn[i] ?? [])),
    props: defaultRowProps(),
  };
}

export function createDesign(rows: Row[] = []): EmailDesign {
  return { schemaVersion: SCHEMA_VERSION, body: defaultBody(), rows };
}

/** Common column layouts offered in the "Columns" palette (Unlayer parity). */
export const ROW_LAYOUTS: number[][] = [
  [1],
  [1, 1],
  [1, 2],
  [2, 1],
  [1, 1, 1],
  [1, 1, 1, 1],
];

function structuredCloneSafe<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** Deep clone with fresh ids (duplicate / paste / saved rows). */
export function cloneWithNewIds<T extends Row | Column | Block>(node: T): T {
  const copy = structuredCloneSafe(node) as any;
  const walk = (n: any) => {
    if (n.cells && n.columns) {
      n.id = newId('r');
      n.columns.forEach(walk);
    } else if (n.blocks) {
      n.id = newId('c');
      n.blocks.forEach(walk);
    } else if (n.type) {
      n.id = newId('b');
      if (n.type === 'repeater') n.props.columns.forEach((c: any) => (c.id = newId('rc')));
    }
  };
  walk(copy);
  return copy as T;
}
