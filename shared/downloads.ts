// Downloading movies to watch later. The Windows app's server and the TV app's page each run one of these
// queues; how the bytes are fetched and kept is up to the Store.

export interface Download {
  /** The account and the movie. */
  id: string;
  accountId: string; itemId: string;
  name: string; image: string | null; ext: string;
  state: 'waiting' | 'downloading' | 'done' | 'failed';
  bytes: number;
  /** Null until the provider says, which a few never do. */
  size: number | null;
  /** Bytes a second lately, and the seconds spent so far. */
  rate: number; seconds: number;
  /** Why it waits or failed. */
  note: string | null;
}
export type Wanted = Pick<Download, 'accountId' | 'itemId' | 'name' | 'image' | 'ext'>;

export interface Store {
  load(): Download[];
  save(list: Download[]): void;
  /** Continues where the file ends. Resolves once it is whole; `on` gets how much is there, and the full size. */
  get(d: Download, on: (bytes: number, size: number | null) => void, signal: AbortSignal): Promise<void>;
  remove(d: Download): void;
  /** Why this has to wait right now, or null. */
  hold(d: Download): string | null;
  changed(): void;
}

const LATELY = 10_000; // The speed is measured over this long, so that the time left does not jump about.
const TRIES = 6;
/** Trying again would not help. */
const FINAL = new Set(['no_space', 'provider_not_found', 'not_found', 'not_a_file']);

export class Downloads {
  #store: Store;
  #list: Download[];
  #active: { d: Download; abort: AbortController; since: number[][]; saved: number } | null = null;
  #tries = new Map<string, { count: number; after: number }>();
  #timer: ReturnType<typeof setInterval> | undefined;
  #pause: number;

  /** `pause` is the wait before the first new try, in milliseconds. */
  constructor(store: Store, pause = 5_000) {
    this.#store = store;
    this.#pause = pause;
    this.#list = store.load().map((d) => (d.state === 'downloading' ? { ...d, state: 'waiting', rate: 0 } : d));
    this.check();
  }

