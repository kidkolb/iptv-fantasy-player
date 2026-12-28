import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import type { Category, Item, Kind, Page } from '../../shared/types.ts';
import { api } from './api.ts';

const PAGE = 60;
/** Stands in for a category id in the URL. */
export const FAVORITES = '*favorites';

/** Category and search live in the URL, so back, reload and sharing a view between devices all work. */
export function useCatalog(accountId: string, kind: Kind, manage = false) {
  const [params, setParams] = useSearchParams();
  const category = params.get('cat') ?? '';
  const q = params.get('q') ?? '';
  const client = useQueryClient();

  const set = (key: 'cat' | 'q', value: string) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (value) next.set(key, value); else next.delete(key);
    return next;
  }, { replace: true });

  const categories = useQuery({
    queryKey: ['catalog', accountId, kind, 'categories', manage],
    queryFn: ({ signal }) => api<Category[]>(`/accounts/${accountId}/${kind}/categories?manage=${manage}`, { signal }),
  });

  const items = useInfiniteQuery({
    queryKey: ['catalog', accountId, kind, 'items', manage, category, q],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => {
      const query = new URLSearchParams({ offset: String(pageParam), limit: String(PAGE) });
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
    list: items.data?.pages.flatMap((p) => p.items) ?? [],
    hidden: items.data?.pages[0]?.hidden ?? 0,
    total: items.data?.pages[0]?.total ?? 0,
    filtered: category !== '' || q !== '',
  };
}
