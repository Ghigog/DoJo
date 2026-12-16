# DoJo

DoJo is a browser DJ app that starts as a private trainer for practicing with your own tracks, then grows into a social platform where people DJ in rooms, dance as avatars, and eventually mix live for audiences with tips. Real mixing, social avatar rooms, and shareable streams with tips are combined in no single product today; DoJo aims to do all three.

## Product phases

1. **Phase 1: Private DJ trainer.** Practice with your own tracks, for yourself. No licensing needed.
2. **Phase 2: Social rooms on YouTube.** Rooms, avatars, dancing, and chat, with songs played from each listener's synced YouTube embed (song-to-song, no audio mixing).
3. **Phase 3: Licensed mixing.** DJs mix their own tracks live for audiences, with the app holding webcasting licenses, as a premium mode.

## Phase 1 focus

- **MVP deck features:** two decks loading local audio files, play/pause/cue, tempo slider, crossfader and channel volume, 3-band EQ per deck, waveform display, and beat sync once the MVP feels good.
- **Gamified training modes:** beatmatching by ear, phrase counting, transition replay and scoring, and timed drills, structured as game levels with points, unlocks, and a survival mode.

## Planned tech stack

Phase 1 uses Web Audio, SoundTouchJS, web-audio-beat-detector and a custom canvas waveform. MIDI controllers are still planned.

- Web Audio API for decks, crossfader, and EQ
- SoundTouchJS or Rubber Band (WebAssembly) for tempo change without pitch change
- web-audio-beat-detector or Essentia.js for BPM and beat detection
- wavesurfer.js or a custom canvas for waveforms
- Web MIDI API for hardware controllers

## Visual style

DoJo should feel like a game, not pro DJ software: flat paper-cutout characters on a strict paper-and-ink interface: condensed grotesk type, hard cut-paper shadows and big controls in five flat tool colours. Colourful, urban, a little punk, mostly cute.

## Status

Phase 1 runs in the browser and as a desktop app for Mac and Windows: two decks, mixer, EQ, crossfader, waveforms with 8-bar section marks, BPM and key detection with Sync, headphone cueing, deck FX, and crates from local folders, Koofr and the built-in Samples. The training game is partly built: tricks scored with stars, heat and combos, the coach's calls, Teach me lessons, an auto mix, survival mode, and two-player Co-op and Battle modes.

Not built yet: levels with limited tools, song unlocks, drills, transition and ghost replays, an end-of-mix grade, crowd reactions, the daily challenge, MIDI controllers, and Phases 2 and 3. The full list is in the [design document](docs/design-document.md).

Run it locally: `npm install`, then `npm run dev` (dev server), `npm run build` (output in `dist/`), `npm run preview` (serve the build), `npm test`, `npm run lint`.

## Deploy

**Live at:** https://dojo.52.200.209.60.sslip.io/

