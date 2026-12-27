import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Writes .br and .gz copies, so the server sends small files without compressing on each request. */
const precompress = (dir: string): Plugin => ({
  name: 'precompress',
  apply: 'build',
  closeBundle() {
    for (const f of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
      if (!/\.(js|css|html|svg)$/.test(f)) continue;
      const data = readFileSync(join(dir, f));
      writeFileSync(join(dir, `${f}.br`), brotliCompressSync(data));
      writeFileSync(join(dir, `${f}.gz`), gzipSync(data, { level: 9 }));
    }
  },
});

export default defineConfig({
  root: 'web',
  plugins: [react(), precompress('dist')],
  server: { port: 5173, proxy: { '/api': `http://127.0.0.1:${process.env.PORT ?? 3000}` } },
  build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 700 },
});
