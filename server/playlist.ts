/**
 * Rewrites every address in an HLS playlist through `link`, so the browser fetches segments, keys
 * and variants from this server. Provider addresses often contain the login.
 */
export function rewritePlaylist(text: string, base: URL, link: (url: string) => string): string {
  const map = (uri: string) => {
    if (!URL.canParse(uri, base)) return null;
    const url = new URL(uri, base);
    return url.protocol === 'http:' || url.protocol === 'https:' ? link(url.href) : null;
  };
  return text
    .split(/\r?\n/)
    .map((line) => {
      if (line.trim() === '') return line;
      // Unusable addresses become empty rather than passing through unsealed.
      if (!line.startsWith('#')) return map(line.trim()) ?? '';
      if (!line.startsWith('#EXT')) return ''; // Comments can contain anything; drop them.
      return line.replace(/([A-Z0-9-]+)="([^"]*)"/g, (whole, name: string, value: string) => {
        const isUrl = name.endsWith('URI') || /^https?:/i.test(value);
        return !isUrl || value.startsWith('data:') ? whole : `${name}="${map(value) ?? ''}"`;
      });
    })
    .join('\n');
}
