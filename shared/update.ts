/** A newer version and the state of getting it, for the Update button of the Windows app. */
export interface UpdateState {
  version: string | null;
  state: 'idle' | 'downloading' | 'installing' | 'failed';
  percent: number;
  /** Whether the last look for a newer version got an answer. */
  checked: boolean;
}

export interface Asset { name: string; browser_download_url?: unknown; digest?: unknown; size?: unknown }

const parts = (v: string) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number);

/** What a GitHub release offers if it is newer than ours and has the file this edition needs, or null. */
export function newer(release: unknown, ours: string, file: (version: string) => string): { version: string; asset: Asset } | null {
  const r = release as { tag_name?: unknown; assets?: Asset[] } | null;
  const a = typeof r?.tag_name === 'string' ? parts(r.tag_name) : undefined, b = parts(ours);
  if (!a || !b || !Array.isArray(r?.assets)) return null;
  const i = a.findIndex((n, k) => n !== b[k]);
  if (i < 0 || a[i]! < b[i]!) return null;
  const version = a.join('.');
  const asset = r.assets.find((x) => x?.name === file(version));
  return asset ? { version, asset } : null;
}
