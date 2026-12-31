// Movies kept on this PC, for the Windows app. They are ordinary files in the Videos folder.
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { statfs } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { FastifyInstance } from 'fastify';
import { Downloads, megabytes, type Download, type Store } from '../shared/downloads.ts';
import type { Playback } from '../shared/types.ts';
import type { AccountStore } from './accounts.ts';
import { requireUser } from './auth.ts';
import type { Catalog } from './catalog.ts';
import { AppError, notFound, statusError } from './errors.ts';
import type { Upstream } from './upstream.ts';
import type { Xtream } from './xtream.ts';

const SPARE = 500e6; // Left free on the disk.
const TYPES: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', mkv: 'video/x-matroska', webm: 'video/webm', mov: 'video/quicktime', ts: 'video/mp2t' };

/** What each account is playing, since many subscriptions allow only one stream at once. */
export class Watching {
  #open = new Map<string, number>();
  #last = new Map<string, number>();
  onStart = () => {};
  /** Something of this account was asked for. HLS asks again every few seconds. */
  touch(account: string) { this.#last.set(account, Date.now()); this.onStart(); }
  /** A stream is open until the returned function is called. */
  begin(account: string): () => void {
    this.#open.set(account, (this.#open.get(account) ?? 0) + 1);
    this.touch(account);
    return () => { this.#open.set(account, this.#open.get(account)! - 1); };
  }
  count(account: string) { return Math.max(this.#open.get(account) ?? 0, Date.now() - (this.#last.get(account) ?? 0) < 20_000 ? 1 : 0); }
}

/** A name that Windows accepts and people recognise. */
export function fileName(name: string, ext: string, taken: (file: string) => boolean): string {
  let base = name.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120).replace(/[. ]+$/, '');
  if (!base || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(base)) base = `Movie ${base}`.trim();
  for (let i = 1; ; i++) {
    const file = `${base}${i > 1 ? ` (${i})` : ''}.${ext}`;
    if (!taken(file)) return file;
  }
}

export interface DownloadOptions { folder: string; show?(file: string): void; retryMs?: number }
interface Saved { user: number; files: Record<string, string>; list: Download[] }

class Disk implements Store {
  user = 0;
  queue: Downloads | null = null;
  #files: Record<string, string> = {};
  #busy: Promise<unknown> = Promise.resolve();
  #limits = new Map<string, number>();
  readonly #folder: string;
  readonly #index: string;
  readonly #deps: Deps;
  constructor(folder: string, index: string, deps: Deps) { this.#folder = folder; this.#index = index; this.#deps = deps; }

  file(id: string) { return join(this.#folder, this.#files[id]!); }

  load() {
    let s: Saved;
    try { s = JSON.parse(readFileSync(this.#index, 'utf8')); } catch { return []; }
    this.user = s.user;
    this.#files = s.files;
    return s.list.filter((d) => s.files[d.id] && (d.state !== 'done' || existsSync(this.file(d.id)))); // People tidy their folders.
  }
  save(list: Download[]) {
    const files = this.#files;
    mkdirSync(dirname(this.#index), { recursive: true });
    writeFileSync(`${this.#index}.new`, JSON.stringify({ user: this.user, files, list } satisfies Saved));
    renameSync(`${this.#index}.new`, this.#index);
  }
  changed() {}

  hold(d: Download) {
    const most = this.#limits.get(d.accountId) ?? 0;
    if (!most || this.#deps.watching.count(d.accountId) < most) return null;
    return `Waiting while you watch, because your provider allows ${most === 1 ? 'one stream' : `${most} streams`} at once.`;
  }

  get(d: Download, on: (bytes: number, size: number | null) => void, signal: AbortSignal) {
    // The one before has to have let go of the file first.
    const run = this.#busy.then(() => this.#get(d, on, signal));
    this.#busy = run.catch(() => {});
    return run;
  }

  async #get(d: Download, on: (bytes: number, size: number | null) => void, signal: AbortSignal) {
    const { accounts, catalog, xtream, http } = this.#deps;
    signal.throwIfAborted();
    const account = accounts.get(this.user, d.accountId);
    this.#limits.set(d.accountId, await catalog.status(account).then((s) => s.maxConnections ?? 0, () => 0));
    this.queue?.check();
    signal.throwIfAborted();
    const [source] = xtream.sources(account.credentials, 'movie', d.itemId, d.ext, null);
    if (source!.type !== 'file') throw new AppError(400, 'not_a_file', 'Your provider only streams this movie, so it cannot be downloaded.');

    mkdirSync(this.#folder, { recursive: true });
    this.#files[d.id] ??= fileName(d.name, d.ext, (f) => Object.values(this.#files).includes(f) || existsSync(join(this.#folder, f)) || existsSync(join(this.#folder, `${f}.part`)));
    const part = `${this.file(d.id)}.part`;
    let from = existsSync(part) ? statSync(part).size : 0;
    let res = await http.open(new URL(source!.url), { signal, headers: from ? { range: `bytes=${from}-` } : {} });
    const drop = () => { res.body.on('error', () => {}).destroy(); };
    const total = /\/(\d+)$/.exec(String(res.headers['content-range'] ?? ''))?.[1];
    if (from && (res.status === 416 || (res.status === 206 && d.size && Number(total) !== d.size))) {
      drop();
      if (res.status === 416 && Number(total) === from) { renameSync(part, this.file(d.id)); on(from, from); return; }
      from = 0; // Another file than last time.
      res = await http.open(new URL(source!.url), { signal });
    }
    if (res.status !== 200 && res.status !== 206) { drop(); throw statusError(res.status); }
    if (/html|mpegurl/i.test(String(res.headers['content-type'] ?? ''))) {
      drop();
      throw new AppError(502, 'not_a_file', 'Your provider did not send this movie as a file, so it cannot be downloaded.');
    }
    if (res.status === 200) from = 0; // It cannot continue halfway.
    const length = Number(res.headers['content-length']) || 0, size = length ? from + length : null;
    const { bavail, bsize } = await statfs(this.#folder), free = bavail * bsize;
    if (length > free - SPARE) {
      drop();
      throw new AppError(507, 'no_space', `There is not enough space: this needs ${megabytes(length)} and ${megabytes(Math.max(0, free - SPARE))} can be used.`);
    }
    let bytes = from;
    on(bytes, size);
    const count = new Transform({ transform(chunk: Buffer, _enc, done) { bytes += chunk.length; on(bytes, size); done(null, chunk); } });
    try {
      await pipeline(res.body, count, createWriteStream(part, { flags: from ? 'a' : 'w' }), { signal });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOSPC') throw new AppError(507, 'no_space', 'There is no space left on this PC.');
      throw new AppError(502, 'provider_unreachable', 'The connection was lost.');
    }
    if (size && bytes < size) throw new AppError(502, 'provider_unreachable', 'The connection was lost.');
    renameSync(part, this.file(d.id));
  }

  remove(d: Download) {
    if (!this.#files[d.id]) return;
    const file = this.file(d.id);
    delete this.#files[d.id];
    void this.#busy.then(() => { for (const f of [file, `${file}.part`]) rmSync(f, { force: true, maxRetries: 3 }); }).catch(() => {});
  }
}

interface Deps { accounts: AccountStore; catalog: Catalog; xtream: Xtream; http: Upstream; watching: Watching }

export function registerDownloads(app: FastifyInstance, opts: DownloadOptions, index: string, deps: Deps) {
  const disk = new Disk(opts.folder, index, deps);
  const queue = disk.queue = new Downloads(disk, opts.retryMs);
  deps.watching.onStart = () => queue.check();
  app.addHook('preClose', async () => queue.close());
  const id = { schema: { params: { type: 'object', required: ['id'], properties: { id: { type: 'string', maxLength: 120 } } } } };
  type P = { Params: { id: string } };
  const find = (req: Parameters<typeof requireUser>[0], done = false) => {
    const d = requireUser(req).id === disk.user ? queue.find((req.params as P['Params']).id) : undefined;
    if (!d || (done && d.state !== 'done')) throw notFound('This download');
    if (done && !existsSync(disk.file(d.id))) throw new AppError(404, 'not_found', 'The file was moved or deleted.');
    return d;
  };

  app.get('/api/downloads', async (req) => (requireUser(req).id === disk.user ? queue.list() : []));
  app.post<{ Body: { accountId: string; itemId: string } }>('/api/downloads', {
    schema: { body: { type: 'object', required: ['accountId', 'itemId'], additionalProperties: false, properties: { accountId: { type: 'string', maxLength: 50 }, itemId: { type: 'string', pattern: '^\\d{1,20}$' } } } },
  }, async (req) => {
    const user = requireUser(req).id, { accountId, itemId } = req.body;
    const m = await deps.catalog.movie(user, deps.accounts.get(user, accountId), itemId);
    disk.user = user;
    return queue.add({ accountId, itemId, name: m.name, image: m.image, ext: m.ext });
  });
  app.post<P>('/api/downloads/:id/retry', id, async (req) => { queue.retry(find(req).id); return { ok: true }; });
  app.post<P>('/api/downloads/:id/show', id, async (req) => { opts.show?.(disk.file(find(req, true).id)); return { ok: true }; });
  app.delete<P>('/api/downloads/:id', id, async (req) => { queue.remove(find(req).id); return { ok: true }; });
  app.get<P>('/api/downloads/:id/play', id, async (req): Promise<Playback> => {
    const d = find(req, true);
    return { live: false, sources: [{ type: 'file', url: `/api/downloads/${encodeURIComponent(d.id)}/file` }] };
  });
  app.get<P>('/api/downloads/:id/file', { ...id, exposeHeadRoute: false }, async (req, reply) => {
    const d = find(req, true), file = disk.file(d.id), { size } = statSync(file);
    reply.header('accept-ranges', 'bytes').header('content-security-policy', 'sandbox').type(TYPES[d.ext] ?? 'application/octet-stream');
    const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (!r || !(r[1] || r[2])) return reply.header('content-length', size).send(createReadStream(file));
    const start = r[1] ? Number(r[1]) : Math.max(0, size - Number(r[2])), end = r[1] && r[2] ? Math.min(Number(r[2]), size - 1) : size - 1;
    if (start > end) return reply.code(416).header('content-range', `bytes */${size}`).send();
    return reply.code(206).header('content-range', `bytes ${start}-${end}/${size}`).header('content-length', end - start + 1).send(createReadStream(file, { start, end }));
  });
}
