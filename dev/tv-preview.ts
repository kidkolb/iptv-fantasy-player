// Shows the TV app in a desktop browser, with the arrow keys, Enter and Escape as the remote.
// The Android side is imitated: no video plays, and saved data goes to the browser's local storage.
// Run `npm run tv:build` first, then `node dev/tv-preview.ts`.
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';

const PORT = Number(process.env.PORT ?? 3200);
const TYPES: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.webp': 'image/webp', '.webm': 'video/webm', '.txt': 'text/plain' };

const fake = `<script>
{
  const log = window.tvLog = [];
  let now = null, timer = 0;
  const send = (state) => now && window.tvEvent({ type: 'player', id: now.id, state, playing: now.playing, position: now.at, duration: now.live ? 0 : 5400000, ahead: 12000 });
  const say = (name) => (...a) => { log.push([name, ...a]); };
  window.Tv = {
    load: () => localStorage.getItem('tv') ?? '', save: (d) => localStorage.setItem('tv', d),
    play: (r) => { const q = JSON.parse(r); log.push(['play', q]); clearInterval(timer); now = { ...q, at: q.start, playing: true };
      setTimeout(() => send('buffering'), 50); setTimeout(() => send('ready'), 300);
      timer = setInterval(() => { if (now?.playing) now.at += 500; send('ready'); }, 500); },
    stop: () => { log.push(['stop']); clearInterval(timer); now = null; },
    pause: (p) => { if (now) now.playing = !p; send('ready'); }, seek: (ms) => { if (now) now.at = ms; send('ready'); },
    speed: say('speed'), type: (r) => { const q = JSON.parse(r); log.push(['type', q]); const value = prompt(q.label, q.value); window.tvEvent({ type: 'text', value: value ?? q.value }); }, espn: say('espn'), espnFound: () => '', exit: say('exit'), version: () => '1.0.0',
    update: (v) => { log.push(['update', v]); let percent = 0; const t = setInterval(() => { percent += 20; window.tvEvent({ type: 'update', state: percent > 100 ? 'key' : 'downloading', percent }); if (percent > 100) clearInterval(t); }, 200); },
  };
  const keys = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Escape: 'back', PageDown: 'forward', PageUp: 'rewind' };
  addEventListener('keydown', (e) => {
    if (!e.isTrusted) return; // Sent on by the app itself.
    const typing = e.target.matches?.('input:not([type=checkbox]):not([type=range])');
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
    const r = await fetch(target).catch(() => null);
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
