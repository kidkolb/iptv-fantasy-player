const parts = (v: string) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number);

/** The version of a GitHub release that is newer than ours and has a Fire TV app, or null. */
export function newer(release: unknown, ours: string): string | null {
  const r = release as { tag_name?: unknown; assets?: { name?: unknown }[] } | null;
  if (typeof r?.tag_name !== 'string' || !Array.isArray(r.assets) || !r.assets.some((a) => a?.name === 'IPTV-Player-FireTV.apk')) return null;
  const a = parts(r.tag_name), b = parts(ours);
  if (!a || !b) return null;
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i]! > b[i]! ? a.join('.') : null;
}
