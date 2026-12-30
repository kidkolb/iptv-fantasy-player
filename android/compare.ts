// Temporary: the published app and the new one with a provider whose logos hang or are huge.
import { execFileSync, spawnSync } from 'node:child_process';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
const APP = 'io.github.kidkolb.iptvplayer', adb = (...a: string[]) => execFileSync('adb', a, { maxBuffer: 64 << 20 }), shell = (c: string) => adb('shell', c).toString().trim();
const big = readFileSync('/tmp/big.png'), N = 30000;
let open = 0, most = 0, asked = 0;
const live = JSON.stringify(Array.from({ length: N }, (_, i) => ({ num: i + 1, name: `US: Channel number ${i}`, stream_type: 'live', stream_id: 100000 + i, stream_icon: `http://10.0.2.2:8096/logo/${i % 3 === 2 ? 'big' : 'hang'}/${i}.png`, category_id: String(1 + Math.floor(i / 100)) })));
const cats = JSON.stringify(Array.from({ length: 300 }, (_, i) => ({ category_id: String(i + 1), category_name: `Group ${i}`, parent_id: 0 })));
http.createServer((q, r) => {
  const u = new URL(q.url!, 'http://x');
  if (u.pathname.startsWith('/logo')) { asked++; most = Math.max(most, ++open); r.on('close', () => open--); if (u.pathname.includes('big')) { r.writeHead(200, { 'content-type': 'image/png' }); r.end(big); } return; }
  const a = u.searchParams.get('action'); r.writeHead(200, { 'content-type': 'application/json' });
  r.end(!a ? JSON.stringify({ user_info: { auth: 1, status: 'Active', max_connections: '2', active_cons: '0', exp_date: '1900000000', allowed_output_formats: ['ts'] }, server_info: {} }) : a === 'get_live_streams' ? live : a === 'get_live_categories' ? cats : '[]');
}).listen(8096, '0.0.0.0');
async function connect() {
  for (let i = 0; i < 40; i++, await sleep(1000)) {
    const s = /@(webview_devtools_remote_\d+)/.exec(shell('cat /proc/net/unix'))?.[1];
    if (!s) continue;
    adb('forward', 'tcp:9333', `localabstract:${s}`);
    const p = ((await fetch('http://127.0.0.1:9333/json').then((r) => r.json(), () => [])) as any[]).find((x) => x.url.includes('appassets'));
    if (!p) continue;
    const ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((d) => { ws.onopen = d; });
    let id = 0; const w = new Map<number, (r: any) => void>(); ws.onmessage = (m) => { const r = JSON.parse(String(m.data)); w.get(r.id)?.(r); };
    return (expression: string, ms = 60_000): Promise<any> => { const n = ++id; return Promise.race([new Promise<any>((d) => { w.set(n, d); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } })); }).then((r) => r.result?.exceptionDetails ? 'ERR ' + JSON.stringify(r.result.exceptionDetails).slice(0, 200) : r.result?.result?.value), sleep(ms).then(() => `NO ANSWER in ${ms} ms`)]); };
  }
  throw new Error('no page');
}
const key = (c: number) => { const t = Date.now(); shell(`input keyevent ${c}`); return Date.now() - t; };
for (const [name, apk] of [['old', '/tmp/old.apk'], ['new', '/tmp/new.apk'], ['old', '/tmp/old.apk'], ['new', '/tmp/new.apk']] as const) {
  try {
    try { adb('uninstall', APP); } catch {}
    adb('install', '-r', apk); shell('logcat -c'); shell(`monkey -p ${APP} -c android.intent.category.LEANBACK_LAUNCHER 1`);
    const page = await connect(); await sleep(3000);
    const say = (...a: unknown[]) => console.log('CMP', name, ...a);
    await page(`{ const set = (n, v) => { const e = document.querySelector('[name=' + n + ']'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); }; set('name','T'); set('serverUrl','10.0.2.2:8096'); set('username','demo'); set('password','p'); document.querySelector('[name=authorised]').click(); document.querySelector('form .primary').click(); window.gap = 0; let l = performance.now(); setInterval(() => { const n = performance.now(); gap = Math.max(gap, n - l); l = n; }, 20); }`);
    await page(`new Promise(async (d) => { while (!document.querySelector('.account a')) await new Promise(r => setTimeout(r, 100)); document.querySelector('.account a').click(); while (!document.querySelector('.channels a.channel')) await new Promise(r => setTimeout(r, 100)); d(1); })`);
    most = open; asked = 0;
    const look = async (what: string) => say(what, '| own file ms', await page(`(async () => { const t = performance.now(); await fetch('/sounds-like-nothing.txt?' + t); return Math.round(performance.now() - t); })()`), '| list answer ms', await page(`new Promise(async (d) => { const t = performance.now(); const b = [...document.querySelectorAll('.category-list button')]; const x = b[2 + Math.floor(Math.random() * 200)]; x.click(); const was = document.querySelector('.channels a.channel')?.textContent; while (document.querySelector('.channels a.channel')?.textContent === was && performance.now() - t < 30000) await new Promise(r => setTimeout(r, 20)); d(Math.round(performance.now() - t)); })`), '| stall', await page('{ const g = Math.round(gap); gap = 0; g }'), '| logos asked', asked, 'at once', most, '| MB', /TOTAL(?: PSS)?:?\s+(\d+)/.exec(shell(`dumpsys meminfo ${APP}`))?.[1], '| gone', shell('logcat -d | grep -cE "Render process gone|ANR in|OutOfMemory|lowmemorykiller.*iptv" || true'));
    await sleep(2000); await look('list just opened');
    await page(`document.querySelector('.category-list button').focus()`);
    const t = Date.now(); key(23); say('OK on All took', Date.now() - t, 'ms'); await sleep(1500); await look('after All');
    await page(`document.querySelector('.category-list button').click()`); await sleep(500); await page(`document.querySelector('.channels a.channel').focus()`);
    const times: number[] = []; for (let i = 0; i < 40; i++) times.push(key(20));
    say('40 presses, slowest', Math.max(...times), 'ms, focus on', await page(`document.activeElement.innerText.slice(0, 40).replace(/\\n/g, ' ')`));
    await look('after scrolling');
    say('play page', await page(`new Promise(async (d) => { const t = performance.now(); const v = await fetch([...document.querySelectorAll('script[src]')][0].src); await v.text(); d(Math.round(performance.now() - t)); })`));
  } catch (e) { console.log('CMP', name, 'ERROR', String(e).slice(0, 300)); }
}
process.exit(0);
