// Provider lists can hold a hundred thousand entries. They are read, sorted and searched here, beside the
// page, so that the remote never has to wait for them.
import './polyfills.ts';
import type { AppError } from '../../../server/errors.ts';
import { localBackend, type Device } from './local.ts';
import { shelf } from './shelf.ts';

export type ToWorker =
  | { type: 'start'; saved: string }
  | { type: 'ask'; id: number; method: string; path: string; body: unknown }
  | { type: 'fetched'; id: number; status: number; note: string; body: ArrayBuffer }
  | { type: 'found'; id: number; league: string };
export type FromWorker =
  | { type: 'ready' }
  | { type: 'answer'; id: number; value?: unknown; error?: { code?: string; message: string } }
  | { type: 'save'; data: string }
  | { type: 'fetch'; id: number; address: string; timeout: number }
  | { type: 'find'; id: number };

const send = (m: FromWorker) => postMessage(m);
const waiting = new Map<number, (m: any) => void>();
let count = 0;
const request = <T>(m: (id: number) => FromWorker) => new Promise<T>((done) => { const id = ++count; waiting.set(id, done); send(m(id)); });
let backend: ReturnType<typeof localBackend>;

onmessage = ({ data: m }: MessageEvent<ToWorker>) => {
  if (m.type === 'start') {
    const device: Device = {
      saved: m.saved,
      save: (data) => send({ type: 'save', data }),
      fetch: (address, timeout) => request((id) => ({ type: 'fetch', id, address, timeout })),
      espnFound: async () => (await request<{ league: string }>((id) => ({ type: 'find', id }))).league,
      lists: shelf,
    };
    backend = localBackend(device);
    return send({ type: 'ready' });
  }
  if (m.type === 'ask') {
    backend(m.method, m.path, m.body).then(
      (value) => send({ type: 'answer', id: m.id, value }),
      (err: AppError) => send({ type: 'answer', id: m.id, error: { code: err.code, message: err.message } }),
    );
    return;
  }
  waiting.get(m.id)?.(m);
  waiting.delete(m.id);
};
