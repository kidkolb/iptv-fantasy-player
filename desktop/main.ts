// Windows desktop shell. It runs the same server and web app as the hosted version, on loopback.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { app, BrowserWindow, dialog, Menu, nativeTheme, net, safeStorage, session, shell, utilityProcess } from 'electron';
import { NOTICES_URL } from '../shared/edition.ts';
import { DONATE_URL, FANTASY_URL } from '../shared/links.ts';
import { findLeague, openFantasy, readLeague, readPicture } from './fantasy.ts';
import type { ServerReady, ServerStart, ShellReply, ShellRequest } from './server.ts';
import { Updater } from './update.ts';

app.setName('IPTV Player');
const userData = join(app.getPath('appData'), 'IPTV Player'); // The uninstaller removes this same folder.
app.setPath('userData', userData);

/** The key for saved logins, itself encrypted for the current Windows user (DPAPI). */
async function loadSecret(): Promise<string> {
  const file = join(userData, 'secret.bin');
  const save = async (secret: string) => {
    // Write then rename, so a crash cannot leave a half-written key.
    writeFileSync(`${file}.new`, await safeStorage.encryptStringAsync(secret), { mode: 0o600 });
    renameSync(`${file}.new`, file);
    return secret;
  };
  if (existsSync(file)) {
    try {
      const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(readFileSync(file));
      return shouldReEncrypt ? await save(result) : result;
    } catch (err) {
      if (quitting) throw err; // Closed while starting, which says nothing about the key.
      // The profile was moved or reset. Saved logins cannot be recovered; the app asks for them again.
      renameSync(file, `${file}.unreadable`);
    }
  }
  mkdirSync(userData, { recursive: true });
  return save(randomBytes(48).toString('base64'));
}

/** Runs a downloaded installer without questions. It waits for this app to close and opens the new one. */
function install(file: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const setup = spawn(file, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore' });
    setup.once('error', reject);
    setup.once('spawn', () => {
      setup.unref();
      resolve();
      setTimeout(() => app.quit(), 700); // Long enough for the page to say what is happening.
    });
  });
}

/** A separate process, so parsing a very large catalogue never freezes the window. */
async function startServer(): Promise<ServerReady> {
  const secret = await loadSecret();
  const videoDir = join(app.getPath('videos'), 'IPTV Player'); // Kept when the app is removed: these are the viewer's files.
  const updater = new Updater({
    version: app.getVersion(),
    folder: join(app.getPath('temp'), 'iptv-player-update'),
    fetch: (url) => net.fetch(url, { credentials: 'omit', headers: { 'user-agent': 'iptv-player' } }),
    install,
    testUrl: process.env.IPTV_PLAYER_TEST_UPDATE,
  });
  const answer = async (r: ShellRequest) => {
    switch (r.ask) {
      case 'league': return readLeague(r.path, r.players);
      case 'picture': return readPicture(r.url);
      case 'found': return findLeague();
      case 'update': return updater.status(r.now);
      case 'show': return r.file.startsWith(videoDir + sep) && shell.showItemInFolder(r.file);
      case 'startUpdate': return updater.start();
    }
  };
  return new Promise((resolve, reject) => {
    const child = utilityProcess.fork(join(__dirname, 'server.cjs'), [], { serviceName: 'IPTV Player server', stdio: 'inherit' });
    child.once('message', (ready: ServerReady) => {
      resolve(ready);
      child.on('message', async (request: ShellRequest) => {
        const result = await answer(request).catch(() => null);
        child.postMessage({ id: request.id, result } satisfies ShellReply);
      });
    });
    child.once('exit', () => {
      reject(new Error('The local server stopped.'));
      if (!quitting) fatal();
    });
    // Sent as a message because arguments and environment variables are visible to other programs.
    const start: ServerStart = {
      secret,
      dataDir: join(userData, 'data'),
      webDir: join(app.getAppPath(), 'dist'),
      demoDir: join(app.getAppPath(), 'dev', 'fixtures'),
      cacheDir: join(userData, 'Code Cache', 'server'),
      allowPrivateHosts: process.env.ALLOW_PRIVATE_HOSTS === 'true',
      videoDir,
      nflUrl: app.isPackaged ? undefined : process.env.NFL_URL,
    };
    child.postMessage(start);
  });
}

let quitting = false;
function fatal() {
  quitting = true;
  dialog.showErrorBox('IPTV Player has to close', 'Its background service stopped. Open the app again. If this keeps happening, restart your PC.');
  app.exit(1);
}

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1360, height: 860, minWidth: 380, minHeight: 520,
    // Matches the page, so the window can appear at once without a flash.
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0f1d22' : '#f1f4f3',
    webPreferences: {
      contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false,
      spellcheck: false, autoplayPolicy: 'no-user-gesture-required',
      enableBlinkFeatures: 'AudioVideoTracks', // To choose the language of a movie.
    },
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url === FANTASY_URL) openFantasy(window);
    if (url === DONATE_URL) void shell.openExternal(DONATE_URL);
    if (url === NOTICES_URL) void shell.openPath(join(dirname(process.execPath), 'LICENSES.chromium.html'));
    return { action: 'deny' };
  });
  // Closing waits for an answer from the page, which never comes while the page is starting to load.
  // The page has nothing to ask, so do not wait.
  window.on('close', () => window.destroy());
  window.once('closed', () => app.quit());
  return window;
}

async function main() {
  await app.whenReady();
  Menu.setApplicationMenu(null);
  // Electron starts downloading a spelling dictionary from Google before spell checking can be turned off.
  // This address is shared by every session, so it also covers the ESPN window; nothing answers there.
  session.defaultSession.setSpellCheckerDictionaryDownloadURL('http://127.0.0.1:9/');
  session.defaultSession.setSpellCheckerLanguages([]);
  session.defaultSession.setSpellCheckerEnabled(false);
  session.defaultSession.setPermissionRequestHandler((_wc, permission, allow) => allow(permission === 'fullscreen'));

  const window = createWindow();
  app.on('second-instance', () => {
    if (window.isMinimized()) window.restore();
    window.focus();
  });

  const { port, cookie } = await startServer();
  const origin = `http://127.0.0.1:${port}`;
  window.webContents.on('will-navigate', (event) => {
    if (new URL(event.url).origin !== origin) event.preventDefault();
  });
  // Other programs can reach the port but do not have this session, so the server refuses them.
  await session.defaultSession.cookies.set({ url: origin, name: cookie.name, value: cookie.value, httpOnly: true, sameSite: 'strict' });
  if (!window.isDestroyed()) await window.loadURL(origin);
}

app.on('before-quit', () => { quitting = true; });
if (app.requestSingleInstanceLock()) main().catch(() => { if (!quitting) fatal(); });
else app.quit();
