// Bundles the desktop entry points. One file per process loads much faster than node_modules.
import { rmSync } from 'node:fs';
import { build } from 'esbuild';
import { define } from './edition.ts';

rmSync('dist-desktop', { recursive: true, force: true });
await build({
  entryPoints: { main: 'desktop/main.ts', server: 'desktop/server.ts' },
  outdir: 'dist-desktop',
  outExtension: { '.js': '.cjs' },
  bundle: true,
  minify: true,
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  external: ['electron'],
  define,
  // import.meta.url only locates the web files for the hosted version; the desktop passes webDir.
  logOverride: { 'empty-import-meta': 'silent' },
});
