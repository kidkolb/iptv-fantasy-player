// The web part of the Fire TV app. The result is packed into the APK by android/.
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { define } from './desktop/edition.ts';
import { licenses } from './desktop/licenses.ts';

const tv: Plugin = {
  name: 'tv',
  enforce: 'pre',
  resolveId(id) {
    if (/\/(films|sky)\/index\.ts$/.test(id)) return '\0no-films'; // Too heavy for a TV, and never asked for.
    // Same pages, but video plays in the TV's own player.
    return id.endsWith('/player/Player.tsx') ? resolve('web/src/tv/TvPlayer.tsx') : null;
  },
  load: (id) => (id === '\0no-films' ? 'export {}' : null),
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: licenses('.', 'tv') });
  },
};

export default defineConfig({
  root: 'web',
  mode: 'tv',
  define,
  plugins: [tv, react()],
  build: { outDir: '../dist-tv', emptyOutDir: true, target: 'chrome90', rolldownOptions: { input: 'web/tv.html' }, chunkSizeWarningLimit: 700 },
});
