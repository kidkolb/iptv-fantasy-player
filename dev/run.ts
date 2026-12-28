// Starts the API server and the Vite dev server together.
import { spawn } from 'node:child_process';

const children = ['dev:server', 'dev:web'].map((script) => spawn('npm', ['run', script], { stdio: 'inherit' }));
const stop = () => children.forEach((c) => c.kill('SIGTERM'));
for (const c of children) c.once('exit', (code) => { stop(); process.exitCode = code ?? 0; });
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
