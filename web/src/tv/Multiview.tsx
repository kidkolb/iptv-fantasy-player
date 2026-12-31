import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AccountStatus, Item } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { say, takeKeys } from './focus.ts';
import { Menu, type Choice } from './Menu.tsx';
import { beside, closeMulti, enlarge, hasBig, layout, MOST, pick, remove, useMulti, type Box, type Multi, type Tile } from './multi.ts';
import type { Key, Place } from './native.ts';
import { LABEL, usePlayback } from './playback.ts';

export function Multiview() {
  const multi = useMulti();
  return multi && <Screens {...multi} />;
}

function Screens({ tiles, picking }: Multi) {
  const [chosen, setChosen] = useState(tiles[0]!.screen);
  const [sound, setSound] = useState(chosen);
  const [whole, setWhole] = useState<number | null>(null); // One of them over the whole TV, the others going on unseen.
  const [menu, setMenu] = useState(false);
  const [shown, setShown] = useState(true);
  const account = tiles[0]!.accountId;
  const status = useQuery({ queryKey: ['status', account], queryFn: ({ signal }) => api<AccountStatus>(`/accounts/${account}/status`, { signal }) });
  const limit = status.data?.maxConnections || null; // Panels that set no limit say 0 or nothing.

  const boxes = layout(tiles.length);
  const at = Math.max(0, tiles.findIndex((t) => t.screen === chosen));
  const loud = tiles.some((t) => t.screen === sound) ? sound : tiles[at]!.screen;
  const big = whole !== null && tiles.some((t) => t.screen === whole) ? whole : null;
  const places = tiles.map((t, i): Place => {
    const [x, y, w, h]: Box = big === t.screen ? [0, 0, 1, 1] : big === null ? boxes[i]! : [0, 0, 0, 0];
    return { screen: t.screen, x, y, w, h, loud: t.screen === loud };
  });
  const arranged = JSON.stringify(places);
  useEffect(() => window.Tv.arrange(arranged), [arranged]);

  // The sound follows, once the viewer has stopped moving.
  useEffect(() => { const t = setTimeout(() => setSound(tiles[at]!.screen), 350); return () => clearTimeout(t); }, [tiles, at]);
  // Names and hints step aside after a while.
  const hide = useRef<ReturnType<typeof setTimeout>>(undefined);
  const wake = () => { setShown(true); clearTimeout(hide.current); hide.current = setTimeout(() => setShown(false), 6_000); };
  useEffect(() => { wake(); return () => clearTimeout(hide.current); }, [tiles, picking]);
  // A channel just chosen is the one to look at.
  const last = useRef(tiles);
  useEffect(() => {
    const fresh = tiles.find((t) => !last.current.some((o) => o.screen === t.screen && o.id === t.id));
    if (fresh) { setChosen(fresh.screen); setWhole(null); }
    last.current = tiles;
  }, [tiles]);

  const add = () => {
    if (limit !== null && tiles.length >= limit) {
      return say(`Your provider allows ${limit} ${limit === 1 ? 'stream' : 'streams'} at once on this subscription, so ${limit === 1 ? 'only one screen' : `no more than ${limit} screens`} can play.`);
    }
    setWhole(null);
    pick(tiles.length);
  };
  const adding = useRef(add);
  adding.current = add;
  // The very first question comes before the answer about the limit.
  useEffect(() => { if (limit !== null && picking !== null && picking >= limit) { pick(null); adding.current(); } }, [limit, picking]);

  const picker = picking !== null;
  useEffect(() => {
    const c = document.documentElement.classList;
    c.add(picker ? 'tv-picking' : 'tv-watching');
    return () => c.remove('tv-picking', 'tv-watching');
  }, [picker]);

  const keys = (key: Key): boolean => {
    if (picker) {
      if (key !== 'back' || document.querySelector('.context-menu') || /\/manage$/.test(location.pathname)) return false;
      pick(null);
      return true;
    }
    if (key === 'back') { if (big !== null) setWhole(null); else closeMulti(); return true; }
    wake();
    if (key === 'up' || key === 'down' || key === 'left' || key === 'right') { if (big === null) setChosen(tiles[beside(boxes, at, key)]!.screen); } else if (key === 'ok' || key === 'menu') setMenu(true);
    return true;
  };
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => takeKeys((k) => latest.current(k)), [picker]);

  const [again, setAgain] = useState<Record<number, number>>({});
  const tile = tiles[at]!;
  const choices: Choice[] = [
    [big === null ? 'Full screen' : 'Show all screens', () => setWhole(big === null ? tile.screen : null)],
    ...(tiles.length < MOST ? [['Add a screen', add] as Choice] : []),
    ...(hasBig(tiles.length) && at > 0 ? [['Make this the big one', () => enlarge(at)] as Choice] : []),
    ['Change channel', () => { setWhole(null); pick(at); }],
    ['Refresh', () => setAgain((a) => ({ ...a, [tile.screen]: (a[tile.screen] ?? 0) + 1 }))],
    ...(tiles.length > 1 ? [['Remove this screen', () => { setWhole(null); remove(at); }] as Choice] : []),
    ['Close multiview', closeMulti],
  ];

  return createPortal(
    <>
      {picker && <p className="tv-pick" role="status">Choose a channel for screen {picking + 1}. <span className="muted">Back returns to your screens.</span></p>}
      <div className={`tv-multi ${picker ? '' : 'tv-player'}`} hidden={picker}>
        {/* In the order of the players, so that changing places never starts one again. */}
        {[...tiles].sort((a, b) => a.screen - b.screen).map((t) => {
          const i = tiles.indexOf(t);
          return <Screen key={`${t.screen} ${t.accountId} ${t.id} ${again[t.screen] ?? 0}`} tile={t} place={places[i]!} of={tiles.length} chosen={i === at && tiles.length > 1 && big === null} named={shown} />;
        })}
        {shown && <p className="tv-hint">{big !== null ? 'Back shows all screens' : tiles.length > 1 ? 'Arrows pick the screen with the sound. OK for more.' : 'OK to add a screen'}</p>}
      </div>
      {menu && !picker && <Menu label="Screen" choices={choices} onClose={() => setMenu(false)} />}
    </>,
    document.body,
  );
}

function Screen({ tile, place, of, chosen, named }: { tile: Tile; place: Place; of: number; chosen: boolean; named: boolean }) {
  const { state } = usePlayback(`/accounts/${tile.accountId}/play/live/${tile.id}`, false, place, of);
  const channel = useQuery({
    queryKey: ['item', tile.accountId, 'live', tile.id],
    queryFn: ({ signal }) => api<Item>(`/accounts/${tile.accountId}/items/live/${tile.id}`, { signal }),
  });
  if (!place.w) return null;
  const pc = (n: number) => `${n * 100}%`;
  return (
    <section className={`tv-tile ${chosen ? 'chosen' : ''}`} style={{ left: pc(place.x), top: pc(place.y), width: pc(place.w), height: pc(place.h) }} aria-label={channel.data?.name}>
      {state.phase === 'error' ? <p role="alert">{state.message}{of > 2 && ' Your TV or provider may not manage this many at once.'}</p>
        : state.phase !== 'ready' && <p role="status"><span className="spinner" aria-hidden="true" />{LABEL[state.phase]}</p>}
      {(named || state.phase !== 'ready') && channel.data && <h2>{channel.data.name}{place.loud && of > 1 && <small> · sound on</small>}</h2>}
    </section>
  );
}
