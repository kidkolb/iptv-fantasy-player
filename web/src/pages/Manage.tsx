import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { groupsOf } from '../../../shared/groups.ts';
import type { Category, HideRequest, HideResult, Kind } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { Art, Empty, ErrorNotice, Loading, MoreButton, Rows, SearchBox } from '../components/ui.tsx';
import { useCatalog } from '../useCatalog.ts';

interface Row { key: string; ids: string[]; name: string; off: boolean; note: string; image?: string | null; only: string[] | null }
type View = 'groups' | 'categories' | 'items';
const NONE: Category[] = [];
const WORDS = { live: 'channels', movies: 'movies', series: 'series' } as const;
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Hide or show many categories or items at once. Changes are saved as they are made. */
export function Manage({ kind }: { kind: Kind }) {
  const { accountId = '' } = useParams();
  const what = WORDS[kind];
  const c = useCatalog(accountId, kind, true);
  const client = useQueryClient();
  const [picked, setPicked] = useState<View | null>(null);
  const [last, setLast] = useState<HideRequest[] | null>(null);

  const words = fold(c.q).split(/\s+/).filter(Boolean);
  const everything = c.categories.data ?? NONE;
  const groups = useMemo(() => groupsOf(everything), [everything]);
  const grouped = groups.length > 1;
  // Hundreds of categories are quickest to sort out by the country or service in front of their names.
  const view = picked ?? (grouped ? 'groups' : 'categories');
  const target = view === 'items' ? 'items' : 'categories';

  // Ticks not yet confirmed by the server, so they respond at once and several can be changed quickly.
  const [ticks, setTicks] = useState<ReadonlyMap<string, boolean>>(new Map());
  const isHidden = (x: { id: string; hidden: boolean }) => ticks.get(x.id) ?? x.hidden;
  const toggle = (ids: string[], hide: boolean) => {
    setTicks((m) => new Map([...m, ...ids.map((id) => [id, hide] as const)]));
    const gone = new Set(ids);
    change.mutateAsync({ steps: [{ target, hide, ids }] }).catch(() => {}).finally(() =>
      setTicks((m) => new Map([...m].filter(([k, v]) => !gone.has(k) || v !== hide))));
  };

  const change = useMutation({
    mutationFn: async ({ steps }: { steps: HideRequest[]; undo?: boolean }) => {
      const done: HideRequest[] = [];
      for (const body of steps) {
        const { changed } = await api<HideResult>(`/accounts/${accountId}/${kind}/hidden`, { method: 'POST', body });
        done.push({ target: body.target, hide: body.hide, ids: changed });
      }
      return done;
    },
    onSuccess: async (done, r) => {
      setLast(r.undo ? null : done);
      client.removeQueries({ queryKey: ['catalog', accountId, kind], type: 'inactive' }); // They start again when next opened.
      await client.invalidateQueries({ queryKey: ['catalog', accountId, kind] });
    },
  });
  const undo = () => last && change.mutate({ undo: true, steps: last.map((s) => ({ ...s, hide: !s.hide })) });
  const changed = last?.reduce((n, s) => n + s.ids!.length, 0) ?? 0;

  const matching = (name: string) => words.every((w) => fold(name).includes(w));
  const categories = everything.filter((x) => matching(x.name));
  const onItems = view === 'items';
  const query = onItems ? c.items : c.categories;
  const count = onItems ? c.total : categories.length;
  const rows: Row[] = onItems
    ? c.pages.flat().map((x) => ({ key: x.id, ids: [x.id], name: x.name, off: isHidden(x), note: '', image: x.image, only: null }))
    : view === 'categories' ? categories.map((x) => ({ key: x.id, ids: [x.id], name: x.name, off: isHidden(x), note: x.count.toLocaleString(), image: undefined, only: null }))
    : groups.filter((g) => matching(g.label ?? 'Everything else') || g.categories.some((x) => matching(x.name))).map((g) => {
      const on = g.categories.filter((x) => !isHidden(x)).length, n = g.categories.length;
      const ids = g.categories.map((x) => x.id);
      return {
        key: `${g.label}`, ids, name: g.label ?? 'Everything else', off: on === 0, image: undefined, only: ids,
        note: `${on > 0 && on < n ? `${on} of ` : ''}${n.toLocaleString()} ${n === 1 ? 'category' : 'categories'}, ${g.categories.reduce((sum, x) => sum + x.count, 0).toLocaleString()} ${what}`,
      };
    });
  /** Shows these categories and hides every other. */
  const only = (ids: string[]) => {
    const keep = new Set(ids);
    change.mutate({ steps: [
      { target: 'categories', hide: true, ids: everything.filter((x) => !keep.has(x.id)).map((x) => x.id) },
      { target: 'categories', hide: false, ids },
    ] });
  };
  const noun = onItems ? what : count === 1 ? 'category' : 'categories';
  const filtered = c.q !== '' || (onItems && c.category !== '');
  const label = `${filtered ? '' : 'all '}${count.toLocaleString()} ${filtered ? 'matching ' : ''}${noun}`;

  const all = (hide: boolean) => change.mutate({ steps: [onItems
    ? { target, hide, match: { q: c.q, category: c.category } }
    : { target, hide, ids: categories.map((x) => x.id) }] });
  const pick = (v: View) => {
    setPicked(v);
    setTicks(new Map()); // Category and item ids overlap.
    c.setCategory('');
  };

  return (
    <main className="page narrow manage">
      <Link to={`/a/${accountId}/${kind}`}>Done</Link>
      <h1>Hide or show {what}</h1>
      <p className="muted">Untick what you do not use. It disappears from lists and search, and you can bring it back here. Nothing changes at your provider.</p>

      <div className="tabs" role="group" aria-label="What to list">
        {grouped && <button type="button" aria-pressed={view === 'groups'} onClick={() => pick('groups')}>Countries and groups</button>}
        <button type="button" aria-pressed={view === 'categories'} onClick={() => pick('categories')}>Categories</button>
        <button type="button" aria-pressed={onItems} onClick={() => pick('items')}>Single {what}</button>
      </div>

      <div className="manage-tools">
        <div className="manage-filters">
          <SearchBox label={onItems ? `Search ${what}` : 'Search categories'} value={c.q} onChange={c.setSearch} />
          {onItems && (
            <select aria-label="Category" value={c.category} onChange={(e) => c.setCategory(e.target.value)}>
              <option value="">All shown categories</option>
              {c.categories.data?.filter((x) => !x.hidden).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          )}
        </div>
        {count > 0 && view !== 'groups' && (
          <div className="actions">
            <button type="button" disabled={change.isPending || query.isFetching} onClick={() => all(true)}>Hide {label}</button>
            <button type="button" disabled={change.isPending || query.isFetching} onClick={() => all(false)}>Show {label}</button>
          </div>
        )}
        <p role="status" className="saved">
          {change.isPending ? 'Saving…' : last && (
            <>
              {changed === 0 ? 'Nothing to change.' : `${last.length > 1 ? 'Changed' : last[0]!.hide ? 'Hidden' : 'Shown'}: ${changed.toLocaleString()}. `}
              {changed > 0 && <button type="button" className="link" onClick={undo}>Undo</button>}
            </>
          )}
          {!change.isPending && !last && c.items.isSuccess && `${c.hidden.toLocaleString()} ${what} hidden`}
        </p>
        {change.isError && <p className="form-error" role="alert">{change.error.message}</p>}
      </div>

      {query.isPending ? <Loading label="Loading…" />
        : query.isError && rows.length === 0 ? <ErrorNotice error={query.error} retry={() => void query.refetch()} />
        : rows.length === 0 ? <Empty title="Nothing matches"><p>Try another word.</p></Empty>
        : (
          <div className="manage-list" key={`${view} ${c.q} ${c.category}`}>
            <Rows items={rows} tall={3.25} as="ul">{(x) => (
              <li key={x.key}>
                <label className={x.off ? 'off' : undefined}>
                  <input type="checkbox" checked={!x.off} onChange={() => toggle(x.ids, !x.off)} />
                  {x.image !== undefined && <Art src={x.image} name={x.name} className="logo" />}
                  <span className="name">{x.name}</span>
                  <span className="count">{x.note}</span>
                </label>
                {x.only && <button type="button" aria-label={`Only ${x.name}`} onClick={() => only(x.only!)}>Only this</button>}
              </li>
            )}</Rows>
          </div>
        )}
      {onItems && c.items.hasNextPage && <MoreButton busy={c.items.isFetchingNextPage} onMore={() => void c.items.fetchNextPage()} />}
    </main>
  );
}
