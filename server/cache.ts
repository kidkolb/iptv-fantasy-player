interface Entry { value: unknown; weight: number; freshUntil: number; staleUntil: number }

export interface CachePolicy {
  ttlMs: number;
  /** After the TTL, how long the old value may still be served while a refresh runs or fails. */
  staleMs: number;
  /** Also kept in the keeper, if there is one. */
  keep?: boolean;
}

/** Somewhere that outlasts the app being closed. */
export interface Keeper {
  load(key: string): Promise<{ at: number; value: unknown } | null>;
  save(key: string, value: unknown): Promise<void>;
  clear(prefix: string): Promise<void>;
}

/** An old copy is shown for a while before it is replaced, so that opening the app is not held up. */
const SETTLE = 90_000;

/**
 * Bounded in-memory cache for provider metadata; never used for media.
 * Concurrent loads of one key share a single request, and expired values are served at once while
 * being refreshed, so a slow or failing provider does not block browsing.
 */
export class Cache {
  #entries = new Map<string, Entry>(); // Insertion order doubles as LRU order.
  #loading = new Map<string, Promise<unknown>>();
  #weight = 0;
  #maxWeight: number;

  #keeper: Keeper | undefined;

  constructor(maxWeight: number, keeper?: Keeper) {
    this.#keeper = keeper;
    this.#maxWeight = maxWeight;
  }

  async get<T>(key: string, policy: CachePolicy, load: () => Promise<T>, refresh = false): Promise<T> {
    const hit = this.#entries.get(key);
    const now = Date.now();
    if (hit && !refresh && now < hit.staleUntil) {
      this.#entries.delete(key);
      this.#entries.set(key, hit);
      if (now >= hit.freshUntil) {
        hit.freshUntil = now + 30_000; // Wait before the next attempt if this one fails.
        this.#load(key, policy, load).catch(() => {});
      }
      return hit.value as T;
    }
    return this.#load(key, policy, load, !refresh);
  }

  #load<T>(key: string, policy: CachePolicy, load: () => Promise<T>, useKept = false): Promise<T> {
    const running = this.#loading.get(key);
    if (running) return running as Promise<T>;
    const keeper = policy.keep ? this.#keeper : undefined;
    const current = () => this.#loading.get(key) === p; // Not if the key was cleared while loading.
    const find = async () => {
      const kept = useKept && keeper ? await keeper.load(key).catch(() => null) : null;
      if (kept && Date.now() < kept.at + policy.ttlMs + policy.staleMs) {
        if (current()) this.#set(key, kept.value, policy, kept.at);
        return kept.value as T;
      }
      const value = await load();
      if (current()) {
        this.#set(key, value, policy);
        if (!Array.isArray(value) || value.length) keeper?.save(key, value).catch(() => {});
      }
      return value;
    };
    const p: Promise<T> = find()
      .finally(() => {
        if (current()) this.#loading.delete(key);
      });
    this.#loading.set(key, p);
    return p;
  }

  #set(key: string, value: unknown, policy: CachePolicy, at = Date.now()) {
    this.#remove(key);
    const weight = Array.isArray(value) ? value.length + 1 : 10;
    this.#entries.set(key, { value, weight, freshUntil: Math.max(at + policy.ttlMs, at < Date.now() - SETTLE ? Date.now() + SETTLE : 0), staleUntil: at + policy.ttlMs + policy.staleMs });
    this.#weight += weight;
    for (const [oldest, e] of this.#entries) {
      if (this.#weight <= this.#maxWeight || oldest === key) break;
      // A list too large for the limit stays until another large one comes: without it, every page of it would
      // load the whole list again.
      if (e.weight > this.#maxWeight && weight < this.#maxWeight / 2) continue;
      this.#remove(oldest);
    }
  }

  #remove(key: string) {
    this.#weight -= this.#entries.get(key)?.weight ?? 0;
    this.#entries.delete(key);
  }

  clear(prefix: string) {
    this.#keeper?.clear(prefix).catch(() => {});
    for (const key of [...this.#entries.keys()]) if (key.startsWith(prefix)) this.#remove(key);
    for (const key of [...this.#loading.keys()]) if (key.startsWith(prefix)) this.#loading.delete(key);
  }
}
