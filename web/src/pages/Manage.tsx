import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import type { HideRequest, HideResult, HideTarget, Kind } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { Art, Empty, ErrorNotice, Loading, MoreButton, SearchBox } from '../components/ui.tsx';
import { useCatalog } from '../useCatalog.ts';

const WORDS = { live: 'channels', movies: 'movies', series: 'series' } as const;
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Hide or show many categories or items at once. Changes are saved as they are made. */
export function Manage({ kind }: { kind: Kind }) {
  const { accountId = '' } = useParams();
  const what = WORDS[kind];
  const c = useCatalog(accountId, kind, true);
  const client = useQueryClient();
  const [target, setTarget] = useState<HideTarget>('categories');
  const [last, setLast] = useState<{ target: HideTarget; hide: boolean; ids: string[] } | null>(null);

  // Ticks not yet confirmed by the server, so they respond at once and several can be changed quickly.
  const [ticks, setTicks] = useState<ReadonlyMap<string, boolean>>(new Map());
  const toggle = (id: string, hide: boolean) => {
    setTicks((m) => new Map(m).set(id, hide));
    change.mutateAsync({ target, hide, ids: [id] }).catch(() => {}).finally(() =>
      setTicks((m) => new Map([...m].filter(([k, v]) => k !== id || v !== hide))));
  };

  const change = useMutation({
    mutationFn: async ({ undo: _, ...body }: HideRequest & { undo?: boolean }) =>
      api<HideResult>(`/accounts/${accountId}/${kind}/hidden`, { method: 'POST', body }),
    onSuccess: async ({ changed }, r) => {
      setLast(r.undo ? null : { target: r.target, hide: r.hide, ids: changed });
      await client.invalidateQueries({ queryKey: ['catalog', accountId, kind] });
    },
  });

  const words = fold(c.q).split(/\s+/).filter(Boolean);
  const categories = (c.categories.data ?? []).filter((x) => words.every((w) => fold(x.name).includes(w)));
  const onCategories = target === 'categories';
  const query = onCategories ? c.categories : c.items;
  const count = onCategories ? categories.length : c.total;
  const rows = onCategories
    ? categories.map((x) => ({ id: x.id, name: x.name, hidden: ticks.get(x.id) ?? x.hidden, note: x.count.toLocaleString(), image: undefined }))
    : c.pages.flat().map((x) => ({ id: x.id, name: x.name, hidden: ticks.get(x.id) ?? x.hidden, note: '', image: x.image }));
  const noun = onCategories ? (count === 1 ? 'category' : 'categories') : what;
  const filtered = c.q !== '' || (!onCategories && c.category !== '');
  const label = `${filtered ? '' : 'all '}${count.toLocaleString()} ${filtered ? 'matching ' : ''}${noun}`;

  const all = (hide: boolean) => change.mutate(onCategories
    ? { target, hide, ids: categories.map((x) => x.id) }
    : { target, hide, match: { q: c.q, category: c.category } });
  const pick = (t: HideTarget) => {
    setTarget(t);
    setTicks(new Map()); // Category and item ids overlap.
    c.setCategory('');
  };

  return (
    <main className="page narrow manage">
      <Link to={`/a/${accountId}/${kind}`}>Done</Link>
      <h1>Hide or show {what}</h1>
      <p className="muted">Untick what you do not use. It disappears from lists and search, and you can bring it back here. Nothing changes at your provider.</p>

      <div className="tabs" role="group" aria-label="What to list">
        <button type="button" aria-pressed={onCategories} onClick={() => pick('categories')}>Categories</button>
        <button type="button" aria-pressed={!onCategories} onClick={() => pick('items')}>Single {what}</button>
      </div>

      <div className="manage-tools">
        <div className="manage-filters">
          <SearchBox label={onCategories ? 'Search categories' : `Search ${what}`} value={c.q} onChange={c.setSearch} />
          {!onCategories && (
            <select aria-label="Category" value={c.category} onChange={(e) => c.setCategory(e.target.value)}>
              <option value="">All shown categories</option>
              {c.categories.data?.filter((x) => !x.hidden).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          )}
        </div>
        {count > 0 && (
          <div className="actions">
            <button type="button" disabled={change.isPending || query.isFetching} onClick={() => all(true)}>Hide {label}</button>
            <button type="button" disabled={change.isPending || query.isFetching} onClick={() => all(false)}>Show {label}</button>
          </div>
        )}
        <p role="status" className="saved">
          {change.isPending ? 'Saving…' : last && (
            <>
              {last.ids.length === 0 ? 'Nothing to change.' : `${last.hide ? 'Hidden' : 'Shown'}: ${last.ids.length.toLocaleString()}. `}
              {last.ids.length > 0 && (
                <button type="button" className="link" onClick={() => change.mutate({ target: last.target, hide: !last.hide, ids: last.ids, undo: true })}>Undo</button>
              )}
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
          <ul className="manage-list">
            {rows.map((x) => (
              <li key={x.id}>
                <label className={x.hidden ? 'off' : undefined}>
                  <input type="checkbox" checked={!x.hidden} onChange={() => toggle(x.id, !x.hidden)} />
                  {x.image !== undefined && <Art src={x.image} name={x.name} className="logo" />}
                  <span className="name">{x.name}</span>
                  <span className="count">{x.note}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      {!onCategories && c.items.hasNextPage && <MoreButton busy={c.items.isFetchingNextPage} onMore={() => void c.items.fetchNextPage()} />}
    </main>
  );
}
