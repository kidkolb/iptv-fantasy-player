import { memo, useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';
import type { Category } from '../../../shared/types.ts';
import { TV } from '../tv/mode.ts';
import { Picture } from '../tv/Picture.tsx';
import { FAVORITES } from '../useCatalog.ts';

/** Artwork that did not load, and when. Lists draw their rows again and again, and must not ask again each time. */
const broken = new Map<string, number>();
const isBroken = (src: string) => performance.now() - (broken.get(src) ?? -Infinity) < 10 * 60_000;

export function Loading({ label }: { label: string }) {
  return (
    <div className="notice" role="status">
      <span className="spinner" aria-hidden="true" />
      <p>{label}</p>
    </div>
  );
}

export function ErrorNotice({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div className="notice" role="alert">
      <p>{error.message}</p>
      {retry && <button type="button" onClick={retry}>Try again</button>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="notice">
      <h2>{title}</h2>
      {children}
    </div>
  );
}

/** Artwork with a lettered placeholder when there is none or it fails to load. */
export function Art({ src, name, className }: { src: string | null; name: string; className: string }) {
  const [, setFailed] = useState<string | null>(null);
  if (!src || isBroken(src)) {
    const initials = name.split(/\s+/).map((w) => /[\p{L}\p{N}]/u.exec(w)?.[0] ?? '').join('').slice(0, 2);
    return <span className={`art placeholder ${className}`} aria-hidden="true">{initials || '–'}</span>;
  }
  const failed = () => { broken.set(src, performance.now()); setFailed(src); };
  if (TV) return <Picture className={`art ${className}`} src={className === 'logo' ? `${src}&w=160` : src} failed={failed} />;
  return <img className={`art ${className}`} src={src} alt="" loading="lazy" decoding="async" onError={failed} />;
}

export function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [text, setText] = useState(value);
  const latest = useRef(onChange);
  latest.current = onChange;
  const sent = useRef(value);

  useEffect(() => {
    // Follow outside changes, such as the back button, but not echoes of our own.
    if (value !== sent.current) {
      sent.current = value;
      setText(value);
    }
  }, [value]);
  useEffect(() => {
    if (text.trim() === sent.current) return;
    const t = setTimeout(() => {
      sent.current = text.trim();
      latest.current(sent.current);
    }, 250);
    return () => clearTimeout(t);
  }, [text]);

  return (
    <input type="search" className="search" aria-label={label} placeholder={label} autoComplete="off"
      maxLength={100} value={text} onChange={(e) => setText(e.target.value)} />
  );
}

/** A side list on wide screens and a native select on narrow ones; CSS shows one of the two. */
export function Categories({ items, value, onChange, onMenu, onManage }: {
  items: Category[] | undefined; value: string; onChange: (id: string) => void; onMenu: (c: Category) => (e: MouseEvent) => void; onManage: () => void;
}) {
  const latest = useRef({ onChange, onMenu, onManage });
  latest.current = { onChange, onMenu, onManage };
  return (
    <CategoryList items={items ?? NONE} value={value} onChange={useCallback((id: string) => latest.current.onChange(id), [])}
      onMenu={useCallback((c: Category) => (e: MouseEvent) => latest.current.onMenu(c)(e), [])} onManage={useCallback(() => latest.current.onManage(), [])} />
  );
}
const NONE: Category[] = [];

/** There can be hundreds, so they are left alone while the list beside them grows. */
const CategoryList = memo(function CategoryList({ items, value, onChange, onMenu, onManage }: {
  items: Category[]; value: string; onChange: (id: string) => void; onMenu: (c: Category) => (e: MouseEvent) => void; onManage: () => void;
}) {
  return (
    <>
      <nav className="category-list" aria-label="Categories">
        <button type="button" aria-pressed={value === ''} onClick={() => onChange('')}><span>All</span></button>
        <button type="button" aria-pressed={value === FAVORITES} onClick={() => onChange(FAVORITES)}><span>★ Favorites</span></button>
        <button type="button" onClick={onManage}><span>Hide or show…</span></button>
        <Rows items={items} tall={2.75} keep={(c) => c.id === value}>{(c) => (
          <button key={c.id} type="button" aria-pressed={c.id === value} onClick={() => onChange(c.id)} onContextMenu={onMenu(c)}>
            <span>{c.favorite && '★ '}{c.name}</span>
            <span className="count">{c.count}</span>
          </button>
        )}</Rows>
      </nav>
      {!TV && <select className="category-select" aria-label="Category" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">All categories</option>
        <option value={FAVORITES}>★ Favorites</option>
        {items.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.count})</option>)}
      </select>}
    </>
  );
});