DoJo is a static, client-side build with no backend, so deploying means copying `dist/` to the Lightsail box. The box runs [Caddy](https://caddyserver.com), which also serves Formic (`52-200-209-60.sslip.io`) and FUM (`fum.52.200.209.60.sslip.io`). [sslip.io](https://sslip.io) resolves any name ending in the box's IP to that IP, so each app gets its own host name with no DNS setup, and Caddy picks the app by host name and handles HTTPS by itself.

### Deploy (the button)

Go to the repo's **Actions** tab, pick **Deploy** on the left, click **Run workflow**, keep the branch on `main`, and confirm. It installs, runs the tests, builds, and uploads to the box; if the tests fail nothing is uploaded. It only ever runs when you click it: merging never deploys. The run page links to the live site when it's done.

One-time setup: in the repo's **Settings → Secrets and variables → Actions**, add a repository secret named `LIGHTSAIL_SSH_KEY` holding the full contents of the Lightsail default key (`LightsailDefaultKey-us-east-1.pem` from **Account → SSH keys → Default keys**, Virginia us-east-1), including the `BEGIN` and `END` lines. The workflow is [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).

### Deploy (from your computer, the fallback)

You need the DoJo repo cloned, `rsync`, and SSH access to the box as `ubuntu`. For SSH, download the region's default key from the Lightsail console (**Account → SSH keys → Default keys**, Virginia us-east-1) and load it once per login:

```sh
chmod 600 ~/Downloads/LightsailDefaultKey-us-east-1.pem
ssh-add ~/Downloads/LightsailDefaultKey-us-east-1.pem
ssh ubuntu@52.200.209.60 echo ok   # should print ok
```

Then, from the DoJo folder on an up-to-date `main`:

```sh
DOJO_DEPLOY_HOST=52.200.209.60 DOJO_DEPLOY_USER=ubuntu DOJO_DEPLOY_PATH=/var/www/dojo deploy/deploy.sh
```

`deploy/deploy.sh` runs `npm ci` and `npm run build`, then rsyncs `dist/` to the box. Options: `--dry-run` (rsync only prints what it would send), `--skip-build` (reuse the existing `dist/`). Files go up with `--delay-updates`, so visitors never get an `index.html` that points at assets not yet uploaded. Nothing about the host is committed; the three `DOJO_DEPLOY_*` variables are required.

**Roll back:** check out the previous commit and deploy again.

### One-time setup on the box (already done)

Kept for rebuilding the box. Run these in the Lightsail browser terminal (**Connect using SSH**):

```sh
sudo mkdir -p /var/www/dojo && sudo chown ubuntu /var/www/dojo
sudo cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak
# append the contents of deploy/caddy/dojo.caddy to /etc/caddy/Caddyfile, then:
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl reload caddy
```

If `caddy validate` reports an error, restore the backup (`sudo cp /etc/caddy/Caddyfile.bak /etc/caddy/Caddyfile`) before reloading; Formic and FUM keep running either way. The block in [`deploy/caddy/dojo.caddy`](deploy/caddy/dojo.caddy) gzips responses, caches `assets/` (content-hashed) for a year as immutable, serves everything else with `no-cache`, and returns 404 for unknown paths (no client-side routing, so no `index.html` fallback).

### Cloud sources (Koofr)

The browser calls Koofr directly over HTTPS (`https://app.koofr.net`, which allows cross-origin requests with the `Authorization` header). There is no relay on the box, and the app password goes from the DJ's browser straight to Koofr; DoJo's server never sees it. The app carries its own Content-Security-Policy in `index.html` (`connect-src 'self' https://app.koofr.net`), so the Deploy button, which uploads `dist/`, is all it takes to go live: no SSH and no Caddy edit. A new provider is a new adapter, a picker entry and its origin in that CSP.

## YouTube (private, local dev only)

`npm run dev` can load YouTube videos and playlists into the decks, with waveform, EQ, BPM and Sync like any other track. In a deck's crate, press **Stream** and paste a video or playlist link. A video loads straight into the deck; a playlist becomes a crate on both decks right away and shows under 'Your playlists'. A YouTube Mix link (`list=RD…`) becomes a crate of the Mix's first 25 tracks, as YouTube served them when you added it.

- It runs [yt-dlp](https://github.com/yt-dlp/yt-dlp). Nothing to install: if yt-dlp isn't on your PATH, the dev server downloads the official build for your OS (macOS, Windows, Linux x64/arm64) into `.cache/yt-dlp/` on first start, checks it against the release's SHA2-256SUMS, and renews it once a week. On a Mac and Windows x64 that's the unpacked build (`yt-dlp_macos.zip`, `yt-dlp_win.zip`, in `onedir/`), which starts in about a second; the one-file build unpacks itself on every run, which took 15–20 s per run on a Mac (`scripts/yt-dlp-install.ts`). A yt-dlp on your PATH (`brew install yt-dlp` or `pipx install yt-dlp`) wins; keep that one updated yourself (`yt-dlp -U` or `brew upgrade yt-dlp`), since YouTube changes often.
- The dev server runs yt-dlp on your machine (`scripts/youtube-helper.ts`, routes under `/__yt`) and keeps fetched audio in `.cache/youtube/` (gitignored), so a track loads instantly the second time. A playlist crate fetches every track once in the background for its BPM. Delete the folder to clear it.
- If a deck says **YouTube wants a sign-in check**, YouTube is asking your connection to prove it isn't a bot (it can happen after a playlist crate fetches many tracks in a row). Restart the dev server with your browser's YouTube cookies: `DOJO_YOUTUBE_COOKIES=chrome npm run dev` (or `firefox`, `safari`, `brave`, `edge`: the browser where you're signed in to YouTube; on a Mac, Chrome asks once for keychain access, and Safari needs Full Disk Access for your terminal). yt-dlp reads the cookies on your machine; nothing else gets them. After a bot check the helper stops fetching new tracks for 10 minutes (already-fetched tracks still load), so the crate's background reads don't make it worse; restarting the dev server clears that.
- It's on by default in `npm run dev`; `DOJO_YOUTUBE=0 npm run dev` turns it off. It is never in `npm run build`, so the deployed site has no YouTube code or helper. The desktop app runs the same helper (see below).
- Live streams and videos over 15 minutes are left out of crates and refused (no tracks over 15 minutes in any crate). Playlists stop at 300 tracks.
- This downloads audio from YouTube, which YouTube's Terms of Service don't allow. It's for private practice on your own machine only; don't run the helper anywhere other people can reach it.

## Desktop app (Mac and Windows)

The desktop app is the same DoJo in its own window ([Electron](https://www.electronjs.org/)), with the YouTube helper built in, so the crate's **Stream** button works there too. The site offers it to Mac and Windows visitors: hover the DoJo logo for the download (`src/ui/get-app/`; never on touch screens or in the app itself).

- `npm run desktop` builds and opens it here; `npm run desktop:dist` packs an installer for this OS into `release/`.
- How it's put together: `vite build --mode desktop` (flags in `.env.desktop`) builds the page into `dist-desktop/`; `vite.electron.config.ts` bundles `electron/main.ts` into `dist-electron/main.js`. The window loads `dojo://app/` (one fixed origin, so saved settings and the track cache last between runs); `/__yt` is passed to the helper on a private local port that answers only the app. yt-dlp isn't shipped: the app uses one on PATH or fetches the official build into its data folder on first start, like the dev server.
- Releases: **Actions → Desktop app → Run workflow** builds `DoJo-mac.dmg` (one universal app for Apple silicon and Intel) and `DoJo-windows.exe` on GitHub's Mac and Windows runners and publishes them as a new GitHub Release. The site links to `releases/latest/download/…`, so it always gets the newest one. Merging never releases.
- The apps aren't signed (no Apple or Windows certificate). On a Mac, open it once, then **System Settings → Privacy & Security → Open Anyway**. On Windows, if SmartScreen warns, **More info → Run anyway**.

## More

The full design document, including licensing, costs, monetization, and risks, is in [docs/design-document.md](docs/design-document.md).
