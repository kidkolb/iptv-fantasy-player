import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import type { Category, HideTarget, Item, Kind } from '../../../shared/types.ts';
import { groupOf } from '../../../shared/groups.ts';
import { TV } from '../tv/mode.ts';
import { useFavorite, useFavoriteCategory, useHide } from '../useActions.ts';

interface Choice { label: string; run: () => void }
export interface Open { x: number; y: number; title: string; choices: Choice[]; from: HTMLElement }

/** The menu opened by a right-click, or by the Menu key on whatever has the focus. */
export function Menu({ open, onClose }: { open: Open; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ left: open.x, top: open.y });

  useLayoutEffect(() => {
    const { width, height } = ref.current!.getBoundingClientRect();
    setAt({ left: Math.max(8, Math.min(open.x, innerWidth - width - 8)), top: Math.max(8, Math.min(open.y, innerHeight - height - 8)) });
    ref.current!.querySelector('button')?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    const outside = (e: Event) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    addEventListener('pointerdown', outside, true);
    addEventListener('scroll', outside, true);
    addEventListener('resize', onClose);
    addEventListener('blur', onClose);
    return () => {
      removeEventListener('pointerdown', outside, true);
      removeEventListener('scroll', outside, true);
      removeEventListener('resize', onClose);
      removeEventListener('blur', onClose);
    };
  }, [onClose]);

  const leave = () => { onClose(); open.from.focus({ preventScroll: true }); };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); return leave(); }
    const all = [...ref.current!.querySelectorAll('button')];
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 + all.length : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    all[next % all.length]!.focus();
  };

  return createPortal(
    <div ref={ref} className="context-menu" role="menu" aria-label={open.title} style={at} onKeyDown={onKeyDown} onContextMenu={(e) => e.preventDefault()}>
      <p aria-hidden="true">{open.title}</p>
      {open.choices.map((c) => <button key={c.label} type="button" role="menuitem" tabIndex={-1} onClick={() => { leave(); c.run(); }}>{c.label}</button>)}
    </div>,
    document.body,
  );
}

const WORDS = { live: ['channel', 'channels'], movies: ['movie', 'movies'], series: ['series', 'series'] } as const;

/** Right-click menus for the entries and categories of a section. Render `view` once. */
export function useMenus(accountId: string, kind: Kind, list: { category: string; setCategory: (id: string) => void; categories: { data?: Category[] } }) {
  const navigate = useNavigate();
  const star = useFavorite(accountId, kind);
  const pin = useFavoriteCategory(accountId, kind);
  const hide = useHide(accountId, kind);
  const [open, setOpen] = useState<Open | null>(null);
  const [note, setNote] = useState<{ text: string; undo?: () => void } | null>(null);
  const close = useRef(() => setOpen(null)).current;
  const [one, many] = WORDS[kind];
  /** On a TV the note's button is out of reach, so undoing is in the menu, for as long as this page is open. */
  const [undo, setUndo] = useState<Choice | null>(null);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 8_000);
    return () => clearTimeout(t);
  }, [note]);

  const failed = (e: Error) => setNote({ text: e.message });
  const hideAll = (target: HideTarget, ids: string[], name: string) => hide.mutate({ target, hide: true, ids }, {
    onError: failed,
    onSuccess: ({ changed }) => {
      if (target === 'categories' && ids.includes(list.category)) list.setCategory('');
      const back = () => { setNote(null); setUndo(null); hide.mutate({ target, hide: false, ids: changed }, { onError: failed }); };
      setUndo({ label: `Undo: show ${name} again`, run: back });
      setNote(TV ? { text: `${name}: hidden. Hold OK to undo.` } : { text: `${name}: hidden.`, undo: back });
    },
  });
  const shown = list.categories.data ?? [];
  const show = (e: MouseEvent, title: string, choices: Choice[]) => {
    e.preventDefault();
    const from = e.currentTarget as HTMLElement;
    const box = from.getBoundingClientRect();
    // From the keyboard there is no pointer, so the menu opens at the entry.
    const keyboard = e.clientX === 0 && e.clientY === 0;
    setOpen({ x: keyboard ? box.left + 24 : e.clientX, y: keyboard ? box.bottom : e.clientY, title, from: from.matches('a, button') ? from : from.querySelector<HTMLElement>('a') ?? from,
      choices: [...choices, ...(undo ? [undo] : []), { label: `Hide or show ${many}…`, run: () => navigate('manage') }] });
  };
  const starred = (on: boolean) => (on ? 'Remove from favorites' : 'Add to favorites');
  const itemMenu = useRef<(e: MouseEvent, item: Item, href: string) => void>(null!);
  itemMenu.current = (e, item, href) => show(e, item.name, [
    { label: kind === 'live' ? 'Watch' : 'Open', run: () => navigate(href) },
    { label: starred(item.favorite), run: () => star.mutate({ id: item.id, favorite: !item.favorite }, { onError: failed }) },
    { label: `Hide this ${one}`, run: () => hideAll('items', [item.id], item.name) },
    ...shown.filter((c) => item.categoryIds.includes(c.id)).slice(0, 2).map((c) => ({ label: `Hide all of “${c.name}”`, run: () => hideAll('categories', [c.id], c.name) })),
  ]);
  /** The other categories with the same label in front, such as a country. */
  const alike = (c: Category): Choice[] => {
    const label = groupOf(c.name);
    if (!label) return [];
    const [same, others] = [shown.filter((x) => groupOf(x.name) === label), shown.filter((x) => groupOf(x.name) !== label)];
    return [
      ...(same.length > 1 ? [{ label: `Hide all ${same.length} “${label}” categories`, run: () => hideAll('categories', same.map((x) => x.id), `${same.length} categories`) }] : []),
      ...(others.length ? [{ label: `Show only “${label}” categories`, run: () => hideAll('categories', others.map((x) => x.id), `${others.length} categories`) }] : []),
    ];
  };
  const onItem = useCallback((e: MouseEvent, item: Item, href: string) => itemMenu.current(e, item, href), []);

  return {
    /** Always the same function, so that long lists need not be drawn again. */
    onItem,
    onCategory: (c: Category) => (e: MouseEvent) => show(e, c.name, [
      { label: 'Open', run: () => list.setCategory(c.id) },
      { label: starred(c.favorite), run: () => pin.mutate({ id: c.id, favorite: !c.favorite }, { onError: failed }) },
      { label: 'Hide this category', run: () => hideAll('categories', [c.id], c.name) },
      ...alike(c),
    ]),
    view: (
      <>
        {open && <Menu open={open} onClose={close} />}
        {createPortal(
          <div role="status" className="toast-area">
            {note && <p className="toast">{note.text}{note.undo && <button type="button" className="link" onClick={note.undo}>Undo</button>}</p>}
          </div>, document.body)}
      </>
    ),
  };
}
