/**
 * Email client support check. Looks at the rendered HTML (and the design)
 * for features that some mail apps drop, and says which apps and what the
 * reader sees there. The support data is a hand-kept summary of what
 * caniemail.com and client testing report; it covers the features this
 * builder can produce, plus what custom HTML and CSS can bring in.
 */
import type { EmailDesign } from '../schema/types';

export type ClientId =
  | 'apple-mail'
  | 'ios-mail'
  | 'gmail-web'
  | 'gmail-app'
  | 'outlook-windows'
  | 'outlook-new'
  | 'outlook-mac'
  | 'outlook-mobile'
  | 'yahoo'
  | 'samsung'
  | 'thunderbird';

export const CLIENTS: Record<ClientId, string> = {
  'apple-mail': 'Apple Mail (macOS)',
  'ios-mail': 'Mail on iPhone and iPad',
  'gmail-web': 'Gmail (web)',
  'gmail-app': 'Gmail apps (Android, iOS)',
  'outlook-windows': 'Outlook for Windows (Word engine: 2013–2021, classic 365)',
  'outlook-new': 'New Outlook for Windows and Outlook.com',
  'outlook-mac': 'Outlook for Mac',
  'outlook-mobile': 'Outlook apps (iOS, Android)',
  yahoo: 'Yahoo Mail and AOL',
  samsung: 'Samsung Email',
  thunderbird: 'Thunderbird',
};

export interface CompatIssue {
  feature: string;
  level: 'error' | 'warning' | 'info';
  clients: ClientId[];
  /** What the reader sees in those clients, and what to do. */
  message: string;
  /** How many times it was found. */
  count: number;
}

export interface CompatReport {
  issues: CompatIssue[];
  /** Issues per client, for a client-by-client view. */
  byClient: Record<ClientId, { name: string; errors: number; warnings: number; infos: number }>;
}

interface Rule {
  feature: string;
  level: CompatIssue['level'];
  clients: ClientId[];
  message: string;
  find: (html: string, design?: EmailDesign) => number;
}

const count = (re: RegExp) => (html: string) => (html.match(re) ?? []).length;
/** Style declarations only (attributes and <style> blocks), not text. */
const styles = (html: string) =>
  [...html.matchAll(/style="([^"]*)"/gi)].map((m) => m[1]).join(';') + ';' + [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => withoutDarkRules(m[1])).join('\n');

