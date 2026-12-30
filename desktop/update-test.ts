// Presses Update in the installed app, for smoke-test.ps1. Needs the app open with --remote-debugging-port=9333.
import { setTimeout as sleep } from 'node:timers/promises';

const pages = await (await fetch('http://127.0.0.1:9333/json')).json() as { type: string; webSocketDebuggerUrl: string }[];
const ws = new WebSocket(pages.find((p) => p.type === 'page')!.webSocketDebuggerUrl);
await new Promise((done) => { ws.onopen = done; });
let id = 0;
const run = (expression: string) => new Promise<any>((done) => {
  const n = ++id;
  ws.addEventListener('message', (m) => { const r = JSON.parse(String(m.data)); if (r.id === n) done(r.result?.result?.value); });
  ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
});
// Something to lose, so the update can be seen to keep it.
const added = await run(`fetch('/api/accounts/demo', { method: 'POST', headers: { 'x-requested-with': 'iptv-player' } }).then((r) => r.ok)`);
if (!added) throw new Error('The demo account was not added.');
let text = '';
for (let i = 0; i < 60; i++) {
  text = await run(`document.querySelector('.top .update')?.textContent ?? ''`);
  if (text === 'Update to 99.0.0') break;
  await sleep(500);
}
if (text !== 'Update to 99.0.0') throw new Error(`No update offered: "${text}", ${await run(`fetch('/api/update').then(async (r) => r.status + ' ' + await r.text())`)}`);
console.log('ok: update offered');
await run(`document.querySelector('.top .update').click()`);
ws.close();
process.exit(0);
