import type { Block, EmailDesign } from "../types/design";
import type { CustomBlockDef } from "../types/editor";
import React, { useEffect, useMemo, useState } from 'react';
import { safeImageUrl, safeUrl } from '../data/format';
import { blockPreviewHtml, videoThumbnail } from '../render/toMjml';
import { parseEnd, timerImageUrl } from '../render/timer';
import { updateBlockProps } from '../schema/ops';
import { useEditor, useWithin } from './context';
import { useIcon, useT } from './config';
import { RichText } from './RichText';
import { Align, BlockType, SocialShape } from '../types/enums';

const pad = (p?: string) => p || '0px';
/** Inner HTML of a preview wrapper div (text blocks style themselves). */
const previewInner = (html: string | null) => (html ? html.replace(/^<div[^>]*>/, '').replace(/<\/div>$/, '') : null);
const borderCss = (b: { width: number; style: string; color: string } | null | undefined) => (b && b.width ? `${b.width}px ${b.style} ${b.color}` : 'none');

const SOCIAL_COLORS: Record<string, string> = {
  facebook: '#3b5998',
  x: '#000000',
  instagram: '#e1306c',
  linkedin: '#0077b5',
  youtube: '#ff0000',
  tiktok: '#000000',
  pinterest: '#bd081c',
  github: '#333333',
  whatsapp: '#25d366',
  web: '#4a90d9',
  email: '#6b7280',
};
const SOCIAL_LETTER: Record<string, string> = { facebook: 'f', x: '𝕏', instagram: '◎', linkedin: 'in', youtube: '▶', tiktok: '♪', pinterest: 'P', github: 'gh', whatsapp: 'w', web: '🌐', email: '@' };

