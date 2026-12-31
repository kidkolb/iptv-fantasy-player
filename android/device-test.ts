// Installs the app on a connected device or emulator and uses it with remote keys against the mock
// provider. Needs a build with -PwebDebug, and a second one with -PtestVersion=99.0.0 to update to.
// Run from the project folder: node android/device-test.ts <apk> <newer apk>
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

/** How many channels the mock provider is sending right now. */
const streams = async () => Number(await (await fetch('http://127.0.0.1:8090/open')).text());

/** Runs code in the app's page, as the browser's developer tools would. */
async function connect(which: (url: string) => boolean = (url) => url.includes('appassets')) {
  for (let i = 0; i < 60; i++) {
    const socket = /@(webview_devtools_remote_\d+)/.exec(shell('cat /proc/net/unix'))?.[1];
    if (socket) {
      adb('forward', 'tcp:9333', `localabstract:${socket}`);
      const pages = await fetch('http://127.0.0.1:9333/json').then((r) => r.json(), () => []) as { type: string; url: string; webSocketDebuggerUrl: string }[];
      const page = pages.find((p) => p.type === 'page' && which(p.url));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((done, bad) => { ws.onopen = done; ws.onerror = bad; });
        let id = 0;
        const waiting = new Map<number, (r: any) => void>();
        ws.onmessage = (m) => { const r = JSON.parse(String(m.data)); waiting.get(r.id)?.(r); };
        return async (expression: string): Promise<any> => {
          const n = ++id;
          const r = await new Promise<any>((done, bad) => { setTimeout(() => bad(new Error('the page does not answer: ' + expression.slice(0, 120))), 20_000).unref(); waiting.set(n, done); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } })); });
          if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
          return r.result?.result?.value;
        };
      }
    }
    await sleep(1000);
  }
  throw new Error('the page never opened');
}

