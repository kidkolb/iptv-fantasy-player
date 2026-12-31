import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError, type FastifyInstance, type FastifyRequest } from 'fastify';
import type { FantasySettings } from '../shared/fantasy.ts';
import type { ApiErrorBody, HideRequest, HideResult, HideTarget, Kind, PlayKind } from '../shared/types.ts';
import { AccountStore, DEMO } from './accounts.ts';
import { registerAuth, requireUser } from './auth.ts';
import { Cache } from './cache.ts';
import { Catalog } from './catalog.ts';
import type { Config } from './config.ts';
import { Sealer } from './crypto.ts';
import { openDb } from './db.ts';
import { registerDownloads, Watching, type DownloadOptions } from './downloads.ts';
import { AppError, badRequest, notFound } from './errors.ts';
import { fantasyStore, opener } from './fantasy-store.ts';
import { Fantasy } from './fantasy.ts';
import type { UpdateState } from '../shared/update.ts';
import type { LeagueAccess } from './league.ts';
import { FavoriteStore } from './favorites.ts';
import { HiddenStore } from './hidden.ts';
import { MediaLinks, registerMedia } from './media.ts';
import { Upstream } from './upstream.ts';
import { normaliseServerUrl, Xtream, type Credentials } from './xtream.ts';

interface AccountBody { name: string; serverUrl: string; username?: string; password?: string; authorised?: boolean }

const KIND = { type: 'string', enum: ['live', 'movies', 'series'] };
const ID = { type: 'string', pattern: '^\\d{1,20}$' };
const params = (properties: object) => ({ type: 'object', properties });
const accountBody = {
  type: 'object',
  required: ['name', 'serverUrl'],
  additionalProperties: false,
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 60 },
    serverUrl: { type: 'string', minLength: 1, maxLength: 500 },
    username: { type: 'string', maxLength: 200 },
    password: { type: 'string', maxLength: 200 },
    authorised: { type: 'boolean' },
  },
};

const LEAGUE_ID = { type: 'string', pattern: '^\\d{1,15}$' };
const lineup = {
  type: 'array',
  maxItems: 20,
  items: {
    type: 'object',
    required: ['id', 'name', 'pos', 'team', 'teamId'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', pattern: '^(\\d{1,12}|dst-\\d{1,4})$' },
      name: { type: 'string', maxLength: 60 },
      pos: { type: 'string', enum: ['QB', 'RB', 'WR', 'TE', 'K', 'D/ST'] },
      team: { type: 'string', maxLength: 5 },
      teamId: { type: 'string', pattern: '^\\d{1,4}$' },
    },
  },
};
const fantasyBody = {
  type: 'object',
  additionalProperties: false,
  properties: {
    mine: lineup,
    theirs: lineup,
    popups: { type: 'boolean' },
    minYards: { type: 'integer', minimum: 1, maximum: 100 },
    delay: { type: 'integer', minimum: 0, maximum: 300 },
    board: { type: 'boolean' },
    lineups: { type: 'boolean' },
    opacity: { type: 'integer', minimum: 0, maximum: 100 },
    size: { type: 'integer', minimum: 50, maximum: 150 },
    away: { type: 'boolean' },
    place: { type: 'string', enum: ['left', 'middle', 'right'] },
    redZone: { type: 'boolean' },
    league: {
      type: ['object', 'null'],
      required: ['leagueId', 'teamId', 'name'],
      additionalProperties: false,
      properties: { leagueId: LEAGUE_ID, teamId: { type: 'string', pattern: '^\\d{1,4}$' }, name: { type: 'string', maxLength: 100 } },
    },
  },
};

export interface AppOptions {
  /** Where NFL stats come from; tests point this at a local server. */
  nflUrl?: string;
  /** Reads ESPN leagues with the visitor's own sign-in; only the desktop shell has one. */
  leagues?: LeagueAccess;
  /** Starts the built-in demo provider and returns its address. Leave out to offer no demo. */
  demo?: () => Promise<string>;
  logStream?: { write(s: string): void };
  /** Folder with the built web app. Defaults to dist/ in the project. */
  webDir?: string;
  /** Updates of the desktop app, which the shell carries out. */
  update?: { status(now: boolean): Promise<UpdateState>; start(): Promise<unknown> };
  /** Lets movies be downloaded to a folder on this PC. */
  downloads?: DownloadOptions;
  /** Single-user desktop mode: the shell obtains a session from app.localSession(), with no password. */
  desktop?: boolean;
}

