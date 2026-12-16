/**
 * Small allow-list sanitiser for rich text coming from the editor. It runs on
 * the server too, so it has no DOM dependency. The HTML block is the one place
 * raw markup is allowed (it is the user's own template), but even there we
 * remove scripts and event handlers.
 */

const ALLOWED_TAGS = new Set([
  'p', 'br', 'span', 'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'sub', 'sup',
  'a', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'code', 'div', 'font', 'small',
]);
const ALLOWED_ATTRS = new Set(['href', 'target', 'rel', 'style', 'title', 'color', 'align', 'dir']);

export function stripDangerous(html: string): string {
  return String(html ?? '')
    .replace(/<\s*(script|style|iframe|object|embed|form|input|button|textarea|select|meta|link|base)\b[\s\S]*?(<\/\s*\1\s*>|\/?>)/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*("|')\s*(javascript|vbscript|data):[^"']*\2/gi, '$1="#"');
}

/** Keep only inline formatting tags and safe attributes. */
export function sanitizeRichText(html: string): string {
  const cleaned = stripDangerous(html).replace(/<!--[\s\S]*?-->/g, '');
  // A quoted attribute may hold ">" (a mailto like "Support <help@x.com>"), so tags are matched quote-aware.
  return cleaned.replace(/<\/?([a-zA-Z0-9]+)((?:[^>"']|"[^"]*"|'[^']*')*)>/g, (whole, tag: string, attrs: string) => {
    const t = tag.toLowerCase();
    if (!ALLOWED_TAGS.has(t)) return '';
    if (whole.startsWith('</')) return `</${t}>`;
    const kept: string[] = [];
    attrs.replace(/([a-zA-Z-:]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g, (_m, name: string, _q, d, s, u) => {
      const n = name.toLowerCase();
      if (!ALLOWED_ATTRS.has(n)) return '';
      let v = String(d ?? s ?? u ?? '');
      if (n === 'href' && !/^(https?:|mailto:|tel:|#|\{\{)/i.test(v.trim())) v = '#';
      // "mailto:Support <help@x.com>?subject=…" → "mailto:help@x.com?subject=…": not every mail app reads a display name.
      if (n === 'href') v = v.replace(/^(\s*mailto:)[^<?]*<([^>@\s]+@[^>\s]+)>/i, '$1$2');
      if (n === 'style') v = v.replace(/expression\s*\(|url\s*\(\s*['"]?\s*javascript:/gi, '');
      kept.push(`${n}="${v.replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}"`);
      return '';
    });
    const selfClose = /\/\s*$/.test(attrs) || t === 'br';
    return `<${t}${kept.length ? ' ' + kept.join(' ') : ''}${selfClose && t === 'br' ? '' : ''}>`;
  });
}
