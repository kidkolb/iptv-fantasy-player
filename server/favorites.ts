import type { DatabaseSync } from 'node:sqlite';
import type { Kind } from '../shared/types.ts';

/** Items are kept per section, and favorite categories next to them. */
export type FavoriteList = Kind | `${Kind}:categories`;

/** Starred entries per account, oldest first. Callers check that the account is theirs. */
export class FavoriteStore {
  #db: DatabaseSync;
  #cache = new Map<string, ReadonlySet<string>>();

  constructor(db: DatabaseSync) {
    this.#db = db;
  }

  get(accountId: string, kind: FavoriteList): ReadonlySet<string> {
    const key = `${accountId}:${kind}`;
    let ids = this.#cache.get(key);
    if (!ids) {
      const rows = this.#db.prepare('SELECT ref FROM favorites WHERE account_id = ? AND kind = ? ORDER BY id')
        .all(accountId, kind) as unknown as { ref: string }[];
      ids = new Set(rows.map((r) => r.ref));
      this.#cache.set(key, ids);
    }
    return ids;
  }

  set(accountId: string, kind: FavoriteList, id: string, favorite: boolean) {
    this.#db.prepare(favorite
      ? 'INSERT INTO favorites (account_id, kind, ref) VALUES (?, ?, ?) ON CONFLICT DO NOTHING'
      : 'DELETE FROM favorites WHERE account_id = ? AND kind = ? AND ref = ?').run(accountId, kind, id);
    this.#cache.delete(`${accountId}:${kind}`);
  }

  /** Ids mean something else at another provider. */
  clear(accountId: string) {
    this.#db.prepare('DELETE FROM favorites WHERE account_id = ?').run(accountId);
    this.forget(accountId);
  }

  forget(accountId: string) {
    for (const key of [...this.#cache.keys()]) if (key.startsWith(`${accountId}:`)) this.#cache.delete(key);
  }
}
