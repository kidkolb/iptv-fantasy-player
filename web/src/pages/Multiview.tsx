import { useQueries, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { gameName, pickGames, playersIn, type FantasyScores, type Game } from '../../../shared/fantasy.ts';
import type { AccountStatus } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { Scoreboard } from '../components/Scoreboard.tsx';
import { Empty, Loading } from '../components/ui.tsx';
import { useFantasy, useShownScores } from '../fantasy.ts';
import { channelHref, channelsQuery, chosenFor, setOnScreen, setPick } from '../games.ts';
import { usePlayer } from '../player/usePlayer.ts';

const MOST = 4;

/** Up to four games at once, chosen by where the user and the opponent have the most players. */
export function Multiview() {
  const { accountId = '' } = useParams();
  const settings = useFantasy().data;
  const scores = useShownScores();
  const status = useQuery({
    queryKey: ['status', accountId],
    queryFn: ({ signal }) => api<AccountStatus>(`/accounts/${accountId}/status`, { signal }),
  });
  if (settings && !settings.league && settings.mine.length + settings.theirs.length === 0) {
    return <main className="page"><Empty title="Set up your matchup first"><p>Multiview picks the games with the most players of you and your opponent.</p><Link to="/fantasy">Go to Fantasy</Link></Empty></main>;
  }
  if (!scores || status.isPending) return <Loading label="Finding your games…" />;
  if (!scores.home) return <main className="page"><Empty title="No matchup to show"><p>{scores.note}</p><Link to="/fantasy">Go to Fantasy</Link></Empty></main>;
  const limit = status.data?.maxConnections || null; // Panels that set no limit say 0 or nothing.
  return <Games accountId={accountId} scores={scores} limit={limit} />;
}

function Games({ accountId, scores, limit }: { accountId: string; scores: FantasyScores; limit: number | null }) {
  const count = Math.min(MOST, limit ?? MOST);
  const [ids, setIds] = useState<string[]>([]);
  const [sound, setSound] = useState<string | null>(null);
  const [, redraw] = useState(0);
  const box = useRef<HTMLElement>(null);
  const navigate = useNavigate();

  const games = pickGames(scores, count, ids);
  const key = games.map((g) => g.id).join();
  useEffect(() => { if (ids.join() !== key) setIds(key.split(',').filter(Boolean)); }, [ids, key]);
  const loud = games.some((g) => g.id === sound) ? sound : games[0]?.id ?? null;

  useEffect(() => {
    setOnScreen((id) => {
      if (!key.split(',').includes(id)) return false;
      setSound(id);
      return true;
    });
    return () => setOnScreen(null);
  }, [key]);

  const found = useQueries({ queries: games.map((g) => channelsQuery(accountId, g.id)) });
  // Each channel is used once: two games cannot be on the same one.
  const used = new Set(games.flatMap((g) => chosenFor(accountId, g.id) ?? []));
  const channels = games.map((g, i) => {
    const chosen = chosenFor(accountId, g.id);
    if (chosen) return { id: chosen, sure: true };
    const best = found[i]?.data?.find((c) => !used.has(c.channel.id));
    if (!best) return null;
    used.add(best.channel.id);
    return { id: best.channel.id, sure: best.sure };
  });

  if (!games.length) {
    const next = scores.games.filter((g) => g.state === 'pre').sort((a, b) => a.start - b.start)[0];
    return (
      <main className="page">
        <Empty title="No game is on">
          <p>{next ? `Next is ${gameName(next)}, ${new Date(next.start).toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' })}. ` : 'All of this week’s games are over. '}Games appear here from half an hour before they start.</p>
        </Empty>
      </main>
    );
  }
  const change = (game: Game) => setPick({ accountId, game, done: () => redraw((n) => n + 1) });
  return (
    <main className="multiview" ref={box}>
      <h1 className="visually-hidden">Multiview</h1>
      <div className="multi-bar">
        <p>
          {limit !== null && limit < MOST
            ? `Your provider allows ${limit} ${limit === 1 ? 'stream' : 'streams'} at once, so that is how many games fit.`
            : 'Click a game for its sound.'}
        </p>
        <button type="button" onClick={() => { setIds([]); setSound(null); }}>Pick again</button>
        <button type="button" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen())?.catch(() => {})}>Full screen</button>
      </div>
      <div className={`tiles of-${games.length}`}>
        {games.map((g, i) => (
          <Tile key={g.id} game={g} scores={scores} loud={g.id === loud} onSound={() => setSound(g.id)} onChange={() => change(g)}
            channel={channels[i] ?? null} accountId={accountId} looking={found[i]?.isPending ?? false}
            onOpen={(id) => navigate(channelHref(accountId, id, g.id))} />
        ))}
        <Scoreboard />
      </div>
    </main>
  );
}

function Tile({ game, scores, loud, onSound, onChange, onOpen, channel, accountId, looking }: {
  game: Game; scores: FantasyScores; loud: boolean; onSound: () => void; onChange: () => void; onOpen: (channelId: string) => void;
  channel: { id: string; sure: boolean } | null; accountId: string; looking: boolean;
}) {
  const [away, home] = game.teams;
  const { mine, theirs } = playersIn(scores, game);
  const last = (names: { name: string; pos: string }[]) => names.map((p) => (p.pos === 'D/ST' ? p.name : p.name.replace(/^\S+\s+/, ''))).join(', ');
  return (
    <section className={`tile ${loud ? 'loud' : ''} ${game.redZone ? 'close' : ''}`} aria-label={gameName(game)}>
      {channel ? <Video key={channel.id} path={`/accounts/${accountId}/play/live/${channel.id}`} title={gameName(game)} muted={!loud} onClick={onSound} onDoubleClick={() => onOpen(channel.id)} />
        : (
          <div className="player-overlay solid">
            <p>{looking ? 'Finding the channel…' : 'No channel was found for this game.'}</p>
            {!looking && <button type="button" onClick={onChange}>Choose a channel</button>}
          </div>
        )}
      <div className="tile-info">
        <p><strong>{away.abbr} {away.score}, {home.abbr} {home.score}</strong> {game.label}{game.redZone && <b> Red zone</b>}</p>
        {mine.length > 0 && <p className="mine">You: {last(mine)}</p>}
        {theirs.length > 0 && <p>Opponent: {last(theirs)}</p>}
      </div>
      {channel && (
        <div className="tile-buttons">
          <button type="button" aria-pressed={loud} onClick={onSound}>{loud ? 'Sound on' : 'Sound'}</button>
          <button type="button" onClick={() => onOpen(channel.id)}>Watch only this</button>
          <button type="button" onClick={onChange}>{channel.sure ? 'Change channel' : 'Wrong channel?'}</button>
        </div>
      )}
    </section>
  );
}

function Video({ path, title, muted, onClick, onDoubleClick }: { path: string; title: string; muted: boolean; onClick: () => void; onDoubleClick: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const { state, retry } = usePlayer(video, path, false);
  return (
    <>
      <video ref={video} data-small="" muted={muted} playsInline aria-label={title} onClick={onClick} onDoubleClick={onDoubleClick} />
      {state.phase === 'error' ? (
        <div className="player-overlay solid" role="alert"><p>{state.message}</p><button type="button" onClick={retry}>Try again</button></div>
      ) : state.phase !== 'ready' && <div className="player-overlay" role="status"><span className="spinner" aria-hidden="true" /></div>}
    </>
  );
}
