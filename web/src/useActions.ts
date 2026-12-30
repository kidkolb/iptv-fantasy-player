import { useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import type { HideRequest, HideResult, Item, Kind, Page } from '../../shared/types.ts';
import { api } from './api.ts';
import { FAVORITES } from './useCatalog.ts';

/** Stars an item, updating loaded lists in place: fetching every loaded page again would be wasteful. */
export function useFavorite(accountId: string, kind: Kind) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (r: { id: string; favorite: boolean }) => api(`/accounts/${accountId}/${kind}/favorites`, { method: 'POST', body: r }),
    onSuccess: async (_r, { id, favorite }) => {
      const mark = <T extends Item>(i: T): T => (i.id === id ? { ...i, favorite } : i);
      client.setQueriesData<InfiniteData<Page<Item>>>({ queryKey: ['catalog', accountId, kind, 'items'] }, (d) =>
        d && { ...d, pages: d.pages.map((p) => ({ ...p, items: p.items.map(mark) })) });
      client.setQueryData<Item>(['item', accountId, kind, id], (d) => d && mark(d));
      await client.invalidateQueries({ predicate: ({ queryKey: k }) => k[0] === 'catalog' && k[1] === accountId && k[2] === kind && k[5] === FAVORITES });
    },
  });
}

/** Favorite categories come first in the list. */
export function useFavoriteCategory(accountId: string, kind: Kind) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (r: { id: string; favorite: boolean }) =>
      api(`/accounts/${accountId}/${kind}/favorites`, { method: 'POST', body: { ...r, target: 'categories' } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['catalog', accountId, kind, 'categories'] }),
  });
}

export function useHide(accountId: string, kind: Kind) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (r: HideRequest) => api<HideResult>(`/accounts/${accountId}/${kind}/hidden`, { method: 'POST', body: r }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['catalog', accountId, kind] }),
  });
}
