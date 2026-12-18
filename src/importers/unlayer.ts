/**
 * Unlayer design JSON (schemaVersion 16 from editor 1.7.x, up to 28 from the
 * latest editor) → EasyMails design.
 *
 * Every Unlayer tool we use maps to a native block. Anything we can't map is
 * kept as an HTML block (with the original HTML if the caller passes the
 * exported HTML chunk for it), and listed in `warnings`.
 */
import type { Device } from "../types/enums";
import type { Block, Border, Column, EmailDesign, Row } from "../types/design";
import type { UnlayerImportResult } from "../types/importers";
import { createDesign, defaultBody, defaultColumnProps, defaultProps, defaultRowProps, newId } from '../schema/defaults';
import { WarningText } from '../catalog';
import { Align, BlockType, BorderStyle, Direction, Orientation, SocialNetwork, SocialShape } from "../types/enums";

const num = (v: unknown, fallback = 0): number => {
  const n = parseFloat(String(v ?? ''));
  return isFinite(n) ? n : fallback;
};

const align = (v: unknown, fallback: Align = Align.Left): Align =>
  v === 'left' || v === 'center' || v === 'right' ? v : fallback;

const lineHeight = (v: unknown): number => {
  const s = String(v ?? '');
  if (s.endsWith('%')) return num(s) / 100 || 1.4;
  return num(s, 1.4) || 1.4;
};

function href(v: any): string {
  // Unlayer link values: { name: 'web'|'email'|'phone', values: { href, target, email, subject, phone } }
  if (!v) return '';
  if (typeof v === 'string') return v;
  const vals = v.values ?? {};
  if (v.name === 'email' && vals.email) {
    const q = [vals.subject && `subject=${encodeURIComponent(vals.subject)}`, vals.body && `body=${encodeURIComponent(vals.body)}`]
      .filter(Boolean)
      .join('&');
    return `mailto:${vals.email}${q ? `?${q}` : ''}`;
  }
  if (v.name === 'phone' && vals.phone) return `tel:${vals.phone}`;
  return vals.href ?? v.url ?? '';
}

function border(b: any): Border | null {
  if (!b) return null;
  const w = num(b.borderTopWidth ?? b.borderWidth);
  if (!w) return null;
  return {
    width: w,
    style: (b.borderTopStyle ?? b.borderStyle ?? BorderStyle.Solid) as Border['style'],
    color: b.borderTopColor ?? b.borderColor ?? '#cccccc',
  };
}

/** Plain text from Unlayer's Lexical cell JSON (latest editor's table tool). */
function lexicalText(json: unknown): string {
  try {
    const root = typeof json === 'string' ? JSON.parse(json) : json;
    const out: string[] = [];
    const walk = (n: any) => {
      if (!n) return;
      if (typeof n.text === 'string') out.push(n.text);
      (n.children ?? n.root?.children ?? []).forEach(walk);
      if (n.type === 'paragraph') out.push(' ');
    };
    walk(root.root ?? root);
    return out.join('').trim();
  } catch {
    return '';
  }
}

const NETWORKS: Record<string, SocialNetwork> = {
  facebook: SocialNetwork.Facebook,
  twitter: SocialNetwork.X,
  x: SocialNetwork.X,
  instagram: SocialNetwork.Instagram,
  linkedin: SocialNetwork.Linkedin,
  youtube: SocialNetwork.Youtube,
  tiktok: SocialNetwork.Tiktok,
  pinterest: SocialNetwork.Pinterest,
  github: SocialNetwork.Github,
  whatsapp: SocialNetwork.Whatsapp,
  email: SocialNetwork.Email,
};

/** Left + right padding in px of a CSS padding shorthand. */
function padX(p: unknown): number {
  const v = String(p ?? '').trim().split(/\s+/).map((x) => num(x));
  if (!v.length || !v[0]) return 0;
  const right = v[1] ?? v[0];
  const left = v[3] ?? right;
  return right + left;
}