const updates = mkdtempSync(join(tmpdir(), 'updates-'));
copyFileSync(process.argv[3]!, join(updates, '99.0.0.apk'));
const release = (version: string) => writeFileSync(join(updates, 'latest.json'), JSON.stringify({ tag_name: `v${version}`, assets: [{ name: 'IPTV-Player-FireTV.apk' }] }));
release('98.0.0');
const releases = spawn('python3', ['-m', 'http.server', '8091', '--bind', '127.0.0.1', '--directory', updates], { stdio: 'ignore' });
const mock = spawn('node', ['dev/mock-provider.ts'], { stdio: 'ignore', env: { ...process.env, MOCK_HOLD: '1', MOCK_CONNECTIONS: '6' } });
try {
  try { adb('uninstall', APP); } catch { /* Not installed. */ }
  adb('install', '-r', apk);
  shell(`monkey -p ${APP} -c android.intent.category.LEANBACK_LAUNCHER 1`);
  let page = await connect();
  const until = async (name: string, test: string, seconds = 30) => {
    for (let i = 0; i < seconds * 2; i++) { if (await page(test).catch(() => false)) { check(name, true); return true; } await sleep(500); }
    check(name, false, await page('document.body.innerText.slice(0, 1500)'));
    console.log('focus:', await page(`document.activeElement.outerHTML.slice(0, 200) + ' hidden=' + document.hidden + ' keys=' + JSON.stringify(window.keysSeen)`));
    console.log(shell('dumpsys window | grep -E "mCurrentFocus|mFocusedApp" || true'));
    shot(`failed-${name.replace(/\W+/g, '-')}`);
    return false;
  };
  // The first Back may only hide the controls, and one too many leaves the app.
  const leave = async () => { for (let i = 0; i < 3 && await page(`!!document.querySelector('.tv-player')`); i++) { await press('back'); await sleep(700); } };
  const events = `window.seen ??= []; { const old = window.tvEvent; if (!window.hooked) { window.hooked = true; window.tvEvent = (e) => { if (e.type === 'player') window.seen.push(e); if (e.type === 'tracks') window.tracks = e; old(e); }; } } true`;

  await page(`{ window.keysSeen = []; const old = window.tvEvent; window.tvEvent = (e) => { if (e.type === 'key') window.keysSeen.push(e.key); old(e); }; } true`);
  console.log('browser engine:', await page('navigator.userAgent'));
  await until('first screen', `document.body.innerText.includes('Add your IPTV account')`);
  await until('first box has focus', `document.activeElement.name === 'name'`);
  shot('1-start');
  check('page is 1280 wide', await page('innerWidth') === 1280, await page('innerWidth'));
  await press('down');
  await until('remote moves', `document.activeElement.name === 'serverUrl'`);
  await press('ok');
  const keyboard = () => /mInputShown=true/.test(shell('dumpsys input_method'));
  for (let i = 0; i < 20 && !keyboard(); i++) await sleep(500);
  check('keyboard opens', keyboard());
  await sleep(4000);
  check('keyboard stays open', keyboard());
  shot('1-keyboard');
  const typed = async (text: string) => { for (const c of text) shell(`input text ${c}`); await sleep(1000); }; // One at a time, as with a remote.
  await typed('10.0.2.2:');
  check('keyboard stays open while typing', keyboard());
  await press('back'); // Closes the keyboard; the box stays, and OK opens it again.
  for (let i = 0; i < 20 && keyboard(); i++) await sleep(500);
  await press('ok');
  for (let i = 0; i < 20 && !keyboard(); i++) await sleep(500);
  check('keyboard opens again', keyboard());
  await typed('8090');
  shot('1-typed');
  shell('input keyevent 66');
  await until('typing reaches the box', `document.activeElement.name === 'serverUrl' && document.activeElement.value === '10.0.2.2:8090'`);
  for (let i = 0; i < 20 && keyboard(); i++) await sleep(500);
  check('keyboard closes when done', !keyboard());
  await press('down');
  await until('next box', `document.activeElement.name === 'username'`);
  await sleep(1500);
  check('moving on does not open the keyboard', !keyboard());
  await page(`{ const set = (n, v) => { const e = document.querySelector('[name=' + n + ']'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); };
    set('name', 'Test'); set('username', 'demo'); set('password', 'demo-pass'); document.querySelector('[name=authorised]').click(); document.querySelector('form .primary').focus(); }`);
  await press('ok');
  await sleep(300);
  check('focus stays on the button', await page(`document.activeElement.name !== 'name'`));
  await until('account added', `!!document.querySelector('.account a')`);
  await page(events);
  await page(`document.querySelector('.account a').focus()`);
  await press('ok');
  await until('channels listed', `document.querySelectorAll('.channels a.channel').length > 20`);
  await sleep(1500);
  check('only the start of the list is loaded', await page(`document.querySelectorAll('.channels li').length`) <= 60);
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

  check('one stream is open', await streams() === 1, await streams());
  shell('input keyevent 3'); // Home: the stream has to be let go, then come back.
  // Android tells an app that it left the screen once the next one has settled, up to 10 s later.
  let took = 0;
  while (took < 12 && await streams() > 0) { await sleep(500); took += 0.5; }
  check('stream is let go in the background', took < 12, `after ${took} s`);
  await sleep(6000);
  check('stream stays let go', await streams() === 0, await streams());
  await page('window.seen.length = 0');
  shell(`am start -n ${APP}/.MainActivity`);
  await until('stream returns', `window.seen.some((e) => e.state === 'ready' && e.position > 500)`, 40);
  check('still only one stream', await streams() === 1, await streams());
  await leave();
  await until('back to the list', `!document.querySelector('.tv-player')`);
  await sleep(1000);
  check('stream is let go on the list', await streams() === 0, await streams());
  check('focus returns to the channel', await page(`document.activeElement.matches('a.channel')`), await page('document.activeElement.outerHTML.slice(0, 200)'));
  shell('input keyevent --longpress 23');
  await until('holding OK opens the menu', `/Hide this channel/.test(document.querySelector('.context-menu')?.textContent)`, 10);
  shot('4-hold');
  check('holding OK does not start the channel', await page(`!document.querySelector('.tv-player')`));
  await press('back');
  await until('back closes the menu', `!document.querySelector('.context-menu')`, 5);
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
  // The buttons show for a few seconds after a press, so what is wanted is focused directly.
  const action = (label: string) => `[...document.querySelectorAll('.tv-controls button, .tv-menu button')].find((b) => b.textContent.startsWith('${label}'))`;
  // A busy TV takes a moment to show its menu.
  const reach = async (label: string) => { for (let i = 0; i < 20 && !await page(`!!${action(label)}`); i++) await sleep(500); await page(`${action(label)}.focus()`); };
  await until('languages found', `window.tracks?.audio.length === 2 && window.tracks.text.length === 1`, 10);
  await press('ok');
  await reach('Subtitles');
  await press('ok', 'down', 'ok');
  await until('subtitles chosen', `window.tracks.text[0].on`, 10);
  await sleep(1500);
  shot('5-subtitles');
  await reach('Language');
  await press('ok', 'down', 'ok');
  await until('language chosen', `window.tracks.audio[1].on && !window.tracks.audio[0].on`, 10);
  await page('window.seen.length = 0');
  await until('movie goes on', `window.seen.some((e) => e.state === 'ready' && e.position > 1000) || window.seen.some((e) => e.state === 'ended')`, 15);
  await page('document.activeElement.blur()');
  await sleep(6500);
  await page('window.seen.length = 0');
  await press('right');
  await until('skips ahead', `window.seen.some((e) => e.position > 9000)`, 10);
  await press('back', 'back');

  // Keeping a movie on the TV.
  await page(`[...document.querySelectorAll('.top a')].find((a) => a.textContent === 'Movies').click(); true`);
  await until('movies again', `document.querySelectorAll('.posters a').length > 5`);
  await page(`document.querySelectorAll('[aria-label="Movies"] > .posters a')[2].click()`);
  await until('download offered', `[...document.querySelectorAll('main button')].some((b) => b.textContent === 'Download')`);
  await page(`[...document.querySelectorAll('main button')].find((b) => b.textContent === 'Download').focus()`);
  await press('ok');
  await until('movie downloaded', `!!document.querySelector('.download-status.done')`, 30);
  shot('8-downloaded');
  await page(`window.seen.length = 0; document.querySelector('main .primary').focus()`);
  await press('ok');
  await until('download plays', `window.seen.some((e) => e.state === 'ready' && e.position > 1000 && e.duration > 5000)`);
  check('without the provider', await streams() === 0, await streams());
  await leave();
  await until('kept for Continue watching', `JSON.parse(localStorage.watching ?? '[]').length > 0`, 5);
  await page(`[...document.querySelectorAll('main button')].find((b) => b.textContent === 'Delete download').focus()`);
  await press('ok', 'ok');
  await until('download deleted', `[...document.querySelectorAll('main button')].some((b) => b.textContent === 'Download')`, 10);

  // Several channels at once.
  await page(`{ [...document.querySelectorAll('.top a')].find((a) => a.textContent === 'Live TV').click(); }`);
  await until('list again', `document.querySelectorAll('.channels a.channel').length > 20`);
  const channel = (n: number) => page(`document.querySelectorAll('.channels a.channel')[${n}].focus()`);
  await channel(0);
  await press('ok');
  await until('one channel', `!!document.querySelector('.tv-player')`);
  await sleep(1500);
  await press('ok');
  await reach('Multiview'); await page('window.seen.length = 0');
  await press('ok');
  for (const n of [2, 3, 4]) {
    await until(`asked for channel ${n}`, `!!document.querySelector('.tv-pick')`, 10);
    await channel(n + 5);
    await press('ok');
    await until(`${n} screens`, `document.querySelectorAll('.tv-tile').length === ${n}`, 10);
    await page('window.seen.length = 0');
    await until(`${n} channels play`, `new Set(window.seen.filter((e) => e.state === 'ready' && window.seen.some((o) => o.id === e.id && o.state === 'ready' && o.position > e.position + 800)).map((e) => e.id)).size === ${n}`, 60);
    shot(`9-multi-${n}`);
    if (n === 4) break;
    await press('ok');
    await reach('Add a screen');
    await press('ok');
  }
  await press('up', 'left');
  await sleep(1500);
  await page('window.seen.length = 0');
  await until('all play on after the sound moved', `new Set(window.seen.filter((e) => e.state === 'ready' && window.seen.some((o) => o.id === e.id && o.state === 'ready' && o.position > e.position + 800)).map((e) => e.id)).size === 4`, 40);
  await press('ok', 'ok');
  await sleep(2500);
  shot('9-multi-whole');
  await press('back');
  await sleep(700);
  await leave();
  await until('multiview closes', `!document.querySelector('.tv-player') && document.querySelectorAll('.channels a.channel').length > 20`, 10);
  await sleep(1500);
  check('all streams are let go', await streams() === 0, await streams());

  shell(`am force-stop ${APP}`);
  shell(`monkey -p ${APP} -c android.intent.category.LEANBACK_LAUNCHER 1`);
  page = await connect();
  await until('account is still there after a restart', `document.querySelectorAll('.channels a.channel').length > 20`);
  check('lists are kept on the TV', await page(`new Promise((done) => { const r = indexedDB.open('iptv-player', 1); r.onsuccess = () => { const n = r.result.transaction('lists').objectStore('lists').count(); n.onsuccess = () => { r.result.close(); done(n.result); }; }; r.onerror = () => done(0); })`) >= 2);
  check('no login readable on disk', !/demo-pass/.test(shell(`run-as ${APP} cat files/vault 2>/dev/null || true`)));
  await page(`{ [...document.querySelectorAll('.top a')].find((a) => a.textContent === 'Fantasy').click(); }`);
  await until('fantasy page', `document.body.innerText.includes('Touchdown pass')`);
  await sleep(5000);
  shot('6-fantasy');
  const picture = (url: string) => page(`new Promise((done) => { const i = new Image(); i.onload = () => done(i.naturalWidth); i.onerror = () => done(0); i.src = '/native/image?u=' + encodeURIComponent('${url}'); })`);
  const HELMET = 'https://g.espncdn.com/lm-static/logo-packs/ffl/CrazyHelmets-ToddDetwiler/Helmets_07.svg';
  check('an uploaded team picture is not shown without a sign-in', await picture('https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/14b70890-213c-11f1-925d-9707aef79b0b') === 0);
  check('team pictures', await picture(HELMET) > 0 && await picture(HELMET) > 0 && await picture('https://a.espncdn.com/combiner/i?img=/i/teamlogos/nfl/500/scoreboard/lv.png&w=96&h=96') === 96);

  await page(`{ const s = [...document.querySelectorAll('.top a')].find((a) => a.textContent === 'Settings'); s.click(); }`);
  await until('battle offered', `!!document.querySelector('.backdrops [value=battle], .backdrops input')`);
  await page(`{ const i = [...document.querySelectorAll('.backdrops input')].find((i) => /battle/i.test(i.value + i.closest('label').textContent)); i.click(); }`);
  await until('battle plays', `(() => { const v = document.querySelector('video.battlefield'); return !!v && v.classList.contains('shown') && v.currentTime > 1 && v.videoWidth > 0; })()`, 30);
  shot('6-battle');
  await page(`{ [...document.querySelectorAll('button')].find((b) => b.textContent === 'Summon the intruder').click(); }`);
  await until('the intruder points', `document.querySelector('.intruder video')?.currentTime > 6.5`, 40);
  shot('6-intruder');
  await until('the intruder is gone', `!document.querySelector('.intruder')`, 30);
  await page(`{ const i = [...document.querySelectorAll('.backdrops input')].find((i) => /galaxy/i.test(i.closest('label').textContent)); i.click(); }`); // The duel is part of the galaxy.
  await until('galaxy again', `!!document.querySelector('.sky .still') && [...document.querySelectorAll('button')].some((b) => b.textContent === 'Start a duel')`, 10);

  // The pointer over ESPN's site, on a page of our own in its place: the real one changes.
  await page('Tv.espn(); true');
  const site = await connect((url) => !url.includes('appassets'));
  const stand = `window.stop(); document.documentElement.innerHTML = '<head><meta name="viewport" content="width=device-width"></head><body style="margin:0;height:3000px;background:#fff"><button id="top" style="position:absolute;left:46%;top:0;width:8%;height:24px">Log in</button><input id="mail" style="position:absolute;left:30%;width:40%;top:110px;height:30px"></body>'; window.hit = 0; document.querySelector('#top').addEventListener('click', () => window.hit++); scrollTo(0, 0); true`;
  await sleep(6000);
  await site(stand);
  await sleep(1000);
  const lift = async (n: number) => { for (let i = 0; i < n; i++) shell('input keyevent 19'); await sleep(400); };
  const over = () => site(`document.querySelector('#top') ? window.hit : 'the page was replaced'`);
  await lift(45);
  await press('ok');
  await sleep(1000);
  shot('6-espn');
  check('pointer presses a button at the very top', await over() === 1, await over());
  for (let i = 0; i < 4; i++) shell('input keyevent 20'); // Now just below the button.
  await press('ok');
  await sleep(1000);
  check('a near miss counts', await over() === 2, await over());
  for (let i = 0; i < 12; i++) shell('input keyevent 20');
  await press('ok');
  await sleep(4000);
  check('typing on the site', await site(`document.activeElement.id`) === 'mail' && keyboard(), await site(`document.activeElement.outerHTML.slice(0, 100)`) + keyboard());
  await press('back');
  await sleep(700);
  shell('input keyevent --longpress 4');
  await sleep(1000);
  const open = async () => (await fetch('http://127.0.0.1:9333/json').then((r) => r.json()) as { type: string; url: string }[]).filter((p) => p.type === 'page' && !p.url.includes('appassets')).map((p) => p.url);
  check('holding Back closes the site', (await open()).length === 0, await open());
  const tap = (label: string) => page(`[...document.querySelectorAll('button')].find((b) => b.textContent === '${label}').click()`);
  // The clips fall back to a flat animation where they cannot play, so what is looked for is the clip itself.
  await tap('Touchdown pass');
  await until('touchdown film plays', `document.querySelector('.film.on video')?.currentTime > 2.5`);
  shot('7-touchdown');
  await until('touchdown film ends', `!document.querySelector('.fantasy-popups')`);
  await tap('Interception');
  await until('see-through film plays', `document.querySelector('.film.on video')?.currentTime > 2.5`);
  shot('7-interception');
  await until('see-through film ends', `!document.querySelector('.fantasy-popups')`);
  await page(`{ [...document.querySelectorAll('.top a')].find((a) => a.textContent === 'Settings').click(); }`);
  await until('settings page', `document.body.innerText.includes('Call Bigfoot') && /IPTV Player \\d+\\.\\d+\\.\\d+/.test(document.body.innerText)`);
  await tap('Call Bigfoot');
  await until('Bigfoot tears the page', `document.querySelector('.visitor video')?.currentTime > 5`);
  shot('7-bigfoot');
  await press('down');
  await until('a button sends him off', `!document.querySelector('.visitor')`, 5);
  await tap('Start a duel');
  await until('duel plays', `document.querySelector('.sky .duel')?.currentTime > 3`);
  shot('7-duel');
  check('lists are handled beside the page', await page(`performance.getEntriesByType('resource').every((r) => !/assets\\/local-/.test(r.name))`));

  await page(`{ [...document.querySelectorAll('.top a')].find((a) => a.textContent === 'Chess').click(); }`);
  await until('chess opens', `document.querySelectorAll('.board .piece').length === 32`);
  for (const key of ['down', 'up', 'ok', 'up', 'up', 'ok'] as const) { await press(key); await sleep(400); }
  await until('chess: the computer answers a move made with the remote', `!!document.querySelector('.moves li span:nth-child(2)')?.textContent`);
  shot('8-chess');

  // Updating, the way a viewer does it.
  const version = () => /versionName=(\S+)/.exec(shell(`dumpsys package ${APP}`))?.[1];
  const button = `document.querySelector('.top .update')`;
  await until('update offered', `${button}?.textContent === 'Update to 98.0.0'`);
  await page(`${button}.focus()`);
  shot('8-update');
  await press('ok');
  await until('permission explained', `!!document.querySelector('.tv-menu')`);
  await sleep(3000);
  shot('8-permission');
  shell(`appops set ${APP} REQUEST_INSTALL_PACKAGES allow`);
  shell(`am force-stop ${APP}`);
  shell(`am start -n ${APP}/.MainActivity`);
  page = await connect();
  await until('update offered again', `!!${button}`);
  release('99.0.0'); // Out while the app is open. There is no file for 98, so only the newest can be installed.
  await page(`${button}.focus()`);
  await press('ok');
  // The question comes from Android, so it is answered through its own screen.
  let asked = '';
  for (let i = 0; i < 30 && !/text="(Update|Install)"/i.test(asked); i++) { await sleep(1000); asked = shell('uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; cat /sdcard/ui.xml || true'); }
  shot('8-asked');
  const at = /text="(?:Update|Install)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/i.exec(asked);
  check('Android asks to update', !!at, asked.slice(0, 600));
  if (at) shell(`input tap ${(Number(at[1]) + Number(at[3])) / 2} ${(Number(at[2]) + Number(at[4])) / 2}`);
  for (let i = 0; i < 40 && version() !== '99.0.0'; i++) await sleep(1000);
  check('newer version installed', version() === '99.0.0', version());
  await sleep(2000);
  shell(`am start -n ${APP}/.MainActivity`);
  page = await connect();
  await until('account is still there after the update', `document.querySelectorAll('.channels a.channel').length > 20 || !!document.querySelector('.tv-player')`);
  check('no update offered when up to date', await page(`!${button}`));

  const crash = shell(`logcat -d -b crash | grep ${APP} | head -5 || true`);
  check('no crashes', crash === '', crash);
} catch (err) {
  check('test ran to the end', false, err);
  shot('failed');
} finally {
  mock.kill();
  releases.kill();
}
process.exit(failed ? 1 : 0);
