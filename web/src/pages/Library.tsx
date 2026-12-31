import { memo, useEffect, useRef, type MouseEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { Item } from '../../../shared/types.ts';
import { Art, Categories, Empty, ErrorNotice, Loading, MoreButton, NoMatches, SearchBox, useNear } from '../components/ui.tsx';
import { ContinueWatching } from '../components/ContinueWatching.tsx';
import { useMenus } from '../components/ContextMenu.tsx';
import { FavoriteButton } from '../components/FavoriteButton.tsx';
import { TV } from '../tv/mode.ts';
import { useCatalog } from '../useCatalog.ts';
import { AllHidden, ManageLink, RefreshLink } from './Live.tsx';

/** The poster grid shared by movies and series. */
export function Library({ kind }: { kind: 'movies' | 'series' }) {
  const { accountId = '' } = useParams();
  const c = useCatalog(accountId, kind);
  const navigate = useNavigate();
  const menus = useMenus(accountId, kind, c);
  const title = kind === 'movies' ? 'Movies' : 'Series';

  // As with the channels, a grid that was open before is drawn whole at first.
  const listed = useRef(!c.items.isSuccess);
  useEffect(() => { listed.current = true; }, []);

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
      <Categories items={c.categories.data} value={c.category} onChange={c.setCategory} onMenu={menus.onCategory} onManage={() => void navigate('manage')} />
      {menus.view}
      <section aria-label={title}>
        <div className="library-head">
          <h1>{title}</h1>
          <SearchBox label={`Search ${title.toLowerCase()}`} value={c.q} onChange={c.setSearch} />
        </div>
        {!c.filtered && <ContinueWatching accountId={accountId} kind={kind} />}
        <ManageLink hidden={c.hidden} what={title.toLowerCase()} />
        {c.items.isPending ? <Loading label={`Loading ${title.toLowerCase()}…`} />
          : c.items.isError && c.pages.length === 0 ? <ErrorNotice error={c.items.error} retry={() => void c.items.refetch()} />
          : c.total === 0 ? <NoMatches favorites={c.onFavorites} searching={c.q !== ''} what={title.toLowerCase()} />
          : TV ? c.pages.flatMap((items, page) => Array.from({ length: Math.ceil(items.length / PART) }, (_, i) => (
            <PosterPart key={`${c.category} ${c.q} ${page} ${i}`} later={page + i > 0 && listed.current} accountId={accountId} kind={kind} items={items} from={i * PART} onMenu={menus.onItem} />
          ))) : (
            <ul className="posters">
              {c.pages.map((items, i) => <Posters key={i} accountId={accountId} kind={kind} items={items} onMenu={menus.onItem} />)}
            </ul>
          )}
        {c.items.hasNextPage && <MoreButton busy={c.items.isFetchingNextPage} onMore={() => void c.items.fetchNextPage()} />}
        {c.items.isSuccess && <RefreshLink refresh={c.refresh} />}
      </section>
    </main>
  );
}

/** Rows of the grid that are only drawn near the screen, which a TV needs to keep up. It always has five in a row. */
const PART = 20;
const PosterPart = memo(function PosterPart({ later, items, from, ...rest }: PostersProps & { later: boolean; from: number }) {
  const ref = useRef<HTMLUListElement>(null);
  const part = items.slice(from, from + PART);
  const height = useNear(ref, later ? `${Math.ceil(part.length / 5) * 19.5}rem` : null);
  return <ul ref={ref} className="posters" data-rows="" style={height === null ? undefined : { height }}>{height === null && <Posters {...rest} items={part} />}</ul>;
});

interface PostersProps { accountId: string; kind: 'movies' | 'series'; items: Item[]; onMenu: (e: MouseEvent, item: Item, href: string) => void }
/** One page of the grid. Left alone while nothing about it changes, however long the grid gets. */
const Posters = memo(function Posters({ accountId, kind, items, onMenu }: PostersProps) {
  return items.map((m) => (
    <li key={m.id} onContextMenu={(e) => onMenu(e, m, m.id)}>
      <Link to={m.id}>
        <Art src={m.image} name={m.name} className="poster" />
        <span className="name">{m.name}</span>
        {(m.year || m.rating) && <span className="muted">{[m.year, m.rating && `${m.rating}/10`].filter(Boolean).join(', ')}</span>}
      </Link>
      {!TV && <FavoriteButton accountId={accountId} kind={kind} item={m} />}
    </li>
  ));
});