  list(): Download[] { return this.#list; }
  find(id: string): Download | undefined { return this.#list.find((d) => d.id === id); }

  add(w: Wanted): Download {
    const id = `${w.accountId}-${w.itemId}`, old = this.find(id);
    if (old) { this.retry(id); return this.find(id)!; }
    const d: Download = { id, accountId: w.accountId, itemId: w.itemId, name: w.name, image: w.image, ext: w.ext, state: 'waiting', bytes: 0, size: null, rate: 0, seconds: 0, note: null };
    this.#list = [...this.#list, d];
    this.#keep();
    this.check();
    return this.find(id)!;
  }

  retry(id: string) {
    if (this.find(id)?.state !== 'failed') return;
    this.#tries.delete(id);
    this.#set(id, { state: 'waiting', note: null });
    this.#keep();
    this.check();
  }

  /** Stops it and deletes what there is of it. */
  remove(id: string) {
    const d = this.find(id);
    if (!d) return;
    if (this.#active?.d.id === id) this.#stop();
    this.#list = this.#list.filter((x) => x.id !== id);
    this.#tries.delete(id);
    this.#store.remove(d);
    this.#keep();
    this.check();
  }

  /** Lets go of the connection, for closing the app. The rest is fetched next time. */
  close() {
    clearInterval(this.#timer);
    this.#timer = undefined;
    if (this.#active) { this.#set(this.#active.d.id, { state: 'waiting', rate: 0 }); this.#stop(); this.#store.save(this.#list); }
  }

  /** Starts, holds or goes on. Also called when something begins to play, which goes first. */
  check() {
    if (this.#active) {
      const why = this.#store.hold(this.#active.d);
      if (why) { const { id } = this.#active.d; this.#stop(); this.#set(id, { state: 'waiting', rate: 0, note: why }); this.#keep(); } else this.#measure();
    }
    if (!this.#active) {
      for (const d of this.#list) {
        if (d.state !== 'waiting' || (this.#tries.get(d.id)?.after ?? 0) > Date.now()) continue;
        const why = this.#store.hold(d);
        if (why) { if (why !== d.note) { this.#set(d.id, { note: why }); this.#store.changed(); } continue; }
        void this.#run(d);
        break;
      }
    }
    const work = this.#list.some((d) => d.state === 'waiting' || d.state === 'downloading');
    if (work) this.#timer ??= setInterval(() => this.check(), 1_000);
    else { clearInterval(this.#timer); this.#timer = undefined; }
  }

  async #run(d: Download) {
    const mine = this.#active = { d, abort: new AbortController(), since: [] as number[][], saved: Date.now() };
    const current = () => this.#active === mine;
    this.#set(d.id, { state: 'downloading', note: null });
    let first = -1;
    try {
      await this.#store.get(this.find(d.id)!, (bytes, size) => {
        if (!current()) return;
        if (first < 0) first = bytes;
        else if (bytes - first > 1 << 20) this.#tries.delete(d.id); // It gets somewhere, so later trouble starts counting anew.
        this.#set(d.id, { bytes, size });
        if (!mine.since.length) mine.since.push([Date.now(), bytes]);
      }, mine.abort.signal);
      if (!current()) return;
      this.#measure();
      this.#set(d.id, { state: 'done', rate: 0, size: this.find(d.id)!.bytes });
    } catch (err) {
      if (!current()) return;
      const e = err as { code?: string; message?: string }, message = e.code && e.message || 'The download was interrupted.';
      const count = (this.#tries.get(d.id)?.count ?? 0) + 1;
      this.#tries.set(d.id, { count, after: Date.now() + Math.min(60_000, this.#pause * 2 ** (count - 1)) });
      this.#set(d.id, FINAL.has(e.code ?? '') || count >= TRIES ? { state: 'failed', rate: 0, note: message } : { state: 'waiting', rate: 0, note: `${message} Trying again soon.` });
    }
    this.#active = null;
    this.#keep();
    this.check();
  }

  /** Once a second: the speed and the time spent. */
  #measure() {
    const a = this.#active!, d = this.find(a.d.id)!, now = Date.now(), last = a.since.at(-1);
    if (!last) return;
    a.since.push([now, d.bytes]);
    while (a.since.length > 2 && now - a.since[1]![0]! > LATELY) a.since.shift();
    const [t, b] = a.since[0]! as [number, number];
    this.#set(d.id, { seconds: d.seconds + (now - last[0]!) / 1000, ...(now > t && { rate: Math.max(0, (d.bytes - b) / (now - t) * 1000) }) });
    if (now - a.saved > 15_000) { a.saved = now; this.#store.save(this.#list); }
    this.#store.changed();
  }

  #stop() { const a = this.#active; this.#active = null; a?.abort.abort(); }
  #set(id: string, now: Partial<Download>) { this.#list = this.#list.map((d) => (d.id === id ? { ...d, ...now } : d)); }
  #keep() { this.#store.save(this.#list); this.#store.changed(); }
}

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
export const megabytes = (bytes: number) => `${bytes > 0 && bytes < 1e7 ? (bytes / 1e6).toFixed(1) : whole.format(bytes / 1e6)} MB`;

/** "2 h 5 min", "3 min 20 s" or "45 s". */
export function lasting(seconds: number): string {
  const s = Math.max(1, Math.round(seconds));
  if (s >= 3600) return `${Math.floor(s / 3600)} h ${Math.floor(s / 60) % 60} min`;
  return s >= 60 ? `${Math.floor(s / 60)} min${s < 600 && s % 60 ? ` ${s % 60} s` : ''}` : `${s} s`;
}

/** Seconds until it is all there, or null while that cannot be said. */
export const timeLeft = (d: Download) => (d.state === 'downloading' && d.size && d.rate > 1000 && d.seconds >= 2 ? (d.size - d.bytes) / d.rate : null);

/** What to show about it, in order of importance. */
export function describe(d: Download): string[] {
  if (d.state === 'done') return [megabytes(d.bytes), `downloaded in ${lasting(d.seconds)}`];
  const amount = d.size ? `${megabytes(d.bytes)} of ${megabytes(d.size)}` : megabytes(d.bytes);
  if (d.state === 'failed') return [d.note ?? 'The download failed.', ...(d.bytes ? [amount] : [])];
  if (d.state === 'waiting') return [d.note ?? 'Waiting for its turn', ...(d.bytes ? [amount] : [])];
  const left = timeLeft(d);
  return [
    d.size || d.bytes ? amount : 'Starting…',
    ...(d.bytes && !d.size ? ['full size not given by the provider'] : []),
    left !== null ? `about ${lasting(left)} left` : 'working out the time left…',
    ...(d.rate ? [`${(d.rate / 1e6).toFixed(1)} MB per second`] : []),
    ...(d.seconds >= 1 ? [`${lasting(d.seconds)} so far`] : []),
  ];
}
