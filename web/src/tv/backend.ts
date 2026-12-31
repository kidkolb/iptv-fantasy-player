import type { FromWorker, ToWorker } from './backend.worker.ts';
import type { Device } from './local.ts';

type Backend = (method: string, path: string, body: unknown) => Promise<unknown>;

/** Only fetches: the bytes are read elsewhere. */
async function load(address: string, timeout: number) {
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), timeout);
  try {
    const res = await fetch(address, { signal: abort.signal });
    return { status: res.status, note: res.headers.get('x-native') ?? '', body: await res.arrayBuffer() };
  } catch {
    return { status: 0, note: abort.signal.aborted ? 'timeout' : 'network', body: new ArrayBuffer(0) };
  } finally {
    clearTimeout(timer);
  }
}

/** Answers the app's requests on the device: beside the page if the TV can do that, or else in it. */
export function startBackend(): Backend {
  const asked = new Map<number, { done: (v: unknown) => void; fail: (e: unknown) => void }>();
  const backend = new Promise<Backend>((use) => {
    const here = () => Promise.all([import('./local.ts'), import('./shelf.ts')]).then(([m, { shelf }]) => use(m.localBackend({
      saved: window.Tv.load(), save: (d) => window.Tv.save(d), fetch: load, espnFound: async () => window.Tv.espnFound(), lists: shelf,
    } satisfies Device)));
    let worker: Worker;
    try { worker = new Worker(new URL('./backend.worker.ts', import.meta.url), { type: 'module' }); } catch { return void here(); }
    const patience = setTimeout(() => { worker.terminate(); void here(); }, 5_000);
    const send = (m: ToWorker, move: Transferable[] = []) => worker.postMessage(m, move);
    worker.onerror = (e) => {
      console.warn('The worker stopped:', e.message);
      clearTimeout(patience);
      for (const { fail } of asked.values()) fail(new Error('stopped'));
      void here(); // Does nothing when it had already started.
    };
    worker.onmessage = async ({ data: m }: MessageEvent<FromWorker>) => {
      if (m.type === 'ready') {
        clearTimeout(patience);
        let count = 0;
        use((method, path, body) => new Promise((done, fail) => { const id = ++count; asked.set(id, { done, fail }); send({ type: 'ask', id, method, path, body }); }));
      } else if (m.type === 'answer') {
        const a = asked.get(m.id);
        asked.delete(m.id);
        if (m.error) a?.fail(m.error); else a?.done(m.value);
      } else if (m.type === 'save') window.Tv.save(m.data);
      else if (m.type === 'find') send({ type: 'found', id: m.id, league: window.Tv.espnFound() });
      else { const r = await load(m.address, m.timeout); send({ type: 'fetched', id: m.id, ...r }, [r.body]); }
    };
    send({ type: 'start', saved: window.Tv.load() });
  });
  return async (method, path, body) => (await backend)(method, path, body);
}
