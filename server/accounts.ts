import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Account } from '../shared/types.ts';
import type { Sealer } from './crypto.ts';
import { AppError, notFound } from './errors.ts';
import { DEMO_HOST } from './upstream.ts';
import type { Credentials } from './xtream.ts';

/** The built-in demo provider. The name never resolves; Upstream answers for it. */
export const DEMO: Credentials = { serverUrl: `http://${DEMO_HOST}`, username: 'demo', password: 'demo-pass' };

interface Row { id: string; user_id: number; name: string; server_url: string; credentials: string; revision: number }

export interface OpenAccount { id: string; name: string; revision: number; credentials: Credentials }

/** Stored provider accounts. Every query is scoped to the owning user. */
export class AccountStore {
  #db: DatabaseSync;
  #sealer: Sealer;

  constructor(db: DatabaseSync, sealer: Sealer) {
    this.#db = db;
    this.#sealer = sealer;
  }

  #context = (userId: number, id: string) => `account:${userId}:${id}`;

  #open(row: Row): Credentials | null {
    const json = this.#sealer.open(row.credentials, this.#context(row.user_id, row.id));
    if (!json) return null;
    const { u, p } = JSON.parse(json) as { u: string; p: string };
    return { serverUrl: row.server_url, username: u, password: p };
  }

  #seal(userId: number, id: string, c: Credentials) {
    return this.#sealer.seal(JSON.stringify({ u: c.username, p: c.password }), this.#context(userId, id));
  }

  list(userId: number): Account[] {
    const rows = this.#db.prepare('SELECT * FROM accounts WHERE user_id = ? ORDER BY created_at, name').all(userId) as unknown as Row[];
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      serverUrl: row.server_url,
      demo: row.server_url === DEMO.serverUrl,
      usernameHint: `${this.#open(row)?.username.slice(0, 2) ?? ''}•••`,
    }));
  }

  revision(userId: number, id: string): number | null {
    const row = this.#db.prepare('SELECT revision FROM accounts WHERE id = ? AND user_id = ?').get(id, userId) as { revision: number } | undefined;
    return row?.revision ?? null;
  }

  get(userId: number, id: string): OpenAccount {
    const row = this.#db.prepare('SELECT * FROM accounts WHERE id = ? AND user_id = ?').get(id, userId) as unknown as Row | undefined;
    if (!row) throw notFound('This account');
    const credentials = this.#open(row);
    if (!credentials) {
      throw new AppError(409, 'credentials_unreadable',
        'The saved login can no longer be decrypted because the server secret changed. Remove this account and add it again.');
    }
    return { id: row.id, name: row.name, revision: row.revision, credentials };
  }

  add(userId: number, name: string, c: Credentials): string {
    const id = randomUUID();
    this.#db.prepare('INSERT INTO accounts (id, user_id, name, server_url, credentials, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, userId, name, c.serverUrl, this.#seal(userId, id, c), Date.now());
    return id;
  }

  /** Raising the revision invalidates cached data and media links issued for the old login. */
  update(userId: number, id: string, name: string, c: Credentials) {
    this.#db.prepare('UPDATE accounts SET name = ?, server_url = ?, credentials = ?, revision = revision + 1 WHERE id = ? AND user_id = ?')
      .run(name, c.serverUrl, this.#seal(userId, id, c), id, userId);
  }

  remove(userId: number, id: string): boolean {
    return this.#db.prepare('DELETE FROM accounts WHERE id = ? AND user_id = ?').run(id, userId).changes > 0;
  }
}
