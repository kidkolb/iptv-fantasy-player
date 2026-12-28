// Windows desktop shell. It runs the same server and web app as the hosted version, on loopback.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { app, BrowserWindow, dialog, Menu, nativeTheme, safeStorage, session, shell, utilityProcess } from 'electron';
import { APP_NAME, NOTICES_URL, STORE } from '../shared/edition.ts';
import { FANTASY_URL } from '../shared/links.ts';
import { findLeague, openFantasy, readLeague } from './fantasy.ts';
import type { ServerReady, ServerStart, ShellReply, ShellRequest } from './server.ts';

app.setName(APP_NAME);
// The uninstaller removes this same folder. The Store edition has its own, which Windows removes.
const userData = join(app.getPath('appData'), STORE ? 'IPTV Player Store Edition' : 'IPTV Player');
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
    } catch {
      // The profile was moved or reset. Saved logins cannot be recovered; the app asks for them again.
      renameSync(file, `${file}.unreadable`);
    }
  }
  mkdirSync(userData, { recursive: true });
  return save(randomBytes(48).toString('base64'));
}

/** A separate process, so parsing a very large catalogue never freezes the window. */
async function startServer(): Promise<ServerReady> {
  const secret = await loadSecret();
  return new Promise((resolve, reject) => {
    const child = utilityProcess.fork(join(__dirname, 'server.cjs'), [], { serviceName: 'IPTV Player server', stdio: 'inherit' });
    child.once('message', (ready: ServerReady) => {
      resolve(ready);
      child.on('message', async (request: ShellRequest) => {
        const result = process.env.STORE_EDITION === '1' ? null
          : await (request.ask === 'league' ? readLeague(request.path) : findLeague()).catch(() => null);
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
      nflUrl: app.isPackaged ? undefined : process.env.NFL_URL,
    };
    child.postMessage(start);
  });
}

let quitting = false;
function fatal() {
  quitting = true;
  dialog.showErrorBox(`${APP_NAME} has to close`, 'Its background service stopped. Open the app again. If this keeps happening, restart your PC.');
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
    },
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    // Written out, so the bundler can see it and drop the ESPN code from the Store edition.
    if (process.env.STORE_EDITION !== '1' && url === FANTASY_URL) openFantasy(window);
    if (url === NOTICES_URL) void shell.openPath(join(dirname(process.execPath), 'LICENSES.chromium.html'));
    return { action: 'deny' };
  });
  window.once('closed', () => app.quit());
  return window;
}

async function main() {
  await app.whenReady();
  Menu.setApplicationMenu(null);
  // Without a language there is no dictionary, which would otherwise be downloaded from Google.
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