export async function buildApp(config: Config, opts: AppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    trustProxy: config.trustProxy,
    bodyLimit: 16 * 1024,
    routerOptions: { maxParamLength: 8192 }, // Sealed media links are long.
    logger: {
      level: 'info',
      ...(opts.logStream && { stream: opts.logStream }),
      // Allow-lists, not redaction: no addresses, headers, bodies or raw upstream errors are logged.
      serializers: {
        req: (req: FastifyRequest) => ({ method: req.method, route: req.routeOptions?.url ?? '(unmatched)' }),
        err: (err: FastifyError) => ({ type: err.name, code: err.code, message: '', stack: err.stack?.split('\n').slice(1, 6).join('\n') ?? '' }),
      },
    },
  });

  const db = openDb(config.dataDir);
  const http = new Upstream({ allowPrivateHosts: config.allowPrivateHosts, timeoutMs: config.upstreamTimeoutMs, demo: opts.demo });
  const xtream = new Xtream(http);
  const links = new MediaLinks(new Sealer(config.appSecret, 'media-links'));
  const hidden = new HiddenStore(db);
  const favorites = new FavoriteStore(db);
  const watching = opts.downloads && new Watching();
  const accounts = new AccountStore(db, new Sealer(config.appSecret, 'credentials'));
  const catalog = new Catalog(xtream, new Cache(300_000), links, hidden, favorites);
  app.addHook('onClose', async () => {
    await http.close();
    db.close();
  });

  app.setErrorHandler((err: FastifyError | AppError, req, reply) => {
    let e: AppError;
    if (err instanceof AppError) e = err;
    else if (err.statusCode === 429) e = new AppError(429, 'rate_limited', 'Too many attempts. Wait a few minutes and try again.');
    else if (err.validation) e = badRequest(validationMessage(err));
    else if (err.statusCode && err.statusCode < 500) e = new AppError(err.statusCode, 'bad_request', 'The request was not valid.');
    else {
      req.log.error({ err }, 'unexpected error');
      e = new AppError(500, 'internal', 'Something went wrong on the server.');
    }
    if (e.code.startsWith('provider_')) req.log.warn({ code: e.code }, 'provider request failed');
    const body: ApiErrorBody = { error: { code: e.code, message: e.message } };
    // Media handlers may already have set a video type or range headers.
    reply.code(e.status).header('cache-control', 'no-store').type('application/json; charset=utf-8').send(body);
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        mediaSrc: ["'self'", 'blob:'],
        workerSrc: ["'self'", 'blob:'], // hls.js and mpegts.js run their demuxers in blob workers.
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    strictTransportSecurity: config.cookieSecure ? { maxAge: 15_552_000, includeSubDomains: false } : false,
    referrerPolicy: { policy: 'no-referrer' },
  });
  await app.register(cookie);
  await app.register(rateLimit, { global: false });

  app.addHook('onRequest', async (req, reply) => {
    if (req.url.startsWith('/api/')) reply.header('cache-control', 'no-store');
    // CSRF: other sites cannot add a custom header without a CORS preflight, which is never granted.
    // This backs up the SameSite=Strict cookie.
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['x-requested-with'] !== 'iptv-player') {
      throw new AppError(403, 'forbidden', 'This request did not come from the app.');
    }
  });

  registerAuth(app, db, config, opts.desktop ?? false);
  app.get('/api/health', async () => ({ ok: true }));

  // ---- Accounts ----
  // Provider logins are rate limited so the server cannot be used to guess other people's.
  const limited = { rateLimit: { max: 15, timeWindow: '5 minutes' } };

  app.get('/api/accounts', async (req) => accounts.list(requireUser(req).id));

  app.post<{ Body: AccountBody }>('/api/accounts', { schema: { body: accountBody }, config: limited }, async (req) => {
    const user = requireUser(req);
    const { name, username, password, authorised } = req.body;
    if (!authorised) throw badRequest('Confirm that you are authorised to use this subscription.');
    if (!username || !password) throw badRequest('Enter the username and password from your provider.');
    const credentials: Credentials = { serverUrl: normaliseServerUrl(req.body.serverUrl), username, password };
    await xtream.login(credentials);
    return { id: accounts.add(user.id, name, credentials) };
  });

  app.post('/api/accounts/demo', async (req) => {
    const user = requireUser(req);
    if (!opts.demo) throw notFound('The demo');
    const existing = accounts.list(user.id).find((a) => a.demo);
    return { id: existing?.id ?? accounts.add(user.id, 'Demo', DEMO) };
  });

  app.put<{ Params: { id: string }; Body: AccountBody }>(
    '/api/accounts/:id', { schema: { body: accountBody }, config: limited }, async (req) => {
      const user = requireUser(req);
      const { credentials: old } = accounts.get(user.id, req.params.id);
      const serverUrl = normaliseServerUrl(req.body.serverUrl);
      // Otherwise someone at an unlocked browser could send the saved login to a server they control.
      if (serverUrl !== old.serverUrl && !(req.body.username && req.body.password)) {
        throw badRequest('Enter the username and password again when changing the server address.');
      }
      const next: Credentials = {
        serverUrl, username: req.body.username || old.username, password: req.body.password || old.password,
      };
      const loginChanged = serverUrl !== old.serverUrl || next.username !== old.username || next.password !== old.password;
      if (loginChanged) await xtream.login(next);
      accounts.update(user.id, req.params.id, req.body.name, next);
      if (serverUrl !== old.serverUrl) {
        hidden.clear(req.params.id);
        favorites.clear(req.params.id);
      }
      catalog.forget(req.params.id);
      return { id: req.params.id };
    });

  app.delete<{ Params: { id: string } }>('/api/accounts/:id', async (req) => {
    if (!accounts.remove(requireUser(req).id, req.params.id)) throw notFound('This account');
    catalog.forget(req.params.id);
    return { ok: true };
  });

  // ---- Browsing and playback ----
  const open = (req: FastifyRequest) => {
    const user = requireUser(req);
    return { userId: user.id, account: accounts.get(user.id, (req.params as { id: string }).id) };
  };
  type P<T = object> = { Params: { id: string } & T };

  app.get<P>('/api/accounts/:id/status', async (req) => catalog.status(open(req).account));

  const manage = { type: 'boolean', default: false }; // Include hidden entries, for the manage view.
  app.get<P<{ kind: Kind }> & { Querystring: { manage: boolean } }>('/api/accounts/:id/:kind/categories', {
    schema: { params: params({ kind: KIND }), querystring: params({ manage }) },
  }, async (req) => catalog.categories(open(req).account, req.params.kind, req.query.manage));

  app.post<P<{ kind: Kind }> & { Body: { id: string; favorite: boolean; target?: HideTarget } }>('/api/accounts/:id/:kind/favorites', {
    schema: {
      params: params({ kind: KIND }),
      body: { type: 'object', required: ['id', 'favorite'], additionalProperties: false, properties: { id: ID, favorite: { type: 'boolean' }, target: { type: 'string', enum: ['categories', 'items'] } } },
    },
  }, async (req) => {
    catalog.setFavorite(open(req).account, req.params.kind, req.body.id, req.body.favorite, req.body.target);
    return { ok: true };
  });

  app.post<P<{ kind: Kind }> & { Body: HideRequest }>('/api/accounts/:id/:kind/hidden', {
    bodyLimit: 4 * 1024 * 1024, // Undoing a bulk change sends back every id.
    schema: {
      params: params({ kind: KIND }),
      body: {
        type: 'object', required: ['target', 'hide'], additionalProperties: false,
        properties: {
          target: { type: 'string', enum: ['categories', 'items'] },
          hide: { type: 'boolean' },
          ids: { type: 'array', maxItems: 200_000, items: { type: 'string', maxLength: 50 } },
          match: {
            type: 'object', required: ['q', 'category'], additionalProperties: false,
            properties: { q: { type: 'string', maxLength: 100 }, category: { type: 'string', maxLength: 50 } },
          },
        },
      },
    },
  }, async (req): Promise<HideResult> => ({ changed: await catalog.setHidden(open(req).account, req.params.kind, req.body) }));

  app.post<P<{ kind: Kind }>>('/api/accounts/:id/:kind/refresh', { schema: { params: params({ kind: KIND }) }, config: limited },
    async (req) => {
      await catalog.refresh(open(req).account, req.params.kind);
      return { ok: true };
    });

  app.get<P<{ kind: Kind }> & { Querystring: { category?: string; q?: string; manage: boolean; favorites: boolean; offset: number; limit: number } }>(
    '/api/accounts/:id/:kind', {
      schema: {
        params: params({ kind: KIND }),
        querystring: params({
          category: { type: 'string', maxLength: 50 },
          q: { type: 'string', maxLength: 100 },
          manage,
          favorites: { type: 'boolean', default: false },
          offset: { type: 'integer', minimum: 0, default: 0 },
          limit: { type: 'integer', minimum: 1, maximum: 200, default: 60 },
        }),
      },
    }, async (req) => {
      const { userId, account } = open(req);
      return catalog.items(userId, account, req.params.kind, req.query);
    });

  const item = { schema: { params: params({ item: ID }) } };
  app.get<P<{ item: string }>>('/api/accounts/:id/items/live/:item', item, async (req) => {
    const { userId, account } = open(req);
    return catalog.channel(userId, account, req.params.item);
  });
  app.get<P<{ item: string }>>('/api/accounts/:id/items/movies/:item', item, async (req) => {
    const { userId, account } = open(req);
    return catalog.movie(userId, account, req.params.item);
  });
  app.get<P<{ item: string }>>('/api/accounts/:id/items/series/:item', item, async (req) => {
    const { userId, account } = open(req);
    return catalog.series(userId, account, req.params.item);
  });
  app.get<P<{ item: string }> & { Querystring: { full: boolean } }>('/api/accounts/:id/items/live/:item/epg', {
    schema: { params: params({ item: ID }), querystring: params({ full: { type: 'boolean', default: false } }) },
  }, async (req) => catalog.epg(open(req).account, req.params.item, req.query.full));

  app.get<P<{ kind: PlayKind; item: string }> & { Querystring: { ext: string } }>('/api/accounts/:id/play/:kind/:item', {
    schema: {
      params: params({ kind: { type: 'string', enum: ['live', 'movie', 'episode'] }, item: ID }),
      querystring: params({ ext: { type: 'string', pattern: '^[a-z0-9]{1,5}$', default: 'mp4' } }),
    },
  }, async (req) => {
    const { userId, account } = open(req);
    watching?.touch(account.id); // A download may have to make way first.
    return catalog.playback(userId, account, req.params.kind, req.params.item, req.query.ext);
  });

  const { update } = opts;
  if (update) {
    app.get<{ Querystring: { now?: string } }>('/api/update', async (req) => { requireUser(req); return update.status(req.query.now === 'true'); });
    app.post('/api/update', async (req) => { requireUser(req); await update.start(); return { ok: true }; });
  }
  // The desktop app looks more often: it warns when a player gets close to scoring.
  const fantasy = new Fantasy(fantasyStore(db), opener(http), opts.nflUrl, opts.leagues, opts.desktop ? 8_000 : undefined, (user, url) => links.image(user, url));
  registerFantasy(app, fantasy);
  if (opts.desktop) {
    app.get<P<{ game: string }>>('/api/accounts/:id/games/:game', { schema: { params: params({ game: ID }) } }, async (req) => {
      const { userId, account } = open(req);
      const games = await fantasy.games();
      const game = games.find((g) => g.id === req.params.game);
      if (!game) throw notFound('This game');
      return catalog.channelsFor(userId, account, game, games);
    });
  }
  registerMedia(app, http, links, accounts, watching);
  if (opts.downloads) registerDownloads(app, opts.downloads, join(config.dataDir, 'downloads.json'), { accounts, catalog, xtream, http, watching: watching! });

  // ---- Web app ----
  const dist = opts.webDir ?? fileURLToPath(new URL('../dist', import.meta.url));
  if (existsSync(dist)) {
    await app.register(fastifyStatic, {
      root: dist,
      cacheControl: false,
      preCompressed: true,
      setHeaders: (reply, path) => {
        reply.header('cache-control', /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    });
  }
  app.setNotFoundHandler((req, reply) => {
    if (req.method === 'GET' && !req.url.startsWith('/api/') && !req.url.startsWith('/assets/') && existsSync(dist)) {
      return reply.sendFile('index.html');
    }
    const body: ApiErrorBody = { error: { code: 'not_found', message: 'Not found.' } };
    return reply.code(404).send(body);
  });

  return app;
}

function registerFantasy(app: FastifyInstance, fantasy: Fantasy) {
  app.get('/api/fantasy', async (req) => fantasy.settings(requireUser(req).id));
  app.put<{ Body: Partial<FantasySettings> }>('/api/fantasy', { schema: { body: fantasyBody } }, async (req) => {
    fantasy.save(requireUser(req).id, req.body);
    return { ok: true };
  });
  app.post<{ Body: { leagueId?: string } }>('/api/fantasy/league', {
    schema: { body: { type: 'object', additionalProperties: false, properties: { leagueId: LEAGUE_ID } } },
  }, async (req) => {
    requireUser(req);
    return { league: await fantasy.look(req.body.leagueId) };
  });
  app.get('/api/fantasy/scores', async (req) => fantasy.scores(requireUser(req).id));
  app.get<{ Querystring: { q: string } }>('/api/fantasy/players', {
    schema: { querystring: { type: 'object', required: ['q'], properties: { q: { type: 'string', minLength: 2, maxLength: 60 } } } },
  }, async (req) => {
    requireUser(req);
    return fantasy.search(req.query.q);
  });
}

function validationMessage(err: FastifyError): string {
  const field = err.validation?.[0]?.instancePath.slice(1);
  if (field === 'username') return 'Usernames are 3 to 32 letters, numbers, dots, dashes or underscores.';
  if (field === 'password' || field === 'next') return 'Passwords need at least 10 characters.';
  if (field === 'name') return 'Give the account a name of up to 60 characters.';
  return 'Some of the values were not valid.';
}
