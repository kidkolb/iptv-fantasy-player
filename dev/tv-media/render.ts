// Makes the clips and pictures in web/src/tv/media, and the battle that computers show (web/src/sky/battle). A TV cannot draw the 3D scenes as they happen, so they are
// filmed here once and played back there. Only needed after a change to web/src/films or web/src/sky.
// Needs ffmpeg with libvpx-vp9 and libwebp, and Playwright with Chromium, which are not among the project's packages.
//   node dev/tv-media/render.ts [part of parts] [only names containing this]
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build, preview } from 'vite';

// Clips go here, the intruder and pictures of the sky to web/src/sky/still.
const OUT = resolve('web/src/tv/media');
const [part, parts] = (process.argv[2] ?? '1/1').split('/').map(Number) as [number, number];
const only = process.argv[3] ?? '';
const { chromium } = createRequire(import.meta.url)('playwright');

const root = resolve('dev/tv-media'), outDir = mkdtempSync(join(tmpdir(), 'studio-'));
await build({ configFile: false, root, logLevel: 'error', build: { outDir, rolldownOptions: { input: join(root, 'page.html') }, chunkSizeWarningLimit: 5_000 } });
const server = await preview({ configFile: false, root, logLevel: 'error', build: { outDir }, preview: { port: 4400 + part, host: '127.0.0.1' } });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e: Error) => { console.error(e); process.exitCode = 1; });
// The scenes refuse to run without a graphics card. Here there is time.
await page.addInitScript(`{
  const get = HTMLCanvasElement.prototype.getContext, ask = WebGL2RenderingContext.prototype.getParameter;
  HTMLCanvasElement.prototype.getContext = function (kind, o) { return get.call(this, kind, o && { ...o, failIfMajorPerformanceCaveat: false, preserveDrawingBuffer: true }); };
  WebGL2RenderingContext.prototype.getParameter = function (x) { return x === 37446 ? 'studio' : ask.call(this, x); };
}`);
await page.goto(`http://127.0.0.1:${4400 + part}/page.html`);
await page.waitForFunction('window.studio');

/** Runs ffmpeg on pictures that come one after another. */
const home = (file: string) => file === 'intruder.webm' ? resolve('web/src/sky') : file.endsWith('.webp') ? resolve('web/src/sky/still') : file.startsWith('large-') ? resolve('web/src/sky/battle') : OUT;
function encoder(file: string, args: string[], rate = 30) {
  const f = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(rate), '-c:v', 'png', '-i', '-', ...args, join(home(file), file.replace('large-', ''))], { stdio: ['pipe', 'inherit', 'inherit'] });
  const over = once(f, 'close');
  return { async add(png: string) { if (!f.stdin.write(Buffer.from(png, 'base64'))) await once(f.stdin, 'drain'); }, async end() { f.stdin.end(); const [code] = await over; if (code) throw new Error(`ffmpeg failed on ${file}`); } };
}

const { films, clips, stills } = await page.evaluate('({ films: studio.films, clips: studio.clips, stills: studio.stills })') as { films: object; clips: { name: string; frames: number; rate: number }[]; stills: string[] };
if (part === 1) {
  writeFileSync(join(OUT, 'films.json'), JSON.stringify(films));
  for (const name of stills.filter((s) => s.includes(only))) {
    const e = encoder(`${name}.webp`, ['-c:v', 'libwebp', '-quality', name === 'back' ? '82' : '80', '-frames:v', '1']);
    await e.add(await page.evaluate(`studio.still('${name}')`));
    await e.end();
    console.log(name);
  }
}
for (const [i, c] of clips.entries()) {
  if (i % parts !== part - 1 || !c.name.includes(only)) continue;
  await page.evaluate(`studio.start('${c.name}')`);
  // With an alpha channel, even where nothing shows through: browsers then decode it themselves, and the
  // TV's only video decoder stays with the channel being watched.
  const large = c.name.startsWith('large-'), battle = c.name.includes('battle');
  // The battle has nothing to see through, yet keeps yuva420p on a TV: such a video is decoded in software. A plain one goes to
  // the TV's video chip, where it stayed blank behind the page and is in the way of the channels.
  const e = encoder(`${c.name}.webm`, ['-c:v', 'libvpx-vp9', '-pix_fmt', large ? 'yuv420p' : 'yuva420p', ...(c.name === 'bigfoot' ? ['-vf', 'crop=760:600:520:120'] : []), '-crf', large ? '36' : battle ? '42' : /-(gold|red)$/.test(c.name) ? '55' : '46', '-b:v', '0', '-deadline', 'good', '-cpu-used', battle ? '4' : '2', '-row-mt', '1', '-threads', '2', '-tile-columns', '2', '-auto-alt-ref', '0', '-g', '600'], c.rate);
  for (let f = 0; f < c.frames; f += 10) for (const png of await page.evaluate(`studio.frames(${f}, ${Math.min(10, c.frames - f)})`) as string[]) await e.add(png);
  await e.end();
  const notes = await page.evaluate('studio.done()');
  if (notes) writeFileSync(join(OUT, `${c.name}.json`), JSON.stringify(notes));
  console.log(c.name, `${c.frames} frames`);
}
await browser.close();
await server.close();
