import { buildApp } from './app.ts';
import { loadConfig, type Config } from './config.ts';

let config: Config;
try {
  config = loadConfig();
} catch (err) {
  console.error(`Configuration error: ${(err as Error).message}`);
  process.exit(1);
}

const app = await buildApp(config);
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    // Live streams never end by themselves, so do not wait for them.
    app.server.closeAllConnections();
    app.close().then(() => process.exit(0), () => process.exit(1));
  });
}
await app.listen({ host: config.host, port: config.port });
