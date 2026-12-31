import { memo, useEffect, useRef, useState, type MouseEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { gameName } from '../../../shared/fantasy.ts';
import type { Item } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { useMenus } from '../components/ContextMenu.tsx';
import { FavoriteButton } from '../components/FavoriteButton.tsx';
import { Guide } from '../components/Guide.tsx';
import { Art, Categories, Empty, ErrorNotice, Loading, MoreButton, NoMatches, scroller, SearchBox } from '../components/ui.tsx';
import { useShownScores } from '../fantasy.ts';
import { channelHref, setPick } from '../games.ts';
import { Player } from '../player/Player.tsx';
import { TV } from '../tv/mode.ts';
import { FAVORITES, useCatalog } from '../useCatalog.ts';

export function Live() {
  const { accountId = '' } = useParams();
  const [params] = useSearchParams();
  const channelId = params.get('ch');
  const c = useCatalog(accountId, 'live');
  const navigate = useNavigate();
  const menus = useMenus(accountId, 'live', c);

  // Another category or search starts at its top.
  const column = useRef<HTMLElement>(null), view = `${c.category} ${c.q}`, shown = useRef(view);
  useEffect(() => {
    if (shown.current === view) return;
    shown.current = view;
    column.current?.scrollTo({ top: 0 });
  }, [view]);

  // A list that was open before is drawn whole at first, to find the way back to where it was left.
  const listed = useRef(!c.items.isSuccess);
  useEffect(() => { listed.current = true; }, []);

  const rest = new URLSearchParams(params);
  rest.delete('ch');
  rest.delete('game');

  if (c.items.isSuccess && c.total === 0 && c.hidden > 0 && !c.filtered && !channelId) return <main className="page"><AllHidden what="channels" /></main>;
  if (c.items.isSuccess && c.total === 0 && !c.filtered && !channelId) {
    return (
      <main className="page">
        <Empty title="No live channels">
          <p>This account does not include any live channels.</p>
          <button type="button" disabled={c.refresh.isPending} onClick={() => c.refresh.mutate()}>Check again</button>
        </Empty>
      </main>
    );
  }

  return (
    <main className={`live ${channelId ? 'watching' : ''}`}>
      <h1 className="visually-hidden">Live TV</h1>
      <Categories items={c.categories.data} value={c.category} onChange={c.setCategory} onMenu={menus.onCategory} onManage={() => void navigate('manage')} />
      {menus.view}
      <section ref={column} className="channels" aria-label="Channels">
        <SearchBox label="Search channels" value={c.q} onChange={c.setSearch} />
        <ManageLink hidden={c.hidden} what="channels" />
        {c.items.isPending ? <Loading label={TV ? 'Loading channels… The first time can take a minute.' : 'Loading channels…'} />
          : c.items.isError && c.pages.length === 0 ? <ErrorNotice error={c.items.error} retry={() => void c.items.refetch()} />
          : c.total === 0 ? <NoMatches favorites={c.onFavorites} searching={c.q !== ''} what="channels" />
          : (
            <>
              {c.pages.flatMap(strips).map((items, i) => (
                <Channels key={`${view} ${i}`} later={i > 1 && listed.current} accountId={accountId} items={items} rest={String(rest)} onMenu={menus.onItem}
                  current={items.some((ch) => ch.id === channelId) ? channelId : null} replace={TV && channelId !== null} />
              ))}
            </>
          )}
        {c.items.hasNextPage && <MoreButton ahead={5000} busy={c.items.isFetchingNextPage} onMore={() => void c.items.fetchNextPage()} />}
        {c.items.isSuccess && <RefreshLink refresh={c.refresh} />}
      </section>
      <section className="stage" aria-label="Now watching">
        {channelId ? <Stage accountId={accountId} channelId={channelId} />
          : <Empty title="Choose a channel"><p>Pick one from the list to start watching and see its guide.</p></Empty>}
      </section>
    </main>
  );
}

/** A page is drawn a few rows at a time: all at once holds up a TV that is scrolling. */
const STRIP = 12;
const cut = new WeakMap<Item[], Item[][]>();
function strips(page: Item[]): Item[][] {
  let all = cut.get(page);
  if (!all) cut.set(page, all = Array.from({ length: Math.ceil(page.length / STRIP) }, (_, i) => page.slice(i * STRIP, (i + 1) * STRIP)));
  return all;
}

/** Some rows of the list. Left alone while nothing about them changes, and empty while far out of sight, so that a list can get very long. */
const Channels = memo(function Channels({ accountId, items, later, rest, current, replace, onMenu }: {
  accountId: string; items: Item[]; later: boolean; rest: string; current: string | null; replace: boolean; onMenu: (e: MouseEvent, item: Item, href: string) => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  const [height, setHeight] = useState<string | null>(later ? `${items.length * 3.75}rem` : null); // Only when empty.
  useEffect(() => {
    const e = list.current!;
    const seen = new IntersectionObserver((all) => setHeight(all.at(-1)!.isIntersecting ? null : (h) => h ?? `${e.offsetHeight}px`), { rootMargin: '1000px', root: scroller(e) });
    seen.observe(e);
    return () => seen.disconnect();
  }, []);
  return <ul ref={list} style={height === null ? undefined : { height }}>{height === null && items.map((ch) => {
    const href = `?${rest && `${rest}&`}ch=${encodeURIComponent(ch.id)}`;
    return (
      <li key={ch.id} className="starred-row" onContextMenu={(e) => onMenu(e, ch, href)}>
        <Link to={href} className="channel" aria-current={ch.id === current ? 'true' : undefined} replace={replace} onClick={() => window.scrollTo({ top: 0 })}>
          <span className="number">{ch.number}</span>
          <Art src={ch.image} name={ch.name} className="logo" />
          <span className="name">{ch.name}</span>
        </Link>
        <FavoriteButton accountId={accountId} kind="live" item={ch} />
      </li>
    );
  })}</ul>;
});

function Stage({ accountId, channelId }: { accountId: string; channelId: string }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const game = useShownScores()?.games.find((g) => g.id === params.get('game'));
  const channel = useQuery({
    queryKey: ['item', accountId, 'live', channelId],
    queryFn: ({ signal }) => api<Item>(`/accounts/${accountId}/items/live/${channelId}`, { signal }),
  });
  const name = channel.data?.name ?? 'Live channel';
  if (channel.isError) return <ErrorNotice error={channel.error} retry={() => void channel.refetch()} />;
  return (
    <>
      <Player path={`/accounts/${accountId}/play/live/${channelId}`} title={name} onClose={() => navigate(-1)} />
      <div className="stage-info">
        <div className="stage-title">
          <h2>{name}</h2>
          {channel.data && <FavoriteButton accountId={accountId} kind="live" item={channel.data} text />}
        </div>
        {game && (
          <p className="muted">
            Opened for {gameName(game)}.{' '}
            <button type="button" className="link" onClick={() => setPick({ accountId, game, done: (id) => navigate(channelHref(accountId, id, game.id), { replace: true }) })}>Wrong channel?</button>
          </p>
        )}
        <Guide key={channelId} accountId={accountId} channelId={channelId} />
      </div>
    </>
  );
}

/** The way into the manage screen, showing how much is hidden so nothing seems to be missing. */
export function ManageLink({ hidden, what }: { hidden: number; what: string }) {
  return (
    <p className="manage-link">
      <Link to="manage">Hide or show {what}</Link>
      <span className="muted">{TV ? 'Hold OK' : 'Right-click'} on anything to hide it{hidden > 0 && ` · ${hidden.toLocaleString()} hidden`}</span>
    </p>
  );
}

export function AllHidden({ what }: { what: string }) {
  return (
    <Empty title={`All ${what} are hidden`}>
      <p>You have hidden everything in this section.</p>
      <Link to="manage">Choose what to show</Link>
      <Link to={`?cat=${FAVORITES}`}>See favorites</Link>
    </Empty>
  );
}

export function RefreshLink({ refresh }: { refresh: ReturnType<typeof useCatalog>['refresh'] }) {
  return (
    <p className="refresh">
      <button type="button" className="link" disabled={refresh.isPending} onClick={() => refresh.mutate()}>
        {refresh.isPending ? 'Updating…' : 'Update list from provider'}
      </button>
      {refresh.isError && <span className="form-error" role="alert">{refresh.error.message}</span>}
    </p>
  );
}
