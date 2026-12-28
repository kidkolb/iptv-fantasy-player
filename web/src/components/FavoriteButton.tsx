import { useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import type { Item, Kind, Page } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { FAVORITES } from '../useCatalog.ts';

export function FavoriteButton({ accountId, kind, item, text = false }: { accountId: string; kind: Kind; item: Item; text?: boolean }) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (favorite: boolean) =>
      api(`/accounts/${accountId}/${kind}/favorites`, { method: 'POST', body: { id: item.id, favorite } }),
    onSuccess: async (_r, favorite) => {
      // Update loaded lists in place: fetching every loaded page again would be wasteful.
      const mark = <T extends Item>(i: T): T => (i.id === item.id ? { ...i, favorite } : i);
      client.setQueriesData<InfiniteData<Page<Item>>>({ queryKey: ['catalog', accountId, kind, 'items'] }, (d) =>
        d && { ...d, pages: d.pages.map((p) => ({ ...p, items: p.items.map(mark) })) });
      client.setQueryData<Item>(['item', accountId, kind, item.id], (d) => d && mark(d));
      await client.invalidateQueries({ predicate: ({ queryKey: k }) => k[0] === 'catalog' && k[1] === accountId && k[2] === kind && k[5] === FAVORITES });
    },
  });
  const on = save.isPending ? save.variables : item.favorite;
  const label = on ? 'Remove from favorites' : 'Add to favorites';
  return (
    <button type="button" className={`star ${text ? 'with-text' : ''}`} aria-pressed={on} title={save.isError ? save.error.message : label}
      aria-label={text ? undefined : `Favorite: ${item.name}`} onClick={() => save.mutate(!on)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.2 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1L3.2 9.6l6.1-.8z" /></svg>
      {text && label}
    </button>
  );
}
