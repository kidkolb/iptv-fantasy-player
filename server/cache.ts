interface Entry { value: unknown; weight: number; freshUntil: number; staleUntil: number }

export interface CachePolicy {
  ttlMs: number;
  /** After the TTL, how long the old value may still be served while a refresh runs or fails. */
  staleMs: number;
}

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

  constructor(maxWeight: number) {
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
    return this.#load(key, policy, load);
  }

  #load<T>(key: string, policy: CachePolicy, load: () => Promise<T>): Promise<T> {
    const running = this.#loading.get(key);
    if (running) return running as Promise<T>;
    const p: Promise<T> = load()
      .then((value) => {
        // Skipped if the key was cleared while loading.
        if (this.#loading.get(key) === p) this.#set(key, value, policy);
        return value;
      })
      .finally(() => {
        if (this.#loading.get(key) === p) this.#loading.delete(key);
      });
    this.#loading.set(key, p);
    return p;
  }

  #set(key: string, value: unknown, policy: CachePolicy) {
    this.#remove(key);
    const weight = Array.isArray(value) ? value.length + 1 : 10;
    const now = Date.now();
    this.#entries.set(key, { value, weight, freshUntil: now + policy.ttlMs, staleUntil: now + policy.ttlMs + policy.staleMs });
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
    for (const key of [...this.#entries.keys()]) if (key.startsWith(prefix)) this.#remove(key);
    for (const key of [...this.#loading.keys()]) if (key.startsWith(prefix)) this.#loading.delete(key);
  }
}
