# IPTV Player

A player for IPTV subscriptions that use the Xtream Codes-compatible API. It runs as a **web app** on your own server, or as a **Windows desktop app** with an installer. Both are built from the same code.

It contains no channels, playlists or provider addresses. You add an account you are authorised to use, and the player shows what that account includes.

| I want to… | Go to |
| --- | --- |
| Try it without a subscription | [Try it](#try-it-with-the-mock-provider) |
| Install the Windows app | [Releases](../../releases): download the `.exe` and double-click it |
| Run the web app | [Web app](#web-app) |
| Build the Windows installer | [Windows desktop app](#windows-desktop-app) |
| Know what it can't do | [Limitations](#limitations) |

## Architecture

```
 Browser, or the desktop window
   React UI ── hls.js / mpegts.js
        │  same-origin /api, session cookie, sealed media links
        ▼
 Node server (Fastify)            hosted: Docker or Node
   sign-in, accounts, catalogue   desktop: background process on 127.0.0.1
   metadata cache, media relay
        │  the provider login is used only on this side
        ▼
 Your provider: player_api.php, /live, /movie, /series
```

An Xtream provider expects the username and password inside every address, including video addresses. A browser-only player would therefore expose them, so the server makes the provider requests and gives the browser encrypted links in their place.

| Choice | Reason |
| --- | --- |
| Node, TypeScript, Fastify | Streams media with little memory. Node runs the TypeScript directly, so the server has no build step. |
| SQLite (built into Node) | One file, no database service, no native module to compile. |
| React, Vite, TanStack Query | Small static build; request caching, cancellation and retries are handled. |
| hls.js, mpegts.js | Loaded only when a stream needs them. |
| Electron | Runs the same server and UI unchanged, with a known browser engine and video codecs. It uses more disk and memory than a WebView-based shell; that is the price of one codebase and predictable playback. |

```
shared/types.ts     API contract used by both sides
server/             Fastify server, shared by web and desktop
  app.ts            routes            auth.ts      sign-in and sessions
  accounts.ts       encrypted logins  catalog.ts   browsing, cache policy
  hidden.ts         hidden entries
  xtream.ts         provider client   normalise.ts untrusted provider JSON
  upstream.ts       guarded HTTP      media.ts     relay and sealed links
web/src/            React app, shared by web and desktop
desktop/            Electron shell, installer and uninstaller script
android/            Fire TV shell: player, storage, networking
web/src/tv/         remote control, player screen and local backend for Fire TV
dev/                mock provider with synthetic video, TV preview, TV clips
tests/              server, unit and retry-logic tests
```

## Web app

Needs Node 22.19 or newer (24 recommended).

### Run it locally

```bash
npm ci
```

```bash
cp .env.example .env
```

Generate a secret and put it in `.env` as `APP_SECRET`:

```bash
openssl rand -base64 48
```

For development with live reload, open http://localhost:5173 after:

```bash
npm run dev
```

For a production build, open http://localhost:3000 after:

```bash
npm run build && npm start
```

Over plain `http://`, set `COOKIE_SECURE=false` if your browser will not stay signed in (Safari, or any address other than localhost).

The first visitor creates the sign-in, and registration then closes. **Create yours before making the server reachable by others.**

### Settings

| Variable | Default | Purpose |
| --- | --- | --- |
| `APP_SECRET` | required | Encrypts provider logins and media links. Back it up: without it, saved logins are unreadable. |
| `HOST`, `PORT` | `127.0.0.1`, `3000` | Listening address |
| `DATA_DIR` | `./data` | Folder for the SQLite file |
| `COOKIE_SECURE` | `true` | Send the session cookie over HTTPS only |
| `ALLOW_REGISTRATION` | `false` | Let more people register after the first |
| `ALLOW_PRIVATE_HOSTS` | `false` | Allow providers on your own network |
| `TRUST_PROXY` | empty | Reverse proxy addresses, so rate limits see real client addresses |
| `SESSION_DAYS` | `14` | How long a sign-in lasts |
| `UPSTREAM_TIMEOUT_MS` | `15000` | How long to wait for the provider to start answering |

### Deploy with Docker

With `.env` in place:

```bash
docker compose up -d --build
```

This listens on `127.0.0.1:3000` only and keeps data in the `data` volume. For access from other devices, put an HTTPS reverse proxy in front. With [Caddy](https://caddyserver.com), the whole configuration is:

```
tv.example.com {
  reverse_proxy 127.0.0.1:3000
}
```

Set `TRUST_PROXY` to the address the proxy connects from (`loopback` without Docker, usually `uniquelocal` with it). If you use nginx, turn off `proxy_buffering` for `/api/media/`.

All video passes through this server, so it needs the stream's bandwidth twice: in from the provider and out to the viewer. Run a single instance; the cache and rate limits are in memory.

To back up, stop the app and copy the data folder, and keep `APP_SECRET` somewhere separate.

## Windows desktop app

For Windows 10 and 11, 64-bit.

### Release a new version

Raise `version` in `package.json` on `main`. GitHub then builds the installer on Windows, installs, opens and uninstalls it as a check, and publishes it under Releases. You can also start this by hand: Actions → Windows release → Run workflow.

### Build the installer yourself

On Windows:

```bash
npm ci
```

```bash
npm run dist:win
```

The result is `release/IPTV-Player-Setup-<version>.exe`. It also builds on Linux with Wine installed (including 32-bit support).

To run the desktop app without packaging it:

```bash
npm run desktop
```

**Signing.** The installer is unsigned unless you provide a certificate, and Windows SmartScreen will warn about an unknown publisher. To sign, set `CSC_LINK` and `CSC_KEY_PASSWORD` before building; see the [electron-builder guide](https://www.electron.build/code-signing).

### Install, update, uninstall

- **Install:** run the `.exe`. It installs for the current Windows user, without administrator rights, in `%LOCALAPPDATA%\Programs\IPTV Player`.
- **Update:** when there is a new version, an **Update** button appears in the menu. **Settings** shows your version and has **Check for updates**. It downloads the installer from this project's releases, checks it against GitHub's checksum, installs it and opens the app again. Running a newer installer over the old one works too. Settings and data are kept either way.
- **Uninstall:** Windows Settings → Apps → IPTV Player → Uninstall. It asks which you want:
  - **Keep my settings and data** (the default) removes the app and its shortcuts. Reinstalling brings your accounts back.
  - **Remove my settings and data too** also deletes `%APPDATA%\IPTV Player`: saved accounts, logins and cached artwork.

  Downloaded movies stay either way. They are ordinary files in `Videos\IPTV Player`.

For scripted removal, run `"%LOCALAPPDATA%\Programs\IPTV Player\Uninstall IPTV Player.exe" /S`. It keeps data unless you add `--delete-app-data`.

### How it differs from the web app

- A movie's page has **Download**, which keeps it in `Videos\IPTV Player` and shows the megabytes, the speed, the time so far and the time left. Watching goes first when your provider allows one stream at once, and a download that was broken off continues where it stopped. Download only what your subscription allows you to keep.
- There is no sign-in screen; your Windows account protects it. The window gets a fresh private session at each start, and other programs that try the local port are refused.
- The encryption key is generated on first start and protected by Windows for your user account. Copying the data folder to another PC does not carry the logins over.
- For a provider on your own network, start the app with the environment variable `ALLOW_PRIVATE_HOSTS=true`.

## Fire TV app

For Fire TVs and sticks that run Fire OS 6 or later (Android). Newer devices with Vega OS cannot install APKs.

**Install:** on the TV, allow the Downloader app to install unknown apps (Settings → My Fire TV → Developer options), then enter this address in Downloader:

```
is.gd/kolbtv
```

**Update:** when there is a new version, an **Update** button appears in the menu. **Settings** shows your version and has **Check for updates**. The first time, the TV asks you to allow IPTV Player to install apps. Entering the address in Downloader again works too. Both keep your data, as long as the signing key is the same (see below). Removing the app deletes its data.

**Remote:** the arrows move and OK selects. While watching live TV, up and down change channel, OK shows the controls and Back returns to the list. In films, left and right skip 10 seconds. The controls also have the subtitles and languages that the film comes with; the choice is kept for the next one.

**How it differs:** there is no server. `web/src/tv/local.ts` runs the same provider and scoring code on the TV, and `android/` supplies encrypted storage, network access and Android's Media3 player, which uses the TV's own decoders. Logins are encrypted with a key held in Android's key store.

**Continue watching:** films and series you did not finish are above the lists, and go on where they stopped. **Edit list** removes them with OK, and holding OK on one has the same choice. The list stays on the device.

**Downloads:** a movie's page has **Download**, which keeps the movie on the TV (at least 500 MB stays free). It shows the megabytes, the speed, the time so far and the time left, and **Downloads** in the menu lists them all. A download goes on while the app is open and continues next time if it is closed halfway. Removing the app deletes them.

**Multiview:** open a channel, press OK, choose Multiview and pick the others, up to six. Two are above each other, three are one big and two small, four are equal, five and six are one big and the rest small. The arrows move the sound, OK opens a menu for that screen. Each uses one of the streams your provider allows at the same time, and how many a TV can show at once depends on the TV.

**Speed:** a TV has a slow processor and little memory, so the app avoids work there. Provider lists are read and searched in a worker, beside the page. The 3D scenes are filmed ahead of time with `node dev/tv-media/render.ts`, which has to be run again after a change to `web/src/films` or `web/src/sky`; the clips are in `web/src/tv/media`. They are VP9 with an alpha channel, which the browser decodes itself, so the TV's video decoder stays with the channel. The galaxy is a few pictures moved by the graphics chip. Artwork is saved no wider than 480 pixels.

**Build it:** needs the Android SDK and Java 17 or later.

```bash
npm run tv:build
cd android && ./gradlew assembleRelease
```

`node dev/tv-preview.ts` shows the TV pages in a desktop browser, without video. `android/device-test.ts` uses the app on an emulator or device.

**Signing:** Android installs an update only if it is signed with the same key as before. Releases use the PKCS12 file (alias `tv`, password `iptv-player`) stored, as base64, in the repository secret `TV_KEYSTORE`. Keep a copy of it, and never commit it.

## Try it with the mock provider

It serves colour bars and a tone, plus channels that fail on purpose. Set `ALLOW_PRIVATE_HOSTS=true` in `.env`, start the app, then:

```bash
npm run mock
```

Add an account with server `http://127.0.0.1:8090` and one of these logins:

| Login | Shows |
| --- | --- |
| `demo` / `demo-pass` | Channels, films, series, guide data and failure cases |
| `empty` / `empty-pass` | Empty states |
| `expired` / `expired-pass` | An expired subscription |

## Hiding what you don't use

Right-click a channel or category, or hold OK on it on a TV, to hide it, its whole category, or every category with the same label in front (such as `UK|`). For more at once, choose **Hide or show** in the side list: **Countries and groups** lists those labels, and **Only this** hides everything else. Movies and series have the same. Untick categories or single entries, or search and use **Hide … matching** to hide them all at once, with undo. Hidden entries leave the lists and search. The choice is saved per account and nothing changes at the provider. New channels in a hidden category stay hidden.

## Tests

Type check, tests and production build:

```bash
npm run check
```

The tests run the real server against the mock provider. They cover sign-in, account isolation, address blocking, browsing, playlist rewriting, seeking, failure codes, retry decisions, desktop sessions, and that no login appears in responses or logs.

## Performance

- The browser gets 60 items at a time. The server holds the whole list, so search and category changes do not contact the provider.
- Lists are cached for an hour and guide data for ten minutes. After that the old copy is shown at once while a new one loads, and stays in use if the provider is down. "Update list from provider" forces a refresh.
- The cache is in memory and limited to 300,000 entries. Video is never cached or written to disk by the server; it flows through as fast as the viewer reads it.
- Leaving a channel closes the provider connection at once, which matters when a subscription allows only one or two.
- The desktop app loads two bundled files in place of `node_modules`, caches compiled code, and does heavy parsing outside the window's process.

### Buffering

No player can fix video that arrives more slowly than it plays; what it can do is keep a reserve. For live channels:

- While the reserve is low, playback slows to 0.95× or 0.9× with the pitch unchanged, so the reserve grows back. It returns to normal by itself.
- If the reserve runs out anyway, playback waits for 4 seconds of video before continuing, then 8, then 14 if it keeps happening. One pause replaces many short ones. This also applies to films.
- **Smoother playback**, under the player, waits for 10 seconds of video before starting, or for what the provider offers in about 15 seconds.

### Favorites

The star on a channel, movie or series adds it to **★ Favorites**, at the top of the category list. In the Windows and web apps, right-click a channel, movie, series or category to favorite, hide or open it. Favorite categories move to the top of the list. Favorites belong to an account, stay visible when their category is hidden, and are cleared if the account's server address changes.

### Fantasy matchup

**The background** is a galaxy or a battle, or nothing: choose under Settings, Appearance. The galaxy is drawn in 3D: drifting gas, a turning spiral of stars, a ringed planet and shooting stars. It holds still while a video plays. TVs, and machines without a graphics card, get pictures of it that turn and drift. A black hole at its heart grows from a speck and swallows everything in 15 minutes, whether anyone looks or not; then the galaxy is born again. **Feed the black hole** in Settings shows the whole meal in half a minute. The battle is a film of toy soldiers in four scenes, made by `dev/tv-media/render.ts` from `web/src/sky/battle.ts`: 1080p for computers, 720p for TVs. On a TV it pauses while you move through a list.

**Surprise visitors** come by every three to five minutes: Bigfoot tears up the guide or the channel list (and tapes it back together), or two little figures fight a duel with glowing swords on a far asteroid. In the battle, a sinister toy Hitler runs in, stops, slowly turns and points at the viewer while everything goes dark, then vanishes. He is the villain of a ghost story: there is no salute, and his armband has the double cross of Chaplin's *The Great Dictator*. They stay away from full-screen video, while you type, and on devices set to reduce motion; any click or key sends Bigfoot off and puts everything back. Settings, Appearance has the switch, and buttons to see each now.

**Fantasy** follows a head-to-head matchup while you watch: a scoreboard over the video and both lineups down its sides (your team left, your opponent right, each with its own on/off button, and an opacity slider), pop-ups for scores, turnovers and gains of 5 yards or more, and a football animation for plays worth 5 points or more. Scores refresh every 5 seconds while games are on, and can be held back by up to 2 minutes, because streams run behind live.

**Linking an ESPN league** fills in both lineups and uses ESPN's own team totals, with players scored live by the league's points (yardage bonuses are not included in the value shown for a single play, only in the totals).

- *Desktop app:* **Link ESPN league** opens ESPN's site in its own window. Sign-in happens on ESPN's page, so the app never sees the password. Once a league page is open, the app reads that league with the same sign-in. The sign-in cookies stay in that window's separate store, in the app data folder that the uninstaller can remove, and are sent only to ESPN.
- *Web app:* public leagues only, by address. It never asks for ESPN credentials or cookies.

**Big plays** worth 5 points or more, and touchdowns, get a full-screen animation, and then the card with who scored and the new score. Try them with the buttons on the Fantasy page. Devices set to reduce motion show only the score card.

In the Windows and Fire TV apps the animations are 3D films in the style of a bowling alley's score screen, with clumsy football players, and each kind of play has its own: passing, receiving, rushing and defensive touchdowns fill the window; interceptions, fumbles, sacks, field goals good and missed, blocked kicks, and catches and runs worth 5 points or more play over the video. Smaller plays that are not gains of yards, such as a sack or a field goal, get one too. Most kinds have two or three, in random order, all shown before any repeats. The Fantasy page has a button to try each. They are in `web/src/films`, drawn with [three.js](https://threejs.org); every character and letter is built in code. PCs that cannot draw 3D with their graphics card get the flat animation instead, and TVs play them as clips (see [Fire TV app](#fire-tv-app)).

**In the Windows app** there is more:

- **Watch a player:** click a player in the lineups, on the Fantasy page or over the video, to open the channel with that game. The app finds it from channel names, the guide, the network and the local station of either city (`server/games.ts`). When it is not sure it asks, and remembers the answer for that game.
- **Multiview** shows up to four games at once, those with the most players of you and your opponent. Each game uses one of the streams your provider allows at the same time, so a smaller plan shows fewer.
- **Match scores to video**, in the player, measures how far a stream runs behind: press the button when the play it names happens on screen. Scores and alerts then wait that long, plus any pause or buffering since. It cannot hold back other apps or your phone.
- **Projected scores** are the points so far plus ESPN's projection for the part of the game still to come. Lineups entered by hand use ESPN's standard full-PPR projections.
- **Defenses:** "vs DAL 30th" beside a player is how Dallas ranks in points allowed to that position. 1st is the hardest to score on (red), 32nd the easiest (green).
- **Team logos** beside the players, and the fantasy teams' own pictures, come from ESPN or wherever a team's picture is kept while the app runs. None are part of this project. ESPN shows uploaded pictures only to people who are signed in, so the apps ask for those with your ESPN sign-in; the web app cannot.
- **Chance to win,** beside the scores, is this app's own estimate (`winOdds` in `shared/fantasy.ts`) from the points so far, the playing time left and ESPN's projections when the league has them. It is not ESPN's number.
- **Red zone alerts** say when a player's team has the ball inside the 20, with a button that switches to the game.

**Without a league,** starters are picked by hand and scored with ESPN's default full-PPR values, listed in `shared/fantasy.ts`. Against ESPN's published points for 61 games, all 1,712 offensive players and kickers matched, and 118 of 122 defenses.

**Sources:** `site.api.espn.com` (live stats) and `lm-api-reads.fantasy.espn.com` (leagues), which ESPN's own pages use. ESPN does not document or guarantee them. If they change, only this feature is affected.

### Chess

**Chess**, beside Fantasy in the menu of both apps, is a game against the computer at 23 strengths, from 100 to 2000 Elo. Drag pieces or click twice (on a TV: arrows and OK, and Back to let go), take moves back, and play either color. A game stays where it was when you go to watch something. The rules and the computer player are in `web/src/chess`, written for this app, and run on the PC without a connection.

The levels are approximate. In matches against Stockfish 16 set to a known rating, those from 1250 up came within about 60 points of their number. The lower ones are spaced by playing them against each other, as Stockfish's ratings start at 1320.

## Provider behaviour assumed

There is no official specification for this API. The player uses only these widely supported actions of `player_api.php`: login (no action), `get_live_categories`, `get_live_streams`, `get_vod_categories`, `get_vod_streams`, `get_vod_info`, `get_series_categories`, `get_series`, `get_series_info`, `get_short_epg` and `get_simple_data_table`. It also assumes:

- Asking for streams without a category returns the full list.
- Media is at `/live/…/{id}.m3u8` or `.ts`, `/movie/…/{id}.{ext}` and `/series/…/{id}.{ext}`. Live prefers HLS and falls back to TS, within the formats the account reports.
- Guide text may be base64 or plain. Entries without Unix timestamps are skipped, because the text times carry no reliable time zone.
- Ids are numeric. Entries with other ids are skipped.

## Limitations

- **No transcoding.** Playback depends on what the browser can decode. MKV or AVI files, HEVC video, and AC-3 or DTS audio often do not play; the player then says the format is unsupported.
- No DRM, catch-up, recording, external subtitles or multi-channel guide grid.
- Subtitles inside a film file show on Fire TV only. Browsers, and so the Windows app, cannot read those; they show the subtitles of HLS streams, and the Windows app can switch the language of either.
- Raw TS playback needs Media Source Extensions, so it is not available in some iPhone browsers. HLS is.
- A sealed media link lasts 12 to 18 hours, and works only in the session of the user it was made for.

## Security

- **App passwords** are hashed with scrypt (N=2^16, r=8, p=2) and a unique salt. Sign-in is limited to 10 tries per 5 minutes per address.
- **Sessions** are random tokens in an `HttpOnly`, `SameSite=Strict` cookie. Only a hash is stored. State-changing requests also need a custom header, which other sites cannot send.
- **Provider logins** are encrypted with AES-256-GCM, bound to the user and account. They are never sent to the browser; the username is shown masked. Changing an account's server address requires entering the login again, so a saved login cannot be redirected elsewhere.
- **Logs** contain route patterns and error codes, never addresses, headers or bodies.
- **Outbound requests** cannot reach private, loopback or link-local addresses. This is checked on the resolved address and on every redirect. `ALLOW_PRIVATE_HOSTS=true` relaxes it for private networks, though link-local stays blocked.
- **Relayed content** is limited to media and image types, and a strict content security policy applies.

What this does not protect against:

- Many providers offer only `http://`. The login then travels unencrypted between this server and the provider. Use `https://` where you can.
- Anyone with both the database and `APP_SECRET` can decrypt the logins. Keep them apart.
- On a desktop PC, malicious software running as your Windows user can read what you can read.

Use this only with subscriptions and content you have the right to access.

## Support the project

The app is free. If you like it, you can leave a tip: [cash.app/$pencerkolb5](https://cash.app/$pencerkolb5). Donations are optional, unlock nothing, and do not pay for any channels or streams.

## Contributing

Bug reports and pull requests are welcome. Before opening one, run `npm run check`. Never post provider addresses, logins or playlists in an issue; use the [mock provider](#try-it-with-the-mock-provider) to show a problem. Changes that add content or providers, or get around payment or copy protection, will not be accepted.

## License

[MIT](LICENSE). Bundled open-source packages keep their own licenses, listed in the app under About.

This project is independent. It is not affiliated with or endorsed by ESPN, the NFL, Xtream Codes or any TV provider, and those names belong to their owners. The fantasy feature reads ESPN feeds that are not documented for public use; check ESPN's terms before relying on it.
