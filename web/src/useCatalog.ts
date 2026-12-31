import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import type { Category, Item, Kind, Page } from '../../shared/types.ts';
import { api } from './api.ts';
import { TV } from './tv/mode.ts';

/** Rows of channels are only drawn near the screen, so more of them can be fetched ahead. */
const PAGE = 60, CHANNELS = 180;
/** On a TV the lists only change here, and asking again means every page that was scrolled through. */
const fresh = { staleTime: TV ? Infinity : 5 * 60_000 };
/** Stands in for a category id in the URL. */
export const FAVORITES = '*favorites';

/** Category and search live in the URL, so back, reload and sharing a view between devices all work. */
export function useCatalog(accountId: string, kind: Kind, manage = false) {
  const [params, setParams] = useSearchParams();
  const category = params.get('cat') ?? '';
  const q = params.get('q') ?? '';
  const client = useQueryClient();
  const size = kind === 'live' && !manage ? CHANNELS : PAGE;

  const set = (key: 'cat' | 'q', value: string) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (value) next.set(key, value); else next.delete(key);
    return next;
  }, { replace: true });

  const categories = useQuery({
    ...fresh,
    queryKey: ['catalog', accountId, kind, 'categories', manage],
    queryFn: ({ signal }) => api<Category[]>(`/accounts/${accountId}/${kind}/categories?manage=${manage}`, { signal }),
  });

  const items = useInfiniteQuery({
    ...fresh,
    queryKey: ['catalog', accountId, kind, 'items', manage, category, q],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => {
      const query = new URLSearchParams({ offset: String(pageParam), limit: String(size) });
      if (category === FAVORITES) query.set('favorites', 'true');
      else if (category) query.set('category', category);
      if (manage) query.set('manage', 'true');
      if (q) query.set('q', q);
      return api<Page<Item>>(`/accounts/${accountId}/${kind}?${query}`, { signal });
    },
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.items.length, 0);
      return last.items.length > 0 && loaded < last.total ? loaded : undefined;
    },
  });

  const refresh = useMutation({
    mutationFn: () => api(`/accounts/${accountId}/${kind}/refresh`, { method: 'POST' }),
    onSuccess: () => client.resetQueries({ queryKey: ['catalog', accountId, kind] }),
  });

  return {
    onFavorites: category === FAVORITES,
    category, q, categories, items, refresh,
    setCategory: (v: string) => set('cat', v),
    setSearch: (v: string) => set('q', v),
    pages: items.data?.pages.map((p) => p.items) ?? [],
    hidden: items.data?.pages[0]?.hidden ?? 0,
    total: items.data?.pages[0]?.total ?? 0,
    filtered: category !== '' || q !== '',
  };
}