export function BlockView({ block, selected }: { block: Block; selected: boolean }) {
  const t = useT();
  const { design, data, update, readOnly, customBlocks } = useEditor();
  const body = design.body;
  const wrap: React.CSSProperties = { padding: pad((block.props as any).padding), backgroundColor: (block.props as any).backgroundColor || undefined };
  const within = useWithin();
  // Countdowns tick once a second on the canvas.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (block.type !== BlockType.Timer) return;
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [block.type]);
  // The canvas draws custom blocks with toHtml only (toMjml output is not HTML).
  const canvasRenderers = useMemo(() => {
    const out: Record<string, { toHtml: CustomBlockDef['toHtml'] }> = {};
    for (const [k, d] of Object.entries(customBlocks)) out[k] = { toHtml: d.toHtml };
    return out;
  }, [customBlocks]);
  const html = useMemo(
    () => blockPreviewHtml(block, design as EmailDesign, data, within, { customBlocks: canvasRenderers, now: new Date() }),
    [block, design.body, data, within, canvasRenderers, block.type === BlockType.Timer ? tick : 0]
  );

  const setHtml = (v: string) => update((d) => updateBlockProps(d, block.id, { html: v }), `text-${block.id}`);

  switch (block.type) {
    case BlockType.Text: {
      const p = block.props;
      const style: React.CSSProperties = {
        fontFamily: p.fontFamily || body.fontFamily,
        fontSize: p.fontSize,
        color: p.color || body.textColor,
        textAlign: p.align as any,
        lineHeight: p.lineHeight,
        letterSpacing: p.letterSpacing || undefined,
      };
      return (
        <div style={wrap}>
          {selected && !readOnly ? (
            <RichText html={p.html} onChange={setHtml} style={style} />
          ) : (
            <div style={style} className="mb-preview-html" dangerouslySetInnerHTML={{ __html: previewInner(html) ?? p.html }} />
          )}
        </div>
      );
    }
    case BlockType.Heading: {
      const p = block.props;
      const style: React.CSSProperties = {
        fontFamily: p.fontFamily || body.fontFamily,
        fontSize: p.fontSize,
        fontWeight: p.fontWeight,
        color: p.color || body.textColor,
        textAlign: p.align as any,
        lineHeight: p.lineHeight,
        letterSpacing: p.letterSpacing || undefined,
        margin: 0,
      };
      const tag = `h${p.level}` as 'h1';
      return (
        <div style={wrap}>
          {selected && !readOnly ? (
            <RichText html={p.html} onChange={setHtml} style={style} tag={tag} inline />
          ) : (
            React.createElement(tag, { style, className: 'mb-preview-html', dangerouslySetInnerHTML: { __html: html?.match(/<h\d[^>]*>([\s\S]*)<\/h\d>/)?.[1] ?? p.html } })
          )}
        </div>
      );
    }
    case BlockType.Image: {
      const p = block.props;
      const src = safeImageUrl(p.src);
      return (
        <div style={{ ...wrap, textAlign: p.align as any }}>
          {src ? (
            <img src={src} alt={p.alt} style={{ maxWidth: '100%', width: p.width ? p.width : '100%', borderRadius: p.borderRadius, display: 'inline-block', verticalAlign: 'top' }} />
          ) : p.src ? (
            <div className="mb-placeholder">{t('Image from {src}', { src: p.src })}</div>
          ) : (
            <div className="mb-placeholder mb-placeholder-image">
              <span>🖼</span>
              <span>{t('Add an image in its settings')}</span>
            </div>
          )}
        </div>
      );
    }
    case BlockType.Button: {
      const p = block.props;
      return (
        <div style={{ ...wrap, textAlign: p.align as any }}>
          <span
            style={{
              display: p.fullWidth ? 'block' : 'inline-block',
              background: p.buttonColor,
              color: p.textColor,
              fontSize: p.fontSize,
              fontWeight: p.fontWeight,
              padding: p.innerPadding,
              borderRadius: p.borderRadius,
              border: borderCss(p.border),
              fontFamily: body.fontFamily,
              textAlign: 'center',
              lineHeight: 1.2,
            }}
          >
            {p.text}
          </span>
        </div>
      );
    }
    case BlockType.Divider: {
      const p = block.props;
      const margin = p.align === Align.Left ? '0 auto 0 0' : p.align === Align.Right ? '0 0 0 auto' : '0 auto';
      return (
        <div style={wrap}>
          <div style={{ borderTop: `${p.thickness}px ${p.style} ${p.color}`, width: `${p.widthPercent}%`, margin }} />
        </div>
      );
    }
    case BlockType.Spacer:
      return <div style={{ height: block.props.height, backgroundColor: block.props.backgroundColor || undefined }} className="mb-spacer" />;
    case BlockType.Social: {
      const p = block.props;
      const radius = p.shape === SocialShape.Circle ? '50%' : p.shape === SocialShape.Rounded ? 6 : 0;
      return (
        <div style={{ ...wrap, textAlign: p.align as any }}>
          {p.icons.map((i, k) => (
            <span
              key={k}
              title={i.network}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: Align.Center,
                width: p.iconSize,
                height: p.iconSize,
                borderRadius: radius,
                background: SOCIAL_COLORS[i.network] ?? '#999',
                color: '#fff',
                fontSize: p.iconSize * 0.42,
                fontWeight: 700,
                margin: `0 ${p.spacing / 2}px`,
                fontFamily: 'Arial, sans-serif',
              }}
            >
              {SOCIAL_LETTER[i.network] ?? '•'}
            </span>
          ))}
        </div>
      );
    }
    case BlockType.Video: {
      const p = block.props;
      const thumb = safeImageUrl(p.thumbnail) || videoThumbnail(p.url);
      return (
        <div style={{ ...wrap, textAlign: p.align as any }}>
          {thumb ? (
            <div className="mb-video" style={{ width: p.width || '100%' }}>
              <img src={thumb} alt={p.alt} />
              <span className="mb-play">▶</span>
            </div>
          ) : (
            <div className="mb-placeholder mb-placeholder-image">
              <span>▶</span>
              <span>{t('Paste a YouTube or Vimeo link in the panel')}</span>
            </div>
          )}
        </div>
      );
    }
    case BlockType.Timer: {
      const p = block.props;
      if (p.imageUrl && !/\{\{/.test(p.endAt)) {
        const src = safeUrl(timerImageUrl(p, parseEnd(p.endAt, p.timezone)));
        return (
          <div style={{ ...wrap, textAlign: p.align as any }}>
            {src ? <img src={src} alt={t('Countdown')} style={{ maxWidth: '100%', width: p.width || undefined }} /> : <div className="mb-placeholder">{t('Countdown image')}</div>}
          </div>
        );
      }
      return <div className="mb-preview-html" style={{ fontFamily: body.fontFamily }} dangerouslySetInnerHTML={{ __html: html ?? '' }} />;
    }
    case BlockType.Custom: {
      if (!customBlocks[block.props.kind]) return <div className="mb-placeholder">{t('Unknown block “{kind}”. Register it with the customBlocks prop.', { kind: block.props.kind })}</div>;
      return <div className="mb-preview-html" style={{ fontFamily: body.fontFamily, color: body.textColor, fontSize: body.fontSize, lineHeight: 1.5 }} dangerouslySetInnerHTML={{ __html: html ?? '' }} />;
    }
    case BlockType.Repeater:
    case BlockType.Field:
      return (
        <div className="mb-data-block" data-kind={block.type}>
          <span className="mb-data-badge">{block.type === 'repeater' ? t('Repeats') : t('Field')}</span>
          <div className="mb-preview-html" style={{ fontFamily: body.fontFamily, color: body.textColor, fontSize: body.fontSize, lineHeight: 1.5 }} dangerouslySetInnerHTML={{ __html: html ?? '' }} />
        </div>
      );
    default:
      return <div className="mb-preview-html" style={{ fontFamily: body.fontFamily, color: body.textColor, fontSize: body.fontSize, lineHeight: 1.5 }} dangerouslySetInnerHTML={{ __html: html ?? '' }} />;
  }
}
