import { app, BrowserWindow, session, type Rectangle } from 'electron';
import { LEAGUE_PATH, LEAGUES, playerFilter, UPLOADED } from '../server/league.ts';
import { FANTASY_URL } from '../shared/links.ts';

// ESPN's own site in a small window that floats above the player, full screen included. The visitor
// signs in with ESPN directly, so this app never handles the password. Its cookies are kept in a
// separate store from the player's. If they link their league, this file asks ESPN for that league's
// scores with the same sign-in; the cookies themselves are never copied, logged or sent elsewhere.

const DESIGN_WIDTH = 1000; // The site is laid out for a desktop page; scale it to fit the window.
const HOSTS = /(^|\.)(espn\.com|go\.com|espncdn\.com|disney\.com)$/;

let fantasy: BrowserWindow | null = null;
let bounds: Rectangle | null = null;

const espn = () => session.fromPartition('persist:espn');
let seen: { leagueId: string; teamId: string | null } | null = null;

/** ESPN puts the league, and on a team's page the team, in the address. */
function notice(url: string) {
  const u = URL.parse(url);
  if (u?.hostname !== 'fantasy.espn.com') return;
  const leagueId = u.searchParams.get('leagueId');
  if (!leagueId || !/^\d{1,15}$/.test(leagueId)) return;
  const teamId = u.searchParams.get('teamId');
  seen = { leagueId, teamId: teamId && /^\d{1,4}$/.test(teamId) ? teamId : null };
}

/** The league open in the ESPN window, with the visitor's member id to recognise their team. */
export async function findLeague() {
  if (!seen) return null;
  const [id] = await espn().cookies.get({ name: 'SWID', domain: 'espn.com' });
  return { ...seen, member: id ? decodeURIComponent(id.value) : null };
}

/** Reads one league address with the visitor's sign-in. Only ESPN's league service can be asked. */
export async function readLeague(path: string, players?: number[]): Promise<{ status: number; text: string }> {
  const base = (!app.isPackaged && process.env.LEAGUE_URL) || LEAGUES; // Overridden only in development.
  try {
    if (!LEAGUE_PATH.test(path)) return { status: 400, text: '' };
    const res = await espn().fetch(base + path, { headers: players && playerFilter(players), credentials: 'include', redirect: 'error', signal: AbortSignal.timeout(15_000) });
    return { status: res.status, text: await res.text() };
  } catch {
    return { status: 0, text: '' };
  }
}

/** A team's own picture, with the same sign-in; ESPN keeps those from anyone else. */
export async function readPicture(url: string): Promise<Uint8Array | null> {
  if (!UPLOADED.test(url)) return null;
  const res = await espn().fetch(url, { credentials: 'include', signal: AbortSignal.timeout(15_000) });
  if (!res.ok || Number(res.headers.get('content-length')) > 5 << 20) return null;
  const data = new Uint8Array(await res.arrayBuffer());
  return data.length <= 5 << 20 ? data : null;
}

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
      session: espn(),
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

  contents.on('did-navigate', (_e, url) => notice(url));
  contents.on('did-navigate-in-page', (_e, url, isMainFrame) => { if (isMainFrame) notice(url); });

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
