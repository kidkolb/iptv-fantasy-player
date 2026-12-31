import { useRef, useState, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { TV } from '../tv/mode.ts';
import { clock, forget, forgetAll, useWatching, type Watched } from '../watching.ts';
import { Menu, type Open } from './ContextMenu.tsx';
import { Art } from './ui.tsx';

/** What was not watched to the end, above the movies and the series. */
export function ContinueWatching({ accountId, kind }: { accountId: string; kind: Watched['kind'] }) {
  const list = useWatching().filter((w) => w.accountId === accountId && w.kind === kind);
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState<Open | null>(null);
  const close = useRef(() => setMenu(null)).current;
  const navigate = useNavigate();
  if (!list.length) return null;

  const onMenu = (e: MouseEvent, w: Watched) => {
    e.preventDefault();
    const from = (e.currentTarget as HTMLElement).querySelector('a')!, box = from.getBoundingClientRect();
    const keyboard = e.clientX === 0 && e.clientY === 0;
    setMenu({ x: keyboard ? box.left + 24 : e.clientX, y: keyboard ? box.top + 60 : e.clientY, title: w.name, from, choices: [
      { label: 'Resume', run: () => navigate(`${w.id}?resume`) },
      { label: 'Details', run: () => navigate(w.id) },
      { label: 'Remove from Continue watching', run: () => forget(w) },
      ...(list.length > 1 ? [{ label: 'Remove all', run: () => forgetAll(accountId, kind) }] : []),
    ] });
  };
  return (
    <section className="continue" aria-label="Continue watching">
      <div className="continue-head">
        <h2>Continue watching</h2>
        <button type="button" className="link" aria-pressed={editing} onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit list'}</button>
        <span className="muted">{editing ? `${TV ? 'Press OK on' : 'Click'} anything to remove it from this list` : ''}</span>
      </div>
      <ul className="posters">
        {list.map((w) => (
          <li key={w.id} onContextMenu={(e) => onMenu(e, w)}>
            <Link to={`${w.id}?resume`} aria-label={editing ? `Remove ${w.name}` : undefined} onClick={(e) => { if (editing) { e.preventDefault(); forget(w); } }}>
              <span className="frame">
                <Art src={w.image} name={w.name} className="poster" />
                {editing ? <span className="remove">Remove</span> : <span className="bar"><i style={{ width: `${(w.position / w.duration) * 100}%` }} /></span>}
              </span>
              <span className="name">{w.name}</span>
              <span className="muted">{w.episode ? w.episode.title : `${clock(w.duration - w.position)} left`}</span>
            </Link>
          </li>
        ))}
      </ul>
      {menu && <Menu open={menu} onClose={close} />}
    </section>
  );
}
