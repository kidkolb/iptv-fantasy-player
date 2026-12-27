// The utility process that hosts the shared server.
import { enableCompileCache } from 'node:module';
import { buildApp } from '../server/app.ts';

export interface ServerStart { secret: string; dataDir: string; webDir: string; cacheDir: string; allowPrivateHosts: boolean }
export interface ServerReady { port: number; cookie: { name: string; value: string } }

// A steady port keeps the browser cache valid between launches; any free one is used if it is taken.
const PREFERRED_PORT = 47831;

process.parentPort.once('message', async ({ data }: { data: ServerStart }) => {
  enableCompileCache(data.cacheDir);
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
  }, { webDir: data.webDir, desktop: true });

  await app.listen({ host: '127.0.0.1', port: PREFERRED_PORT })
    .catch(() => app.listen({ host: '127.0.0.1', port: 0 }));
  const ready: ServerReady = { port: (app.server.address() as { port: number }).port, cookie: app.localSession() };
  process.parentPort.postMessage(ready);
});
