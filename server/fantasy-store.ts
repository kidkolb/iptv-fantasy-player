import type { DatabaseSync } from 'node:sqlite';
import { gunzipSync } from 'node:zlib';
import type { Open, SettingsStore } from './fantasy.ts';
import { readAll, type Upstream } from './upstream.ts';

// The parts of the fantasy feature that need Node. The TV app has its own.

export const fantasyStore = (db: DatabaseSync): SettingsStore => ({
  load: (userId) => (db.prepare('SELECT data FROM fantasy WHERE user_id = ?').get(userId) as { data: string } | undefined)?.data ?? null,
  save: (userId, data) => {
    db.prepare('INSERT INTO fantasy VALUES (?, ?) ON CONFLICT DO UPDATE SET data = excluded.data').run(userId, data);
  },
});

export const opener = (http: Upstream): Open => async (url, headers) => {
  const res = await http.open(new URL(url), { headers: { 'accept-encoding': 'gzip', ...headers }, signal: AbortSignal.timeout(15_000) });
  const body = await readAll(res.body, 8 * 1024 * 1024);
  const text = res.headers['content-encoding'] === 'gzip' ? gunzipSync(body, { maxOutputLength: 32 * 1024 * 1024 }) : body;
  return { status: res.status, text: text.toString('utf8') };
};
