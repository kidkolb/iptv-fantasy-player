import { projectedTotal, type FantasySettings, type FantasySide, type Play } from '../../../shared/fantasy.ts';
import { showPopup, useFantasy, useSaveFantasy, useScores } from '../fantasy.ts';
import { useDesktop } from '../games.ts';
import { clearMatched } from '../player/behind.ts';
import { useFilms } from './FantasyPopups.tsx';
import { OverlaySlider } from './OverlaySlider.tsx';
import { Bar } from './Scoreboard.tsx';

type Side = Pick<FantasySide, 'name' | 'mine'> & { logo?: string | null };
/** Who is home and who is away, also before there are scores. */
export const sidesOf = (s: FantasySettings, home: FantasySide | null, away: FantasySide | null): [Side, Side] => (home && away ? [home, away]
  : s.away ? [{ name: 'Opponent', mine: false }, { name: 'You', mine: true }] : [{ name: 'You', mine: true }, { name: 'Opponent', mine: false }]);

/** What fantasy shows over the video. On the Fantasy page and among all settings. */
export function WatchSettings({ title = 'While you watch' }: { title?: string }) {
  const s = useFantasy().data;
  const scores = useScores(s);
  const save = useSaveFantasy();
  const desktop = useDesktop();
  const filmed = useFilms();
  if (!s) return null;
  const set = (part: Partial<FantasySettings>) => save.mutate(part);
  const { home = null, away = null } = scores.data ?? {};
  const sides = sidesOf(s, home, away);

  const preview = (points: number, text: string, play: Play | null = null, pos?: string) => {
    const side = sides[0].mine ? 0 : 1;
    const before: [number, number] = [home?.total ?? 0, away?.total ?? 0];
    const after: [number, number] = [...before];
    after[side] += points;
    const players = (side === 0 ? home : away)?.players;
    const player = pos ? players?.find((p) => p.pos === pos) : players?.[0];
    showPopup({ items: [{ id: 'example', name: player?.name ?? 'Your player', side, mine: true, text: `Example: ${text}`, points, play }], names: [sides[0].name, sides[1].name], before, after });
  };

  return (
    <section className="popup-settings">
      <h2>{title}</h2>
      {save.isError && <p className="form-error" role="alert">{save.error.message}</p>}
      <label className="check">
        <input type="checkbox" checked={s.board} onChange={(e) => set({ board: e.target.checked })} />
        Show the scoreboard over the video
      </label>
      <label className="check">
        <input type="checkbox" checked={s.lineups} onChange={(e) => set({ lineups: e.target.checked })} />
        Show both lineups down the sides of the video
      </label>
      <div className="board-setting">
        <div className="board-preview" aria-hidden="true">
          <Bar home={{ logo: null, ...sides[0], total: home?.total ?? 0, projected: home ? projectedTotal(home) : 0 }} away={{ logo: null, ...sides[1], total: away?.total ?? 0, projected: away ? projectedTotal(away) : 0 }} opacity={s.opacity} size={s.size}
            odds={scores.data?.odds ?? 0.5} {...(desktop && { place: s.place })} />
        </div>
        <OverlaySlider of="opacity" label="Opacity on screen" />
        <OverlaySlider of="size" label="Size on screen" />
        <small>The lineups grow until they fill the height of the picture.</small>
        <small>
          “Proj” is where the score is heading, from ESPN’s projections. The chance to win is this app’s own estimate from that and the playing time left.
          Beside each player is how the other team ranks against that position: 1st is the hardest to score on, in red, and 32nd the easiest, in green.
        </small>
        {desktop && (
          <label>
            Scoreboard position
            <select value={s.place} onChange={(e) => set({ place: e.target.value as FantasySettings['place'] })}>
              <option value="left">Top left corner</option>
              <option value="middle">Top middle</option>
              <option value="right">Top right corner</option>
            </select>
          </label>
        )}
      </div>
      <label className="check">
        <input type="checkbox" checked={s.popups} onChange={(e) => set({ popups: e.target.checked })} />
        Show scores and big plays, with {filmed ? 'an animation for each kind of play' : 'the football animation for plays worth 5 points or more'}
      </label>
      {desktop && (
        <label className="check">
          <input type="checkbox" checked={s.redZone} onChange={(e) => set({ redZone: e.target.checked })} />
          Say when one of my players’ teams gets inside the 20
        </label>
      )}
      <div className="pair">
        <label>
          Show gains of at least
          <select value={s.minYards} onChange={(e) => set({ minYards: Number(e.target.value) })}>
            {[1, 5, 10, 15, 20, 30].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'yard' : 'yards'}</option>)}
          </select>
        </label>
        <label>
          Delay, to avoid spoilers
          <select value={s.delay} onChange={(e) => { clearMatched(); set({ delay: Number(e.target.value) }); }}>
            {[...new Set([0, 10, 20, 30, 45, 60, 90, 120, s.delay])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n === 0 ? 'None' : `${n} seconds`}</option>)}
          </select>
          <small>
            {desktop ? 'Streams run behind live. While a game is on, use “Match scores to video” in the player to set this. Pauses and buffering are added by themselves.'
              : 'Streams run behind live. If scores appear before the play does, raise this.'}
          </small>
        </label>
      </div>
      <div className="actions">
        {filmed ? EXAMPLES.map(([label, ...example]) => <button key={label} type="button" onClick={() => preview(...example)}>{label}</button>) : (
          <>
            <button type="button" onClick={() => preview(9.4, 'Touchdown catch, 24 receiving yards')}>Show a touchdown</button>
            <button type="button" onClick={() => preview(6.1, '41 receiving yards')}>Show a big play</button>
          </>
        )}
        <button type="button" onClick={() => preview(1.2, '12 rushing yards')}>Show a smaller play</button>
      </div>
    </section>
  );
}

/** One of each animation in the installed apps: its button, and what the score card says. */
const EXAMPLES: [label: string, points: number, text: string, play: Play, pos?: string][] = [
  ['Touchdown pass', 5.2, 'Touchdown pass, 30 passing yards', 'passTd', 'QB'], ['Touchdown catch', 9.4, 'Touchdown catch, 24 receiving yards', 'recTd', 'WR'],
  ['Rushing touchdown', 7.2, 'Rushing touchdown, 12 rushing yards', 'rushTd', 'RB'], ['Defensive touchdown', 8, 'Interception, Defensive touchdown', 'returnTd', 'D/ST'],
  ['Interception', 2, 'Interception', 'int', 'D/ST'], ['Fumble', 2, 'Fumble recovered', 'fumble', 'D/ST'], ['Sack', 1, 'Sack', 'sack', 'D/ST'], ['Blocked kick', 2, 'Blocked kick', 'block', 'D/ST'],
  ['Field goal', 4, 'Field goal, 40+ yards', 'fieldGoal', 'K'], ['Missed field goal', -1, 'Missed field goal', 'miss', 'K'],
  ['Big catch', 5.1, '41 receiving yards', 'bigCatch', 'WR'], ['Big run', 5.3, '53 rushing yards', 'bigRun', 'RB'],
];
