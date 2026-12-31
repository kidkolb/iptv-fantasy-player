import type { FastifyInstance } from 'fastify';
import type { AccountStore } from './accounts.ts';
import { requireUser } from './auth.ts';
import type { Sealer } from './crypto.ts';
import type { Watching } from './downloads.ts';
import { AppError, statusError } from './errors.ts';
import { UPLOADED, type LeagueAccess } from './league.ts';
import { rewritePlaylist } from './playlist.ts';
import { readAll, type Upstream } from './upstream.ts';

const SIX_HOURS = 6 * 3_600_000;
interface MediaClaims { u: string; a: string; r: number; e: number }

/** Encrypted, user-bound links that stand in for provider addresses in the browser. */
export class MediaLinks {
  #sealer: Sealer;
  constructor(sealer: Sealer) {
    this.#sealer = sealer;
  }

  image(userId: number, url: string) {
    return `/api/image/${this.#sealer.seal(url, `image:${userId}`, true)}`;
  }

  /** Valid for 12 to 18 hours. Rounding the expiry keeps links identical between playlist reloads. */
  media(userId: number, account: { id: string; revision: number }, url: string) {
    const claims: MediaClaims = {
      u: url, a: account.id, r: account.revision, e: (Math.floor(Date.now() / SIX_HOURS) + 3) * SIX_HOURS,
    };
    return `/api/media/${this.#sealer.seal(JSON.stringify(claims), `media:${userId}`, true)}`;
  }

  openImage(userId: number, token: string) {
    return this.#sealer.open(token, `image:${userId}`);
  }

  openMedia(userId: number, token: string): MediaClaims | null {
    const json = this.#sealer.open(token, `media:${userId}`);
    return json ? JSON.parse(json) as MediaClaims : null;
  }
}

const TYPES: Record<string, string> = {
  mp4: 'video/mp4', m4v: 'video/mp4', m4s: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska',
  mov: 'video/quicktime', ts: 'video/mp2t', aac: 'audio/aac', mp3: 'audio/mpeg', vtt: 'text/vtt',
};

/** Only media types pass through, so a provider can never serve a page or script from our origin. */
function mediaType(upstreamType: string, url: URL): string {
  const type = upstreamType.split(';')[0]!.trim().toLowerCase();
  if (/^(video|audio)\/[\w.+-]+$/.test(type) || type === 'text/vtt') return type;
  return TYPES[/\.(\w+)$/.exec(url.pathname)?.[1]?.toLowerCase() ?? ''] ?? 'application/octet-stream';
}

/** The kind of picture, from its first bytes. */
export function pictureType(b: Uint8Array): string | null {
  const start = Buffer.from(b.subarray(0, 12)).toString('latin1');
  if (start.startsWith('\x89PNG')) return 'image/png';
  if (start.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (start.startsWith('GIF8')) return 'image/gif';
  if (/^RIFF.{4}WEBP/s.test(start)) return 'image/webp';
  return /^.{4}ftypavi[fs]/s.test(start) ? 'image/avif' : null;
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
const gone = () => new AppError(410, 'link_expired', 'This playback link is no longer valid. Try again to get a new one.');

export function registerMedia(app: FastifyInstance, http: Upstream, links: MediaLinks, accounts: AccountStore, watching?: Watching, picture?: LeagueAccess['picture']) {
  // Aborting with the browser matters: an abandoned stream would hold one of the subscription's connections.
  const abortOnClose = (raw: { once(e: 'close', f: () => void): unknown }) => {
    const c = new AbortController();
    raw.once('close', () => c.abort());
    return c.signal;
  };

  app.get<{ Params: { token: string } }>('/api/media/:token', { exposeHeadRoute: false }, async (req, reply) => {
    const user = requireUser(req);
    const claims = links.openMedia(user.id, req.params.token);
    if (!claims || claims.e < Date.now() || accounts.revision(user.id, claims.a) !== claims.r) throw gone();

    watching?.touch(claims.a);
    const url = new URL(claims.u);
    const wantsPlaylist = /\.m3u8$/i.test(url.pathname);
    const headers: Record<string, string> = {};
    if (!wantsPlaylist) {
      if (req.headers.range) headers.range = req.headers.range;
      if (typeof req.headers['if-range'] === 'string') headers['if-range'] = req.headers['if-range'];
    }

    const res = await http.open(url, { headers, signal: abortOnClose(reply.raw) });
    const discard = () => { res.body.on('error', () => {}).destroy(); };
    if (res.status === 416) {
      discard();
      return reply.code(416).header('content-range', first(res.headers['content-range'])).send();
    }
    if (res.status !== 200 && res.status !== 206) {
      discard();
      throw statusError(res.status);
    }

    const type = first(res.headers['content-type']);
    reply.header('cache-control', 'private, no-store').header('content-security-policy', 'sandbox');

    if (wantsPlaylist || /mpegurl/i.test(type)) {
      const text = (await readAll(res.body, 4 * 1024 * 1024)).toString('utf8').replace(/^\uFEFF/, '');
      if (!text.trimStart().startsWith('#EXTM3U')) {
        throw new AppError(502, 'provider_bad_response', 'The provider did not return a playable stream for this item.');
      }
      const account = { id: claims.a, revision: claims.r };
      return reply.type('application/vnd.apple.mpegurl')
        .send(rewritePlaylist(text, res.url, (u) => links.media(user.id, account, u)));
    }
    if (/html/i.test(type)) {
      discard();
      throw new AppError(502, 'provider_bad_response', 'The provider sent a web page in place of video.');
    }

    if (watching) reply.raw.once('close', watching.begin(claims.a));
    reply.code(res.status).type(mediaType(type, res.url));
    for (const h of ['content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']) {
      const v = first(res.headers[h]);
      if (v) reply.header(h, v);
    }
    return reply.send(res.body);
  });

  app.get<{ Params: { token: string } }>('/api/image/:token', { exposeHeadRoute: false }, async (req, reply) => {
    const url = links.openImage(requireUser(req).id, req.params.token);
    if (!url) throw gone();
    const send = (type: string, image: Uint8Array) => reply.type(type).header('cache-control', 'private, max-age=604800')
      .header('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox").send(image);
    if (picture && UPLOADED.test(url)) {
      const image = await picture(url), type = image && pictureType(image);
      if (!type) throw new AppError(404, 'not_found', 'Image not available.');
      return send(type, Buffer.from(image));
    }
    const res = await http.open(new URL(url), { signal: abortOnClose(reply.raw) });
    const type = first(res.headers['content-type']).split(';')[0]!.trim().toLowerCase();
    // SVG can carry scripts, so it is taken from ESPN only (fantasy team logos), and what it may do is shut off below.
    const drawing = type === 'image/svg+xml' && /^https:\/\/[a-z]+\.espncdn\.com\//.test(url);
    if (res.status !== 200 || !drawing && !/^image\/(jpeg|jpg|pjpeg|png|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon)$/.test(type)) {
      res.body.on('error', () => {}).destroy();
      throw new AppError(404, 'not_found', 'Image not available.');
    }
    const image = await readAll(res.body, 5 * 1024 * 1024);
    return send(type, image);
  });
}
