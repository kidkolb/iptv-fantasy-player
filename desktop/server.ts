// The utility process that hosts the shared server.
import { enableCompileCache } from 'node:module';
import { startMockProvider } from '../dev/mock-provider.ts';
import { buildApp } from '../server/app.ts';
import type { UpdateState } from '../shared/update.ts';

export interface ServerStart { secret: string; dataDir: string; webDir: string; demoDir: string; cacheDir: string; allowPrivateHosts: boolean; nflUrl?: string; videoDir: string }
/** Asks the main process, which holds the visitor's ESPN sign-in and installs updates. */
type Ask = { ask: 'league'; path: string; players?: number[] } | { ask: 'picture'; url: string } | { ask: 'found' | 'startUpdate' } | { ask: 'update'; now: boolean } | { ask: 'show'; file: string };
export type ShellRequest = { id: number } & Ask;
export interface ShellReply { id: number; result: unknown }
export interface ServerReady { port: number; cookie: { name: string; value: string } }

// A steady port keeps the browser cache valid between launches; any free one is used if it is taken.
const PREFERRED_PORT = 47831;

const waiting = new Map<number, (result: any) => void>();
let lastId = 0;
function shell<T>(request: Ask): Promise<T> {
  return new Promise((resolve) => {
    waiting.set(++lastId, resolve);
    process.parentPort.postMessage({ ...request, id: lastId } satisfies ShellRequest);
  });
}

process.parentPort.once('message', async ({ data }: { data: ServerStart }) => {
  enableCompileCache(data.cacheDir);
  let demo: Promise<string> | undefined; // Started when first needed.
  const app = await buildApp({
    appSecret: data.secret,
    host: '127.0.0.1',
    port: PREFERRED_PORT,
    dataDir: data.dataDir,
    cookieSecure: false, // Loopback only; the traffic never leaves this PC.
    allowRegistration: false,
    allowPrivateHosts: data.allowPrivateHosts,
    trustProxy: false,
    sessionDays: 3650,
    upstreamTimeoutMs: 15_000,
  }, { webDir: data.webDir, desktop: true, nflUrl: data.nflUrl,
    demo: () => demo ??= startMockProvider(0, { demo: true, fixtures: data.demoDir, publicUrl: 'http://demo.invalid' }).then((m) => m.url),
    downloads: { folder: data.videoDir, show: (file) => void shell({ ask: 'show', file }) },
    update: { status: (now) => shell<UpdateState>({ ask: 'update', now }), start: () => shell({ ask: 'startUpdate' }) },
    leagues: {
      get: (path, players) => shell<{ status: number; text: string }>({ ask: 'league', path, players }),
      picture: (url) => shell<Uint8Array | null>({ ask: 'picture', url }),
      found: () => shell<{ leagueId: string; teamId: string | null; member: string | null } | null>({ ask: 'found' }),
    },
  });
  process.parentPort.on('message', (event: { data: ShellReply }) => {
    waiting.get(event.data.id)?.(event.data.result);
    waiting.delete(event.data.id);
  });

  await app.listen({ host: '127.0.0.1', port: PREFERRED_PORT })
    .catch(() => app.listen({ host: '127.0.0.1', port: 0 }));
  const ready: ServerReady = { port: (app.server.address() as { port: number }).port, cookie: app.localSession() };
  process.parentPort.postMessage(ready);
});
