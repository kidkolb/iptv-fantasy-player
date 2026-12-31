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
    // Drawn in 3D elsewhere. That is too much for a TV, so it plays clips of the same.
    const drawn = /\/(films|sky)\/index\.ts$/.exec(id)?.[1];
    if (drawn) return resolve(`web/src/tv/${drawn}.ts`);
    if (id.endsWith('/sky/scenes.ts')) return resolve('web/src/tv/scenes.ts');
    if (/^\.\.?\/downloads\.ts$/.test(id)) return resolve('web/src/tv/downloads.ts');
    // Windows only, and never opened here.
    if (/\/(pages\/Multiview|components\/(RedZone|GamePicker))\.tsx$/.test(id)) return '\0none';
    // Same pages, but video plays in the TV's own player.
    return id.endsWith('/player/Player.tsx') ? resolve('web/src/tv/TvPlayer.tsx') : null;
  },
  load: (id) => (id === '\0none' ? 'export const Multiview = () => null, RedZone = Multiview, GamePicker = Multiview;' : null),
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
