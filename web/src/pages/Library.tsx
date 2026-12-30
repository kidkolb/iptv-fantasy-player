import { Link, useParams } from 'react-router';
import { Art, Categories, Empty, ErrorNotice, Loading, MoreButton, NoMatches, SearchBox } from '../components/ui.tsx';
import { useMenus } from '../components/ContextMenu.tsx';
import { FavoriteButton } from '../components/FavoriteButton.tsx';
import { useCatalog } from '../useCatalog.ts';
import { AllHidden, ManageLink, RefreshLink } from './Live.tsx';

/** The poster grid shared by movies and series. */
export function Library({ kind }: { kind: 'movies' | 'series' }) {
  const { accountId = '' } = useParams();
  const c = useCatalog(accountId, kind);
  const menus = useMenus(accountId, kind, c);
  const title = kind === 'movies' ? 'Movies' : 'Series';

  if (c.items.isSuccess && c.total === 0 && c.hidden > 0 && !c.filtered) return <main className="page"><AllHidden what={title.toLowerCase()} /></main>;
  if (c.items.isSuccess && c.total === 0 && !c.filtered) {
    return (
      <main className="page">
        <Empty title={`No ${title.toLowerCase()}`}>
          <p>This account does not include any {title.toLowerCase()}.</p>
          <button type="button" disabled={c.refresh.isPending} onClick={() => c.refresh.mutate()}>Check again</button>
        </Empty>
      </main>
    );
  }

  return (
    <main className="library">
      <Categories items={c.categories.data ?? []} value={c.category} onChange={c.setCategory} onMenu={menus.onCategory} />
      {menus.view}
      <section aria-label={title}>
        <div className="library-head">
          <h1>{title}</h1>
          <SearchBox label={`Search ${title.toLowerCase()}`} value={c.q} onChange={c.setSearch} />
        </div>
        <ManageLink hidden={c.hidden} what={title.toLowerCase()} />
        {c.items.isPending ? <Loading label={`Loading ${title.toLowerCase()}…`} />
          : c.items.isError && c.list.length === 0 ? <ErrorNotice error={c.items.error} retry={() => void c.items.refetch()} />
          : c.total === 0 ? <NoMatches favorites={c.onFavorites} searching={c.q !== ''} what={title.toLowerCase()} />
          : (
            <ul className="posters">
              {c.list.map((m) => (
                <li key={m.id} onContextMenu={menus.onItem(m, m.id)}>
                  <Link to={m.id}>
                    <Art src={m.image} name={m.name} className="poster" />
                    <span className="name">{m.name}</span>
                    {(m.year || m.rating) && <span className="muted">{[m.year, m.rating && `${m.rating}/10`].filter(Boolean).join(', ')}</span>}
                  </Link>
                  <FavoriteButton accountId={accountId} kind={kind} item={m} />
                </li>
              ))}
            </ul>
          )}
        {c.items.hasNextPage && <MoreButton busy={c.items.isFetchingNextPage} onMore={() => void c.items.fetchNextPage()} />}
        {c.items.isSuccess && <RefreshLink refresh={c.refresh} />}
      </section>
    </main>
  );
}