function convertContent(c: any, warn: (m: string) => void, fallbackHtml?: (id: string) => string | undefined, columnPx = 600): Block | null {
  const v = c?.values ?? {};
  const padding = v.containerPadding ?? '10px';
  const hideOn = v.hideDesktop ? 'desktop' : v.hideMobile ? 'mobile' : null;
  const base = { id: newId('b'), ...(hideOn ? { hideOn } : {}) } as { id: string; hideOn?: Device };
  if (v.displayCondition) warn(WarningText.unlayerBlockCondition(v.displayCondition?.label ?? '', c.type));
  switch (c?.type) {
    case 'text':
    case 'paragraph':
      return {
        ...base,
        type: 'text',
        props: {
          ...defaultProps('text'),
          padding,
          html: v.text ?? v.html ?? '',
          fontFamily: v.fontFamily?.value ?? '',
          fontSize: num(v.fontSize, 14),
          color: v.color ?? '',
          align: (['left', 'center', 'right', 'justify'].includes(v.textAlign) ? v.textAlign : 'left') as any,
          lineHeight: lineHeight(v.lineHeight),
          letterSpacing: num(v.letterSpacing),
        },
      };
    case 'heading':
      return {
        ...base,
        type: 'heading',
        props: {
          ...defaultProps('heading'),
          padding,
          html: v.text ?? '',
          level: (Math.min(4, Math.max(1, num(String(v.headingType ?? 'h1').replace('h', ''), 1))) as 1 | 2 | 3 | 4),
          fontFamily: v.fontFamily?.value ?? '',
          fontSize: num(v.fontSize, 22),
          fontWeight: num(v.fontWeight, 700),
          color: v.color ?? '',
          align: align(v.textAlign),
          lineHeight: lineHeight(v.lineHeight),
          letterSpacing: num(v.letterSpacing),
        },
      };
    case 'image': {
      const src = v.src ?? {};
      const autoWidth = src.autoWidth !== false;
      const maxPct = String(src.maxWidth ?? '').endsWith('%') ? num(src.maxWidth) : 0;
      return {
        ...base,
        type: 'image',
        props: {
          ...defaultProps('image'),
          padding,
          src: src.url ?? '',
          alt: v.altText ?? '',
          href: href(v.action),
          // Unlayer sizes a fixed-width image as a % of its column (maxWidth), never wider than the picture itself.
          width: autoWidth
            ? 0
            : maxPct
              ? Math.round(Math.min(src.width || Infinity, ((columnPx - padX(padding)) * maxPct) / 100))
              : num(src.width),
          align: align(v.textAlign, Align.Center),
        },
      };
    }
    case 'button': {
      const colors = v.buttonColors ?? {};
      return {
        ...base,
        type: 'button',
        props: {
          ...defaultProps('button'),
          padding,
          text: String(v.text ?? '').replace(/<[^>]+>/g, '').trim() || 'Button',
          href: href(v.href),
          align: align(v.textAlign, Align.Center),
          buttonColor: colors.backgroundColor ?? '#0a66c2',
          textColor: colors.color ?? '#ffffff',
          fontSize: num(v.fontSize, 14),
          // Unlayer leaves the weight out for a regular-weight button.
          fontWeight: num(v.fontWeight, 400),
          innerPadding: v.padding ?? '10px 20px',
          borderRadius: num(v.borderRadius, 4),
          fullWidth: v.size?.autoWidth === false && String(v.size?.width ?? '') === '100%',
          border: border(v.border),
        },
      };
    }
    case 'divider':
      return {
        ...base,
        type: 'divider',
        props: {
          ...defaultProps('divider'),
          padding,
          color: v.border?.borderTopColor ?? '#d9dce1',
          thickness: num(v.border?.borderTopWidth, 1),
          style: (v.border?.borderTopStyle ?? BorderStyle.Solid) as Border['style'],
          widthPercent: num(v.width, 100),
          align: align(v.textAlign, Align.Center),
        },
      };
    case 'html':
      return { ...base, type: 'html', props: { ...defaultProps('html'), padding, html: v.html ?? '' } };
    case 'social': {
      const icons = (v.icons?.icons ?? []).map((i: any) => ({
        network: NETWORKS[String(i.name ?? '').toLowerCase()] ?? SocialNetwork.Web,
        href: i.url ?? '',
      }));
      return {
        ...base,
        type: 'social',
        props: {
          ...defaultProps('social'),
          padding,
          icons,
          iconSize: num(v.iconSize, 32),
          spacing: num(v.spacing, 5),
          align: align(v.align, Align.Center),
          shape: String(v.icons?.iconType ?? 'circle').includes('square') ? SocialShape.Square : SocialShape.Circle,
        },
      };
    }
    case 'menu':
      return {
        ...base,
        type: 'menu',
        props: {
          ...defaultProps('menu'),
          padding,
          items: (v.menu?.items ?? []).map((i: any) => ({ text: i.text ?? '', href: href(i.link) })),
          align: align(v.align, Align.Center),
          fontSize: num(v.fontSize, 14),
          color: v.linkColor ?? v.textColor ?? '',
          separator: v.separator ?? '',
          // Unlayer draws separators in the text colour and links in the link colour.
          ...(v.separator && v.textColor && v.linkColor && v.textColor !== v.linkColor ? { separatorColor: v.textColor } : {}),
          layout: v.layout === 'vertical' ? Orientation.Vertical : Orientation.Horizontal,
          itemPadding: v.padding ?? '5px 15px',
        },
      };
    case 'video':
      return {
        ...base,
        type: 'video',
        props: {
          ...defaultProps('video'),
          padding,
          url: v.video?.url ?? '',
          thumbnail: v.video?.thumbnail ?? '',
        },
      };
    case 'table': {
      const t = v.table ?? {};
      const headers = (t.headers?.[0]?.cells ?? []).map((cell: any) => lexicalText(cell.textJson) || cell.text || '');
      const rows = (t.rows ?? []).map((r: any) => (r.cells ?? []).map((cell: any) => lexicalText(cell.textJson) || cell.text || ''));
      return {
        ...base,
        type: 'table',
        props: {
          ...defaultProps('table'),
          padding,
          showHeader: v.enableHeader !== false && headers.length > 0,
          headers: headers.length ? headers : Array.from({ length: num(v.columns, 2) }, (_, i) => `Column ${i + 1}`),
          rows: rows.length ? rows : [Array.from({ length: num(v.columns, 2) }, () => '')],
          headerBackground: v.headerBackgroundColor ?? '#f2f3f5',
          stripe: !!v.stripedRows,
          stripeColor: v.stripedRowsBackgroundColor ?? '#fafbfc',
        },
      };
    }
    default: {
      const html = fallbackHtml?.(c?.id);
      warn(WarningText.unlayerNoEquivalent(c?.type, !html));
      return {
        ...base,
        type: 'html',
        props: {
          ...defaultProps('html'),
          padding,
          html: html ?? `<!-- Unlayer ${String(c?.type).replace(/[^a-z_]/gi, '')} block: rebuild it with native blocks -->`,
        },
      };
    }
  }
}

