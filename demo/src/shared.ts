/** Things every page of the demo shares: sample data, custom blocks, fonts, downloads. */
import type { RenderData } from '../../src/types';
import type { CustomBlockDef, FontOption, MergeTag } from '../../src/editor';
import { dealSchema, renderData } from '../../test/fixtures/deal';
import { CustomFieldKind } from "../../src/types/enums";

export { dealSchema };

/** The record a real app would send with each email: one deal, its line items and contacts. */
export const sampleData: RenderData = renderData;
/** What the canvas shows for merge tags (locale and time zone come from the email's settings). */
export const editorSample = (() => {
  const { locale: _l, timezone: _z, ...rest } = renderData;
  return rest;
})();

export const extraTags: MergeTag[] = [{ value: 'unsubscribe_url', label: 'Unsubscribe link', group: 'Sending' }];

/** A picture served next to the demo, so emails show a real image. */
export const imageUrl = (name: string) => new URL(`${import.meta.env.BASE_URL}${name}`, location.href).href;

/** Example plugin block: a promo code box with its own fields. */
export const CUSTOM_BLOCKS: CustomBlockDef[] = [
  {
    kind: 'promo-code',
    label: 'Promo code',
    icon: '🏷',
    defaults: { title: 'Your discount code', code: 'WELCOME10', note: 'Valid until {{item.close_date}}', color: '#3b5bdb' },
    fields: [
      { key: 'title', label: 'Title', kind: CustomFieldKind.Text },
      { key: 'code', label: 'Code', kind: CustomFieldKind.Text },
      { key: 'note', label: 'Note', kind: CustomFieldKind.Text, hint: 'Merge tags work here' },
      { key: 'color', label: 'Colour', kind: CustomFieldKind.Color },
    ],
    // A table cell, not a div: Outlook for Windows only pads and borders table cells.
    toHtml: (v, ctx) =>
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>` +
      `<td align="center" style="border:2px dashed ${ctx.resolve(v.color)};border-radius:8px;padding:16px;text-align:center;">` +
      `<div style="font-size:13px;color:#4b5563;">${ctx.resolve(v.title)}</div>` +
      `<div style="font-size:26px;line-height:34px;font-weight:700;letter-spacing:3px;color:${ctx.resolve(v.color)};margin:6px 0;">${ctx.resolve(v.code)}</div>` +
      `<div style="font-size:12px;color:#4b5563;">${ctx.resolve(v.note)}</div></td></tr></table>`,
  },
];

/** The same blocks as the renderer needs them, for previews, thumbnails and downloads. */
export const RENDERERS = Object.fromEntries(CUSTOM_BLOCKS.map((d) => [d.kind, { toHtml: d.toHtml, toMjml: d.toMjml }]));

export const FONTS: FontOption[] = [
  { label: 'Inter (web font)', value: 'Inter, Arial, Helvetica, sans-serif', url: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap' },
  { label: 'Playfair Display (web font)', value: "'Playfair Display', Georgia, serif", url: 'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;700&display=swap' },
];

/** Demo only: images stay in the browser as data URLs. A real app uploads them and returns a URL. */
export const uploadImage = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });

export function download(name: string, body: string | Uint8Array, type: string) {
  const url = URL.createObjectURL(new Blob([body as BlobPart], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'template';

export function relativeTime(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  if (s < 45) return 'just now';
  if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
  if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
  return rtf.format(-Math.round(s / 86400), 'day');
}
