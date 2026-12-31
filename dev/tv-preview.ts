// Shows the TV app in a desktop browser, with the arrow keys, Enter and Escape as the remote.
// The Android side is imitated: no video plays, and saved data goes to the browser's local storage.
// Run `npm run tv:build` first, then `node dev/tv-preview.ts`.
import { playerFilter } from '../server/league.ts';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';

const PORT = Number(process.env.PORT ?? 3200);
const TYPES: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.webp': 'image/webp', '.webm': 'video/webm', '.txt': 'text/plain' };

const fake = `<script>
{
  const log = window.tvLog = [], files = {};
  const screens = window.tvScreens = [];
  const send = (state, n = 0) => { const now = screens[n]; if (now) window.tvEvent({ type: 'player', id: now.id, state, playing: now.playing, position: now.at, duration: now.live ? 0 : 5400000, ahead: 12000 }); };
  const say = (name) => (...a) => { log.push([name, ...a]); };
  window.Tv = {
    load: () => localStorage.getItem('tv') ?? '', save: (d) => localStorage.setItem('tv', d),
    play: (r) => { const q = JSON.parse(r), n = q.screen; log.push(['play', q]); clearInterval(screens[n]?.timer); const now = screens[n] = { ...q, at: q.start, playing: true };
      setTimeout(() => send('buffering', n), 50); setTimeout(() => send('ready', n), 300);
      now.tracks = q.live ? { audio: [], text: [] } : { audio: [{ key: 1, name: 'English', language: 'en', on: true }, { key: 2, name: 'Spanish', language: 'es', on: false }], text: [{ key: 3, name: 'English', language: 'en', on: false }] };
      setTimeout(() => window.tvEvent({ type: 'tracks', id: q.id, ...now.tracks }), 250);
      now.timer = setInterval(() => { if (now.playing) now.at += 500; send('ready', n); }, 500); },
    arrange: (all) => { for (const p of JSON.parse(all)) if (screens[p.screen]) Object.assign(screens[p.screen], p); },
    stop: (n) => { log.push(['stop', n]); clearInterval(screens[n]?.timer); delete screens[n]; },
    getFile: (r) => {
      const q = JSON.parse(r), size = 1_850_000_000; log.push(['getFile', q]);
      clearInterval(window.tvFetch); files[q.file] ??= 0;
      window.tvFetch = setInterval(() => {
        files[q.file] = Math.min(size, files[q.file] + 12_000_000 * (window.tvFast ?? 1));
        const bytes = files[q.file], done = bytes === size;
        if (done) clearInterval(window.tvFetch);
        window.tvEvent({ type: 'download', id: q.id, state: done ? 'done' : 'going', bytes, size });
      }, 1000);
    },
    stopFile: () => { log.push(['stopFile']); clearInterval(window.tvFetch); },
    dropFile: (f) => { log.push(['dropFile', f]); delete files[f]; },
    choose: (text, key) => { log.push(['choose', text, key]); const now = screens[0]; for (const t of now.tracks[text ? 'text' : 'audio']) t.on = t.key === key; window.tvEvent({ type: 'tracks', id: now.id, ...now.tracks }); },
    pause: (p) => { if (screens[0]) screens[0].playing = !p; send('ready'); }, seek: (ms) => { if (screens[0]) screens[0].at = ms; send('ready'); },
    speed: say('speed'), type: (r) => { const q = JSON.parse(r); log.push(['type', q]); const value = prompt(q.label, q.value); window.tvEvent({ type: 'text', value: value ?? q.value }); }, espn: say('espn'), espnFound: () => '', exit: say('exit'), version: () => '1.0.0',
    update: (v) => { log.push(['update', v]); let percent = 0; const t = setInterval(() => { percent += 20; window.tvEvent({ type: 'update', state: percent > 100 ? 'key' : 'downloading', percent }); if (percent > 100) clearInterval(t); }, 200); },
  };
  const keys = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Escape: 'back', PageDown: 'forward', PageUp: 'rewind' };
  addEventListener('keydown', (e) => {
    if (!e.isTrusted) return; // Sent on by the app itself.
    const typing = e.target.matches?.('input:not([type=checkbox]):not([type=range]):not([type=radio])');
    const key = keys[e.key] ?? (typing ? null : { Enter: 'ok', m: 'menu' }[e.key]);
    if (!key) return;
    e.preventDefault();
    e.stopPropagation(); // As on the TV, where the page never sees the button itself.
    window.tvEvent({ type: 'key', key, repeat: e.repeat });
  }, true);
}
</script>`;

createServer(async (req, res) => {
  const url = new URL(req.url!, 'http://localhost');
  if (url.pathname === '/native/update') {
    return res.writeHead(200, { 'content-type': 'text/plain' }).end(JSON.stringify({ tag_name: 'v99.0.0', assets: [{ name: 'IPTV-Player-FireTV.apk' }] }));
  }
  if (url.pathname.startsWith('/native/')) {
    const target = url.pathname === '/native/league'
      ? `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl${url.searchParams.get('p')}` : url.searchParams.get('u')!;
    const players = url.searchParams.get('players');
    const r = await fetch(target, players ? { headers: playerFilter(players.split(',').map(Number)) } : {}).catch(() => null);
    res.writeHead(r?.status ?? 502, { 'x-native': r ? 'ok' : 'network', 'content-type': r?.headers.get('content-type') ?? 'text/plain' });
    return res.end(r ? Buffer.from(await r.arrayBuffer()) : '');
  }
  const file = join('dist-tv', url.pathname);
  if (extname(url.pathname) && existsSync(file)) {
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    return createReadStream(file).pipe(res);
  }
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(readFileSync('dist-tv/tv.html', 'utf8').replace('<head>', `<head>${fake}`));
}).listen(PORT, '127.0.0.1', () => console.log(`TV preview on http://localhost:${PORT}`));
