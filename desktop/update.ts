// Finds, downloads and starts a newer installer from the project's releases.
import { createHash } from 'node:crypto';
import { open, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { newer, type Asset, type UpdateState } from '../shared/update.ts';

const REPO = 'kidkolb/iptv-fantasy-player';
const LATEST = `https://api.github.com/repos/${REPO}/releases/latest`;
const FILES = `https://github.com/${REPO}/releases/download/`;
const EVERY = 60 * 60_000;
const AGAIN = 5 * 60_000; // After a failed check.
const MAX = 400 << 20;

export interface UpdaterOptions {
  version: string;
  /** Emptied at every start. */
  folder: string;
  fetch: (url: string) => Promise<Response>;
  /** Starts the installer and closes the app. */
  install: (file: string) => Promise<void>;
  /** The installer check on a build machine serves its own release. Only this PC's own address is accepted. */
  testUrl?: string;
}

export class Updater {
  #o: UpdaterOptions;
  #latest: string;
  #files: string;
  #next = 0;
  #found: { version: string; asset: Asset } | null = null;
  #state: UpdateState['state'] = 'idle';
  #percent = 0;
  #checked = false;
  #asked = 0;

  constructor(o: UpdaterOptions) {
    this.#o = o;
    const test = o.testUrl && /^http:\/\/127\.0\.0\.1:\d+\//.exec(o.testUrl)?.[0];
    this.#latest = test ? o.testUrl! : LATEST;
    this.#files = test || FILES;
    void rm(o.folder, { recursive: true, force: true }).catch(() => {}); // Left from the last update.
  }

  /** Looks for a newer version now and then, or now when told to. */
  async status(now = false): Promise<UpdateState> {
    if (now && Date.now() - this.#asked > 5_000) this.#next = 0;
    if (Date.now() >= this.#next && !this.#busy) {
      await this.#look();
    }
    return { version: this.#found?.version ?? null, state: this.#state, percent: this.#percent, checked: this.#checked };
  }

  async #look() {
    this.#next = Date.now() + EVERY;
    this.#asked = Date.now();
    try {
      const res = await this.#o.fetch(this.#latest);
      if (!res.ok) throw new Error('status');
      this.#found = newer(await res.json(), this.#o.version, (v) => `IPTV-Player-Setup-${v}.exe`);
      this.#checked = true;
    } catch {
      this.#checked = false;
      this.#next = Date.now() + AGAIN; // No button then. The Settings page says why.
    }
  }

  get #busy() { return this.#state === 'downloading' || this.#state === 'installing'; }

  start() {
    if (!this.#found || this.#busy) return;
    this.#state = 'downloading';
    this.#percent = 0;
    const known = this.#found;
    // Several versions can come out while the app stays open: the newest is fetched, not the one first seen.
    void this.#look().then(() => this.#run((this.#found ??= known).asset)).catch(() => { this.#state = 'failed'; });
  }

  async #run(asset: Asset) {
    const url = String(asset.browser_download_url);
    // GitHub works the checksum out itself. Without one, or from another address, nothing is run.
    const digest = /^sha256:([0-9a-f]{64})$/.exec(String(asset.digest))?.[1];
    if (!digest || !url.startsWith(this.#files)) throw new Error('unexpected release');
    const res = await this.#o.fetch(url);
    if (!res.ok || !res.body) throw new Error('status');
    const size = Number(asset.size) || Number(res.headers.get('content-length'));
    await mkdir(this.#o.folder, { recursive: true });
    const file = join(this.#o.folder, asset.name);
    const hash = createHash('sha256');
    const out = await open(file, 'w');
    try {
      let done = 0;
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        done += chunk.length;
        if (done > MAX) throw new Error('size');
        hash.update(chunk);
        await out.writeFile(chunk);
        if (size) this.#percent = Math.min(100, Math.floor(done * 100 / size));
      }
    } finally {
      await out.close();
    }
    if (hash.digest('hex') !== digest) throw new Error('checksum');
    this.#state = 'installing';
    await this.#o.install(file);
  }
}