/** Dark-mode rules only reach clients that support them, so they don't count against Outlook on Windows. */
function withoutDarkRules(css: string): string {
  let out = css;
  for (;;) {
    const i = out.search(/@media[^{]*prefers-color-scheme/);
    if (i < 0) break;
    let depth = 0;
    let j = out.indexOf('{', i);
    for (; j < out.length; j++) {
      if (out[j] === '{') depth++;
      else if (out[j] === '}' && --depth === 0) break;
    }
    out = out.slice(0, i) + out.slice(j + 1);
  }
  return out.replace(/\[data-ogsc\][^{]*\{[^}]*\}/g, '');
}
const inStyles = (re: RegExp) => (html: string) => (styles(html).match(re) ?? []).length;
const OUTLOOK_WORD: ClientId[] = ['outlook-windows'];

const RULES: Rule[] = [
  {
    feature: 'Rounded corners',
    level: 'info',
    clients: OUTLOOK_WORD,
    message: 'Corners show square. Buttons and cards still work.',
    find: (h) => inStyles(/border-radius\s*:\s*(?!0(px)?\b)[\d.]+/gi)(h),
  },
  {
    feature: 'Semi-transparent colours (rgba)',
    level: 'warning',
    clients: OUTLOOK_WORD,
    message: 'rgba() colours are ignored, so borders or backgrounds may disappear. Use solid hex colours for anything that matters.',
    find: inStyles(/rgba\(/gi),
  },
  {
    feature: 'Web fonts',
    level: 'info',
    clients: ['gmail-web', 'gmail-app', 'outlook-windows', 'outlook-new', 'yahoo', 'outlook-mobile'],
    message: 'The fallback font in the stack is used (Outlook on Windows gets it forced, so no Times New Roman).',
    find: (h) => count(/<link[^>]+fonts\.|@import\s+url\([^)]*fonts|@font-face/gi)(h),
  },
  {
    feature: 'Dark mode colours (prefers-color-scheme)',
    level: 'info',
    clients: ['gmail-web', 'gmail-app', 'yahoo', 'outlook-windows'],
    message: 'Your dark colours are not used. Gmail apps and Outlook invert colours themselves; check the Inverted preview.',
    find: count(/prefers-color-scheme:\s*dark/gi),
  },
  {
    feature: 'SVG images',
    level: 'error',
    clients: ['gmail-web', 'gmail-app', 'outlook-windows', 'outlook-new', 'yahoo'],
    message: 'The image does not show. Export it as PNG.',
    find: count(/<img[^>]+src="[^"]+\.svg(\?[^"]*)?"/gi),
  },
  {
    feature: 'WebP images',
    level: 'error',
    clients: ['outlook-windows'],
    message: 'The image does not show. Use PNG or JPG.',
    find: count(/<img[^>]+src="[^"]+\.webp(\?[^"]*)?"/gi),
  },
  {
    feature: 'Images embedded as data: URLs',
    level: 'error',
    clients: ['gmail-web', 'gmail-app', 'outlook-windows', 'outlook-new', 'yahoo'],
    message: 'The image is blocked or stripped. Upload it and use an https:// URL.',
    find: count(/<img[^>]+src="data:/gi),
  },
  {
    feature: 'Animated GIFs',
    level: 'info',
    clients: OUTLOOK_WORD,
    message: 'Only the first frame shows; make sure it works as a still.',
    find: count(/<img[^>]+src="[^"]+\.gif(\?[^"]*)?"/gi),
  },
  {
    feature: 'Images over plain http://',
    level: 'warning',
    clients: ['apple-mail', 'ios-mail', 'gmail-web', 'outlook-new', 'yahoo'],
    message: 'Mixed content: some clients block or warn. Use https://.',
    find: count(/<img[^>]+src="http:\/\//gi),
  },
  {
    feature: 'Flexbox or grid layout (custom HTML/CSS)',
    level: 'error',
    clients: ['outlook-windows', 'gmail-app', 'yahoo'],
    message: 'The layout falls apart. Use rows and columns from the builder instead.',
    find: inStyles(/display\s*:\s*(inline-)?(flex|grid)/gi),
  },
  {
    feature: 'CSS position / float (custom HTML/CSS)',
    level: 'warning',
    clients: ['outlook-windows', 'gmail-web', 'gmail-app', 'outlook-new'],
    message: 'Ignored or removed; elements end up in normal flow.',
    find: inStyles(/position\s*:\s*(absolute|fixed|relative)|float\s*:\s*(left|right)/gi),
  },
  {
    feature: 'Padding on div or p (custom HTML)',
    level: 'warning',
    clients: OUTLOOK_WORD,
    message: 'Outlook for Windows only pads table cells, so the box loses its inner spacing. Put the content in a table cell (<td style="padding:…">) instead.',
    find: (h) => {
      const outside = h.replace(/<!--\[if mso[\s\S]*?<!\[endif\]-->/gi, '');
      return [...outside.matchAll(/<(div|p)\b[^>]*\sstyle="([^"]*)"/gi)].filter((m) => /(^|;)\s*padding(-(top|right|bottom|left))?\s*:\s*(?!0(px)?\s*(;|$))[^;]/i.test(m[2])).length;
    },
  },
  {
    feature: 'Box shadows',
    level: 'info',
    clients: ['outlook-windows', 'gmail-app', 'yahoo'],
    message: 'No shadow is drawn.',
    find: inStyles(/box-shadow\s*:/gi),
  },
  {
    feature: 'Opacity',
    level: 'info',
    clients: ['outlook-windows'],
    message: 'Shown fully opaque.',
    find: inStyles(/(^|;|\s)opacity\s*:\s*(?!1\b)[\d.]+/gi),
  },
  {
    feature: 'Hover effects',
    level: 'info',
    clients: ['gmail-app', 'outlook-windows', 'ios-mail', 'outlook-mobile', 'samsung'],
    message: 'No hover change (touch screens and Outlook). Never put content only in a hover state.',
    find: count(/:hover/gi),
  },
  {
    feature: 'Embedded <video>',
    level: 'warning',
    clients: ['gmail-web', 'gmail-app', 'outlook-windows', 'outlook-new', 'yahoo', 'outlook-mobile', 'samsung'],
    message: 'Only Apple Mail plays it. Use the Video block, which shows a linked thumbnail everywhere.',
    find: count(/<video\b/gi),
  },
  {
    feature: 'Forms',
    level: 'error',
    clients: ['gmail-web', 'gmail-app', 'outlook-windows', 'outlook-new', 'yahoo', 'outlook-mobile'],
    message: 'Removed or not submittable. Link to a web page instead.',
    find: count(/<form\b/gi),
  },
  {
    feature: 'Scripts, iframes, embeds',
    level: 'error',
    clients: Object.keys(CLIENTS) as ClientId[],
    message: 'Stripped by every client and a spam signal. Remove them.',
    find: count(/<(script|iframe|object|embed)\b/gi),
  },
  {
    feature: 'Background images on content',
    level: 'warning',
    clients: OUTLOOK_WORD,
    message: 'Only row backgrounds get the Outlook (VML) fallback; others show the background colour. Keep text readable on the colour alone.',
    find: (h) => {
      const all = inStyles(/background(-image)?\s*:[^;]*url\(/gi)(h);
      const vml = count(/<v:(rect|image|fill)\b/gi)(h);
      return Math.max(0, all - vml);
    },
  },
  {
    feature: 'Style blocks over 16 KB',
    level: 'error',
    clients: ['gmail-web', 'gmail-app'],
    message: 'Gmail drops <style> blocks over 16 KB, so responsive and dark mode rules are lost. Trim custom CSS.',
    find: (h) => [...h.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].filter((m) => new TextEncoder().encode(m[1]).length > 16 * 1024).length,
  },
  {
    feature: 'Email over 102 KB',
    level: 'error',
    clients: ['gmail-web', 'gmail-app'],
    message: 'Gmail clips the message after about 102 KB and hides the rest (often the unsubscribe link) behind "View entire message".',
    find: (h) => (new TextEncoder().encode(h).length > 102 * 1024 ? 1 : 0),
  },
  {
    feature: 'Images without alt text',
    level: 'warning',
    clients: Object.keys(CLIENTS) as ClientId[],
    message: 'Screen readers read the file name, and blocked images leave an empty box. Add alt text, or alt="" for decoration.',
    find: (h) => [...h.matchAll(/<img\b[^>]*>/gi)].filter((m) => !/\salt="/i.test(m[0])).length,
  },
  {
    feature: 'No html lang',
    level: 'warning',
    clients: Object.keys(CLIENTS) as ClientId[],
    message: 'Screen readers guess the language and may read it wrongly. Set lang when rendering.',
    find: (h) => (/<html[^>]*\slang="(?!und")[a-z]/i.test(h) ? 0 : 1),
  },
];

/** Check rendered HTML against the support data. */
export function checkClientSupport(html: string, design?: EmailDesign): CompatReport {
  const issues: CompatIssue[] = [];
  for (const r of RULES) {
    const n = r.find(html, design);
    if (n > 0) issues.push({ feature: r.feature, level: r.level, clients: r.clients, message: r.message, count: n });
  }
  const byClient = Object.fromEntries(
    (Object.keys(CLIENTS) as ClientId[]).map((id) => {
      const mine = issues.filter((i) => i.clients.includes(id));
      return [id, { name: CLIENTS[id], errors: mine.filter((i) => i.level === 'error').length, warnings: mine.filter((i) => i.level === 'warning').length, infos: mine.filter((i) => i.level === 'info').length }];
    })
  ) as CompatReport['byClient'];
  const order = { error: 0, warning: 1, info: 2 };
  issues.sort((a, b) => order[a.level] - order[b.level]);
  return { issues, byClient };
}