export function importUnlayerDesign(
  unlayer: any,
  options: { fallbackHtml?: (contentId: string) => string | undefined } = {}
): UnlayerImportResult {
  const warnings: string[] = [];
  const warn = (m: string) => {
    if (!warnings.includes(m)) warnings.push(m);
  };
  const stats = { rows: 0, blocks: 0, converted: 0, fallback: 0 };
  const design = createDesign();
  const bv = unlayer?.body?.values ?? {};
  design.body = {
    ...defaultBody(),
    width: num(bv.contentWidth, 600) || 600,
    backgroundColor: bv.backgroundColor || '#ffffff',
    contentBackgroundColor: '',
    fontFamily: bv.fontFamily?.value ?? defaultBody().fontFamily,
    textColor: bv.textColor ?? '#000000',
    linkColor: bv.linkStyle?.linkColor ?? '#0000ee',
    linkUnderline: bv.linkStyle?.linkUnderline !== false,
    preheader: bv.preheaderText ?? '',
    direction: bv.textDirection === 'rtl' ? Direction.Rtl : Direction.Ltr,
  };
  const rowsIn: any[] = [
    ...(unlayer?.body?.headers ?? []),
    ...(unlayer?.body?.rows ?? []),
    ...(unlayer?.body?.footers ?? []),
  ];
  design.rows = rowsIn.map((r): Row => {
    stats.rows++;
    const rv = r?.values ?? {};
    if (rv.displayCondition) warn(WarningText.unlayerRowCondition(rv.displayCondition?.label ?? ''));
    const cells: number[] = Array.isArray(r?.cells) && r.cells.length ? r.cells.map((n: unknown) => num(n, 1)) : [1];
    const cellSum = cells.reduce((a, b) => a + b, 0) || 1;
    const columns: Column[] = cells.map((cell, i) => {
      const col = r?.columns?.[i] ?? {};
      const cv = col.values ?? {};
      const columnPx = (design.body.width * cell) / cellSum - padX(cv.padding);
      const blocks = (col.contents ?? []).flatMap((c: any) => {
        stats.blocks++;
        const b = convertContent(c, warn, options.fallbackHtml, columnPx);
        if (!b) return [];
        if (b.type === BlockType.Html && c?.type !== 'html') stats.fallback++;
        else stats.converted++;
        return [b];
      });
      return {
        id: newId('c'),
        props: {
          ...defaultColumnProps(),
          backgroundColor: cv.backgroundColor ?? '',
          padding: cv.padding ?? '0px',
          border: border(cv.border),
          borderRadius: num(cv.borderRadius),
        },
        blocks,
      };
    });
    const hideOn = rv.hideDesktop ? 'desktop' : rv.hideMobile ? 'mobile' : null;
    const bgImage = rv.backgroundImage?.url ?? '';
    return {
      id: newId('r'),
      cells,
      columns,
      ...(hideOn ? { hideOn } : {}),
      props: {
        ...defaultRowProps(),
        backgroundColor: rv.backgroundColor ?? '',
        contentBackgroundColor: rv.columnsBackgroundColor ?? '',
        backgroundImage: bgImage,
        padding: rv.padding ?? '0px',
        fullWidth: !!rv.backgroundImage?.fullWidth && !!bgImage,
      },
    };
  });
  design.meta = { importedFrom: 'unlayer', unlayerSchemaVersion: unlayer?.schemaVersion ?? null };
  return { design, warnings, stats };
}
