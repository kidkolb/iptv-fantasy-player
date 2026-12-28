import type { DatabaseSync } from 'node:sqlite';
import type { HideTarget, Kind } from '../shared/types.ts';

export type HiddenSets = Record<HideTarget, ReadonlySet<string>>;

/** What each account's owner chose not to see. Callers check that the account is theirs. */
export class HiddenStore {
  #db: DatabaseSync;
  #cache = new Map<string, HiddenSets>(); // Read on every browse request, changed rarely.

  constructor(db: DatabaseSync) {
    this.#db = db;
  }

  get(accountId: string, kind: Kind): HiddenSets {
    const key = `${accountId}:${kind}`;
    let sets = this.#cache.get(key);
    if (!sets) {
      const rows = this.#db.prepare('SELECT target, ref FROM hidden WHERE account_id = ? AND kind = ?')
        .all(accountId, kind) as unknown as { target: HideTarget; ref: string }[];
      const of = (t: HideTarget) => new Set(rows.filter((r) => r.target === t).map((r) => r.ref));
      sets = { categories: of('categories'), items: of('items') };
      this.#cache.set(key, sets);
    }
    return sets;
  }

  /** Returns the ids that actually changed, which is what undo needs. */
  set(accountId: string, kind: Kind, target: HideTarget, ids: string[], hide: boolean): string[] {
    const current = this.get(accountId, kind)[target];
    const changed = [...new Set(ids)].filter((id) => current.has(id) !== hide);
    const run = this.#db.prepare(hide
      ? 'INSERT OR IGNORE INTO hidden (account_id, kind, target, ref) VALUES (?, ?, ?, ?)'
      : 'DELETE FROM hidden WHERE account_id = ? AND kind = ? AND target = ? AND ref = ?');
    this.#db.exec('BEGIN');
    try {
      for (const id of changed) run.run(accountId, kind, target, id);
      this.#db.exec('COMMIT');
    } catch (err) {
      this.#db.exec('ROLLBACK');
      throw err;
    }
    this.#cache.delete(`${accountId}:${kind}`);
    return changed;
  }

  /** Ids mean something else at another provider. */
  clear(accountId: string) {
    this.#db.prepare('DELETE FROM hidden WHERE account_id = ?').run(accountId);
    this.forget(accountId);
  }

  forget(accountId: string) {
    for (const key of [...this.#cache.keys()]) if (key.startsWith(`${accountId}:`)) this.#cache.delete(key);
  }
}
