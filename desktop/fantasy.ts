import { BrowserWindow, session, type Rectangle } from 'electron';
import { FANTASY_URL } from '../shared/links.ts';

// ESPN's own site in a small window that floats above the player, full screen included. The visitor
// signs in with ESPN directly: this app does not read the page, and its cookies are kept in a
// separate store from the player's.

const DESIGN_WIDTH = 1000; // The site is laid out for a desktop page; scale it to fit the window.
const HOSTS = /(^|\.)(espn\.com|go\.com|espncdn\.com|disney\.com)$/;

let fantasy: BrowserWindow | null = null;
let bounds: Rectangle | null = null;

const allowed = (url: string) => {
  const u = URL.parse(url);
  return !!u && u.protocol === 'https:' && HOSTS.test(u.hostname);
};

export function openFantasy(parent: BrowserWindow) {
  if (fantasy) return fantasy.focus();

  const p = parent.getBounds();
  const width = 520;
  const window = new BrowserWindow({
    parent, // Owned windows stay above their parent.
    title: 'ESPN Fantasy',
    ...(bounds ?? { width, height: 640, x: p.x + p.width - width - 24, y: p.y + 96 }),
    minWidth: 320, minHeight: 240,
    webPreferences: {
      session: session.fromPartition('persist:espn'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, spellcheck: false,
      autoplayPolicy: 'document-user-activation-required', // No surprise sound over the game.
    },
  });
  fantasy = window;
  const contents = window.webContents;
  contents.session.setSpellCheckerEnabled(false);
  contents.session.setPermissionRequestHandler((_wc, _permission, allow) => allow(false));

  const fit = () => contents.setZoomFactor(Math.min(1, Math.max(0.4, window.getContentBounds().width / DESIGN_WIDTH)));
  window.on('resize', fit);
  contents.on('dom-ready', fit);

  // Stay on ESPN and its sign-in pages; anything else, such as an advert, goes nowhere.
  contents.on('will-navigate', (event) => { if (!allowed(event.url)) event.preventDefault(); });
  contents.setWindowOpenHandler(({ url }) => {
    if (allowed(url)) void contents.loadURL(url).catch(() => {});
    return { action: 'deny' };
  });
  contents.on('did-fail-load', (_e, code, _text, _url, isMainFrame) => {
    const ABORTED = -3; // A newer navigation took over.
    if (!isMainFrame || code === ABORTED) return;
    const page = '<body style="font:28px system-ui;padding:2em;background:#0f1d22;color:#e9f0ee"><h1 style="font-size:1.3em">ESPN could not be reached</h1><p>Check your internet connection, then close this window and open it again.</p>';
    void contents.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(page)}`);
  });

  window.on('close', () => { bounds = window.getBounds(); });
  window.once('closed', () => { fantasy = null; });
  void window.loadURL(FANTASY_URL).catch(() => {}); // Reported by did-fail-load.
}
