/**
 * Plain-text version of a rendered email, for the text/plain part of a
 * multipart message. Works on the final HTML so repeats, conditions and
 * merge tags are already resolved.
 */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', bull: '•', hellip: '…', copy: '©', reg: '®', trade: '™', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

export function htmlToText(html: string): string {
  let s = String(html ?? '');
  s = s.replace(/<head[\s\S]*?<\/head>/i, '');
  // Content for everyone but Outlook (<!--[if !mso]><!-->…<!--<![endif]-->) stays; Outlook-only copies go.
  s = s.replace(/<!--\[if [^\]<]*\]><!-->/gi, '').replace(/<!--<!\[endif\]-->/gi, '');
  s = s.replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, '').replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<(style|script|title)\b[\s\S]*?<\/\1>/gi, '');
  // Hidden blocks: the preheader and mobile-only duplicates.
  s = s.replace(/<div[^>]*style="[^"]*display:\s*none[^"]*"[^>]*>[\s\S]*?<\/div>/gi, '');
  s = s.replace(/<img\b[^>]*alt="([^"]+)"[^>]*>/gi, (_m, alt: string) => alt).replace(/<img\b[^>]*>/gi, '');
  s = s.replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, inner: string) => {
    const label = decode(inner.replace(/<[^>]+>/g, '')).trim();
    const url = decode(href).trim();
    if (!url || url === '#' || url.startsWith('#')) return label;
    if (!label || label === url || `mailto:${label}` === url || `tel:${label}` === url) return url.replace(/^mailto:/, '');
    return `${label} (${url})`;
  });
  s = s.replace(/<h[1-4]\b[^>]*>([\s\S]*?)<\/h[1-4]>/gi, (_m, t: string) => `\n\n${t}\n`);
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<li\b[^>]*>/gi, '\n- ');
  s = s.replace(/<\/(p|div|li|tr|table|ul|ol|blockquote)>/gi, '\n');
  s = s.replace(/<\/(td|th)>/gi, '\t');
  s = s.replace(/<[^>]+>/g, '');
  s = decode(s);
  const lines = s
    .split('\n')
    .map((l) =>
      l
        .split('\t')
        .map((c) => c.replace(/[  ]+/g, ' ').trim())
        .filter(Boolean)
        .join(' | ')
    );
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
