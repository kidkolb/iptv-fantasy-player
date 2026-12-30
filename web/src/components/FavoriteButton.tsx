import type { Item, Kind } from '../../../shared/types.ts';
import { useFavorite } from '../useActions.ts';

export function FavoriteButton({ accountId, kind, item, text = false }: { accountId: string; kind: Kind; item: Item; text?: boolean }) {
  const save = useFavorite(accountId, kind);
  const on = save.isPending ? save.variables.favorite : item.favorite;
  const label = on ? 'Remove from favorites' : 'Add to favorites';
  return (
    <button type="button" className={`star ${text ? 'with-text' : ''}`} aria-pressed={on} title={save.isError ? save.error.message : label}
      aria-label={text ? undefined : `Favorite: ${item.name}`} onClick={() => save.mutate({ id: item.id, favorite: !on })}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.2 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1L3.2 9.6l6.1-.8z" /></svg>
      {text && label}
    </button>
  );
}
