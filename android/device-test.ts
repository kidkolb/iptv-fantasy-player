// Installs the app on a connected device or emulator and uses it with remote keys against the mock
// provider. Needs a build with -PwebDebug. Run from the project folder: node android/device-test.ts <apk>
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const APP = 'io.github.kidkolb.iptvplayer';
const apk = process.argv[2]!;
const adb = (...args: string[]) => execFileSync('adb', args, { maxBuffer: 64 << 20 });
const shell = (cmd: string) => adb('shell', cmd).toString().trim();
const KEYS = { up: 19, down: 20, left: 21, right: 22, ok: 23, back: 4 };
const press = async (...keys: (keyof typeof KEYS)[]) => { for (const k of keys) { shell(`input keyevent ${KEYS[k]}`); await sleep(250); } };
mkdirSync('android/build/shots', { recursive: true });
const shot = (name: string) => { const png = adb('exec-out', 'screencap', '-p'); writeFileSync(`android/build/shots/${name}.png`, png); return png; };

let failed = false;
const check = (name: string, good: boolean, detail: unknown = '') => {
  console.log(good ? 'ok:  ' : 'FAIL:', name, good ? '' : detail);
  failed ||= !good;
};

/** Runs code in the app's page, as the browser's developer tools would. */
async function connect() {
  for (let i = 0; i < 60; i++) {
    const socket = /@(webview_devtools_remote_\d+)/.exec(shell('cat /proc/net/unix'))?.[1];
    if (socket) {
      adb('forward', 'tcp:9333', `localabstract:${socket}`);
      const pages = await fetch('http://127.0.0.1:9333/json').then((r) => r.json(), () => []) as { url: string; webSocketDebuggerUrl: string }[];
      const page = pages.find((p) => p.url.includes('appassets'));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((done, bad) => { ws.onopen = done; ws.onerror = bad; });
        let id = 0;
        const waiting = new Map<number, (r: any) => void>();
        ws.onmessage = (m) => { const r = JSON.parse(String(m.data)); waiting.get(r.id)?.(r); };
        return async (expression: string): Promise<any> => {
          const n = ++id;
          const r = await new Promise<any>((done) => { waiting.set(n, done); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } })); });
          if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
          return r.result?.result?.value;
        };
      }
    }
    await sleep(1000);
  }
  throw new Error('the page never opened');
}

const mock = spawn('node', ['dev/mock-provider.ts'], { stdio: 'ignore' });
try {
  try { adb('uninstall', APP); } catch { /* Not installed. */ }
  adb('install', '-r', apk);
  shell(`monkey -p ${APP} -c android.intent.category.LEANBACK_LAUNCHER 1`);
  let page = await connect();
  const until = async (name: string, test: string, seconds = 30) => {
    for (let i = 0; i < seconds * 2; i++) { if (await page(test).catch(() => false)) { check(name, true); return true; } await sleep(500); }
    check(name, false, await page('document.body.innerText.slice(0, 400)'));
    shot(`failed-${name.replace(/\W+/g, '-')}`);
    return false;
  };
  const events = `window.seen ??= []; { const old = window.tvEvent; if (!window.hooked) { window.hooked = true; window.tvEvent = (e) => { if (e.type === 'player') window.seen.push(e); old(e); }; } } true`;

  console.log('browser engine:', await page('navigator.userAgent'));
  await until('first screen', `document.body.innerText.includes('Add your IPTV account')`);
  await sleep(1500);
  shot('1-start');
  check('page is 1280 wide', await page('innerWidth') === 1280, await page('innerWidth'));
  await press('down');
  check('remote moves', await page('document.activeElement.name') === 'serverUrl', await page('document.activeElement.outerHTML'));
  await press('ok');
  await sleep(1500);
  check('keyboard opens', /mInputShown=true/.test(shell('dumpsys input_method')));
  shell('input text 10.0.2.2:8090');
  await sleep(500);
  check('typing reaches the box', await page('document.activeElement.value') === '10.0.2.2:8090', await page('document.activeElement.value'));
  if (/mInputShown=true/.test(shell('dumpsys input_method'))) await press('back');
  await page(`{ const set = (n, v) => { const e = document.querySelector('[name=' + n + ']'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); };
    set('name', 'Test'); set('username', 'demo'); set('password', 'demo-pass'); document.querySelector('[name=authorised]').click(); document.querySelector('form .primary').focus(); }`);
  await press('ok');
  await until('account added', `!!document.querySelector('.account a')`);
  await page(events);
  await page(`document.querySelector('.account a').focus()`);
  await press('ok');
  await until('channels listed', `document.querySelectorAll('.channels a.channel').length > 20`);
  await sleep(1500);
  shot('2-channels');

  await press('ok');
  await until('live channel plays', `window.seen.some((e) => e.state === 'ready' && e.position > 1500)`);
  await sleep(5500);
  const live = shot('3-live');
  // The test channel is bright colour bars. A black screen compresses to almost nothing.
  check('picture is visible', live.length > 25_000, live.length);
  await press('ok');
  await sleep(600);
  shot('4-controls');
  await press('back', 'up');
  await until('next channel', `document.querySelector('.tv-title h2')?.textContent.startsWith('HLS down')`);
  await page('window.seen.length = 0');
  await until('falls back to TS', `window.seen.some((e) => e.state === 'ready' && e.position > 500)`, 40);

  await press('back', 'back');
  await until('back to the list', `!document.querySelector('.tv-player')`);
  await page(`{ [...document.querySelectorAll('.top a')].find((a) => a.textContent === 'Movies').focus(); window.seen.length = 0; }`);
  await press('ok');
  await until('movies listed', `document.querySelectorAll('.posters a').length > 5`);
  await sleep(1500);
  shot('5-movies');
  await press('down', 'ok');
  await until('details', `!!document.querySelector('main .actions .primary')`);
  await sleep(500);
  await press('ok');
  await until('movie plays', `window.seen.some((e) => e.state === 'ready' && e.position > 1000 && e.duration > 5000)`);
  await press('right');
  await until('skips ahead', `window.seen.some((e) => e.position > 9000)`, 10);
  await press('back', 'back');

  shell('input keyevent 3');
  await sleep(1500);
  shell(`am force-stop ${APP}`);
  shell(`monkey -p ${APP} -c android.intent.category.LEANBACK_LAUNCHER 1`);
  page = await connect();
  await until('account is still there after a restart', `document.querySelectorAll('.channels a.channel').length > 20`);
  check('no login readable on disk', !/demo-pass/.test(shell(`run-as ${APP} cat files/vault 2>/dev/null || true`)));
  await page(`{ [...document.querySelectorAll('.top a')].find((a) => a.textContent === 'Fantasy').click(); }`);
  await until('fantasy page', `document.body.innerText.includes('Show a touchdown')`);
  await page(`[...document.querySelectorAll('button')].find((b) => b.textContent === 'Show a touchdown').click()`);
  await sleep(2200);
  shot('6-touchdown');
  const crash = shell(`logcat -d -b crash | grep ${APP} | head -5 || true`);
  check('no crashes', crash === '', crash);
} catch (err) {
  check('test ran to the end', false, err);
  shot('failed');
} finally {
  mock.kill();
}
process.exit(failed ? 1 : 0);
