// A stand-in provider for development, tests and the desktop app's built-in demo.
// All media is synthetic colour bars, made for this project.
import { createReadStream, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const b64 = (s: string) => Buffer.from(s).toString('base64');

const USERS: Record<string, { password: string; status: string; empty?: boolean }> = {
  demo: { password: 'demo-pass', status: 'Active' },
  empty: { password: 'empty-pass', status: 'Active', empty: true },
  expired: { password: 'expired-pass', status: 'Expired' },
};

const SPECIAL = ['Colour Bars', 'HLS down, 12 s TS clip works', 'Offline channel', 'Connection limit reached', 'Very slow channel', 'No guide data'];
const TOPICS = ['Harbour', 'Orchard', 'Summit', 'Lantern', 'Meadow', 'Compass', 'Granite', 'Willow'];
const PROGRAMMES = ['Morning Test Card', 'Tone and Bars', 'Café Sélection', 'Grid Alignment Live', 'The Long Gradient', 'Evening Calibration'];

function catalogue(origin: string, demo: boolean) {
  const live = [
    ...SPECIAL.slice(0, demo ? 1 : undefined).map((name, i) => ({ name, cat: demo ? '2' : '1', id: i + 1 })),
    ...Array.from({ length: demo ? 48 : 144 }, (_, i) => ({ name: `${TOPICS[i % 8]} ${Math.floor(i / 8) + 1}`, cat: i % 3 ? '2' : '3', id: 101 + i })),
  ];
  const poster = (i: number) => `${origin}/art/poster${i % 3}.jpg`;
  return {
    live: live.map((c, i) => ({ num: i + 1, name: c.name, stream_type: 'live', stream_id: c.id, stream_icon: '', category_id: c.cat })),
    movies: Array.from({ length: demo ? 24 : 90 }, (_, i) => ({
      num: i + 1,
      name: i === 1 && !demo ? 'Missing File' : `${TOPICS[i % 8]} Test Film ${i + 1}`,
      stream_id: 1000 + i, stream_icon: i % 7 === 3 ? '' : poster(i), rating: String(5 + (i % 5) * 0.9),
      category_id: i % 2 ? '11' : '10', container_extension: 'mp4', year: String(1990 + (i % 30)),
    })),
    series: Array.from({ length: 12 }, (_, i) => ({
      num: i + 1, name: `${TOPICS[i % 8]} Series ${i + 1}`, series_id: 500 + i, cover: poster(i + 1), plot: 'A synthetic series.',
      releaseDate: `${2005 + i}-02-01`, rating: 7.4, category_id: '20',
    })),
  };
}

const CATEGORIES = {
  live: [['1', 'Playback checks'], ['2', 'General'], ['3', 'Regional'], ['4', 'Nothing here']],
  movies: [['10', 'Drama'], ['11', 'Documentary']],
  series: [['20', 'All series']],
};

function epg(id: string, slots: number, title?: string) {
  if (id === '6') return { epg_listings: [] };
  const slot = 1800;
  const base = Math.floor(Date.now() / 1000 / slot) * slot;
  return {
    epg_listings: Array.from({ length: slots }, (_, i) => {
      const start = base + i * slot;
      return {
        id: String(i), start_timestamp: String(start), stop_timestamp: String(start + slot),
        title: b64(title ?? PROGRAMMES[(i + Number(id)) % PROGRAMMES.length]!),
        description: b64('A synthetic programme used to check the guide. Expect colour bars, a moving counter and a steady tone.'),
      };
    }),
  };
}

export interface MockProvider { server: Server; url: string; requests: string[] }

export interface MockOptions {
  /** Only content that works, for showing the app rather than testing it. */
  demo?: boolean;
  fixtures?: string;
  /** The address to put in replies, when callers know the server by another name. */
  publicUrl?: string;
  /** Keep .ts channels open after the clip, as a real channel does. GET /open tells how many are. */
  hold?: boolean;
  /** More live channels, with ids from 9001. */
  channels?: string[];
  connections?: number;
  /** Guide titles by channel id. */
  guide?: Record<string, string>;
}

export function startMockProvider(port = 0, { demo = false, fixtures, publicUrl, hold = false, channels = [], connections = 2, guide = {} }: MockOptions = {}): Promise<MockProvider> {
  const folder = fixtures ?? fileURLToPath(new URL('./fixtures', import.meta.url));
  const fixture = (name: string) => join(folder, name);
  const requests: string[] = [];
  const state = { url: '', open: 0 };

  function file(req: IncomingMessage, res: ServerResponse, name: string, type: string) {
    const { size } = statSync(fixture(name));
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    const start = range ? Number(range[1]) : 0;
    const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size) return void res.writeHead(416, { 'content-range': `bytes */${size}` }).end();
    res.writeHead(range ? 206 : 200, {
      'content-type': type, 'content-length': end - start + 1, 'accept-ranges': 'bytes',
      ...(range && { 'content-range': `bytes ${start}-${end}/${size}` }),
    });
    createReadStream(fixture(name), { start, end }).pipe(res);
  }

  function api(res: ServerResponse, q: URLSearchParams) {
    const json = (v: unknown) => void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(v));
    const user = USERS[q.get('username') ?? ''];
    if (!user || user.password !== q.get('password')) return json({ user_info: { auth: 0 } });
    const data = catalogue(publicUrl ?? state.url, demo);
    const cats = (k: keyof typeof CATEGORIES) =>
      json(user.empty ? [] : CATEGORIES[k].filter(([id]) => !demo || (id !== '1' && id !== '4')).map(([category_id, category_name]) => ({ category_id, category_name, parent_id: 0 })));

    switch (q.get('action')) {
      case null:
        return json({
          user_info: {
            username: q.get('username'), password: q.get('password'), auth: 1, status: user.status, is_trial: '0',
            exp_date: String(Math.floor(Date.now() / 1000) + (user.status === 'Expired' ? -86400 : 90 * 86400)),
            active_cons: '0', max_connections: String(connections), allowed_output_formats: ['m3u8', 'ts'],
          },
          server_info: { url: '127.0.0.1', timezone: 'UTC' },
        });
      case 'get_live_categories': return cats('live');
      case 'get_vod_categories': return cats('movies');
      case 'get_series_categories': return cats('series');
      case 'get_live_streams': return json(user.empty ? [] : [...data.live, ...channels.map((name, i) => ({ num: 9001 + i, name, stream_type: 'live', stream_id: 9001 + i, stream_icon: '', category_id: '2' }))]);
      case 'get_vod_streams': return json(user.empty ? [] : data.movies);
      case 'get_series': return json(user.empty ? [] : data.series);
      case 'get_vod_info': {
        const m = data.movies.find((x) => String(x.stream_id) === q.get('vod_id'));
        return json(m ? {
          info: { movie_image: m.stream_icon, plot: 'Twelve seconds of colour bars, told in real time.', genre: 'Test', cast: 'A counter, A tone', director: 'ffmpeg', duration: '00:00:12' },
          movie_data: { stream_id: m.stream_id, container_extension: 'mp4' },
        } : { info: [] });
      }
      case 'get_series_info': {
        const s = data.series.find((x) => String(x.series_id) === q.get('series_id'));
        const season = (n: number) => Array.from({ length: 4 }, (_, i) => ({
          id: String(Number(q.get('series_id')) * 100 + n * 10 + i), episode_num: i + 1, season: n,
          title: `Pattern ${n}.${i + 1}`, container_extension: 'mp4', info: { plot: 'More bars.', duration: '00:00:12' },
        }));
        return json(s ? { seasons: [], info: { ...s, genre: 'Test' }, episodes: { 1: season(1), 2: season(2) } } : { info: [], episodes: [] });
      }
      case 'get_short_epg': return json(epg(q.get('stream_id') ?? '', Number(q.get('limit') ?? 4), guide[q.get('stream_id') ?? '']));
      case 'get_simple_data_table': return json(epg(q.get('stream_id') ?? '', 96));
      default: return json([]);
    }
  }

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', state.url);
    if (!demo) requests.push(url.pathname + url.search);
    const fail = (status: number) => void res.writeHead(status, { 'content-type': 'text/html' }).end('<h1>error</h1>');

    if (url.pathname === '/player_api.php') return api(res, url.searchParams);

    if (hold && url.pathname === '/open') return void res.end(String(state.open));

    const art = /^\/art\/(poster\d\.jpg)$/.exec(url.pathname);
    if (art) return file(req, res, art[1]!, 'image/jpeg');

    const media = /^\/(live|movie|series)\/([^/]+)\/([^/]+)\/(\d+)\.(\w+)$/.exec(url.pathname);
    if (media) {
      const [, folder, name, password, id, ext] = media;
      const user = USERS[name!];
      if (!user || user.password !== password || user.status !== 'Active') return fail(403);
      if (folder !== 'live') return id === '1001' && !demo ? fail(404) : file(req, res, 'clip.mp4', 'video/mp4');
      if (id === '3') return fail(404);
      if (id === '4') return fail(403);
      if (id === '5') return; // Never answers.
      if (ext === 'ts' && hold) {
        state.open++;
        res.on('close', () => { state.open--; });
        res.writeHead(200, { 'content-type': 'video/mp2t' });
        return void createReadStream(fixture('clip.ts')).pipe(res, { end: false });
      }
      if (ext === 'ts') return file(req, res, 'clip.ts', 'video/mp2t');
      if (id === '2') return fail(500);
      // Like real panels: redirect to an edge address whose entries include the login.
      return void res.writeHead(302, { location: `/edge/${name}/${password}/index.m3u8` }).end();
    }

    if (/^\/edge\/[^/]+\/[^/]+\/index\.m3u8$/.test(url.pathname)) {
      const seq = Math.floor(Date.now() / 4000);
      const lines = ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:4', `#EXT-X-MEDIA-SEQUENCE:${seq}`,
        `#EXT-X-DISCONTINUITY-SEQUENCE:${Math.ceil(seq / 3)}`];
      for (let i = seq; i < seq + 5; i++) {
        if (i % 3 === 0) lines.push('#EXT-X-DISCONTINUITY');
        lines.push('#EXTINF:4.0,', `${i}.ts`);
      }
      return void res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' }).end(lines.join('\n') + '\n');
    }
    const seg = /^\/edge\/[^/]+\/[^/]+\/(\d+)\.ts$/.exec(url.pathname);
    if (seg) return file(req, res, `seg${Number(seg[1]) % 3}.ts`, 'video/mp2t');
    fail(404);
  });

  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => {
    state.url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    resolve({ server, url: state.url, requests });
  }));
}

if (import.meta.url && process.argv[1] === fileURLToPath(import.meta.url)) {
  // No top-level await: the desktop app bundles this file in a format without it.
  void startMockProvider(Number(process.env.MOCK_PORT ?? 8090), { hold: process.env.MOCK_HOLD === '1', connections: Number(process.env.MOCK_CONNECTIONS ?? 2) }).then(({ url }) => {
    console.log(`Mock provider: ${url}\nLogins: ${Object.entries(USERS).map(([u, v]) => `${u} / ${v.password}`).join(', ')}`);
  });
}