export function NoMatches({ favorites, searching, what }: { favorites: boolean; searching: boolean; what: string }) {
  return favorites && !searching
    ? <Empty title="No favorites yet"><p>Press the star next to any of your {what} to keep it here.</p></Empty>
    : <Empty title={`No matching ${what}`}><p>Try another word or category.</p></Empty>;
}

/** The part of the page that scrolls, if it is not the whole page. A margin only counts from there. */
export function scroller(e: HTMLElement) {
  const list = e.closest('.channels, .category-list');
  return list && getComputedStyle(list).overflowY === 'auto' ? list : null;
}

/** Null while a part of a list is near the screen, and otherwise the height to keep free for it. */
export function useNear(ref: RefObject<HTMLElement | null>, first: string | null) {
  const [height, setHeight] = useState(first);
  useEffect(() => {
    const e = ref.current!;
    const seen = new IntersectionObserver((all) => setHeight(all.at(-1)!.isIntersecting ? null : (h) => h ?? `${e.offsetHeight}px`), { rootMargin: '1000px', root: scroller(e) });
    seen.observe(e);
    return () => seen.disconnect();
  }, []);
  return height;
}

const PART = 12;
/** A long list in parts, of which only those near the screen are drawn. Every entry that is drawn has to be laid out again
 *  and again, which holds up a TV. `tall` is about how high an entry is, in rem; `keep` marks one that is always drawn. */
export function Rows<T>({ items, tall, keep, as = 'div', children }: { items: T[]; tall: number; keep?: (x: T) => boolean; as?: 'div' | 'ul'; children: (x: T) => ReactNode }) {
  return Array.from({ length: Math.ceil(items.length / PART) }, (_, i) => {
    const part = items.slice(i * PART, (i + 1) * PART);
    return <Part key={i} as={as} first={i > 1 ? `${part.length * tall}rem` : null} keep={keep !== undefined && part.some(keep)}>{() => part.map(children)}</Part>;
  });
}
function Part({ as: Tag, first, keep, children }: { as: 'div' | 'ul'; first: string | null; keep: boolean; children: () => ReactNode }) {
  const ref = useRef<any>(null);
  const height = useNear(ref, first), drawn = keep || height === null;
  return <Tag ref={ref} data-rows="" style={drawn ? undefined : { height: height! }}>{drawn && children()}</Tag>;
}

/** Loads the next page when scrolled near, and stays usable as a plain button. */
export function MoreButton({ busy, onMore, ahead = 1200 }: { busy: boolean; onMore: () => void; ahead?: number }) {
  const ref = useRef<HTMLButtonElement>(null);
  const latest = useRef(onMore);
  latest.current = onMore;
  useEffect(() => {
    if (busy) return;
    const seen = new IntersectionObserver((e) => e[0]?.isIntersecting && latest.current(), { rootMargin: `${ahead}px`, root: scroller(ref.current!) });
    seen.observe(ref.current!);
    return () => seen.disconnect();
  }, [busy, ahead]);
  return <button ref={ref} type="button" className="more" disabled={busy} onClick={onMore}>{busy ? 'Loading…' : 'Show more'}</button>;
}
