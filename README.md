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

Phase 1 uses Web Audio, SoundTouchJS and a custom canvas waveform. Beat detection and MIDI are still planned.

- Web Audio API for decks, crossfader, and EQ
- SoundTouchJS or Rubber Band (WebAssembly) for tempo change without pitch change
- web-audio-beat-detector or Essentia.js for BPM and beat detection
- wavesurfer.js or a custom canvas for waveforms
- Web MIDI API for hardware controllers

## Visual style

DoJo should feel like a game, not pro DJ software: flat paper-cutout characters on a strict paper-and-ink interface: condensed grotesk type, hard cut-paper shadows and big controls in five flat tool colours. Colourful, urban, a little punk, mostly cute.

## Status

The Phase 1 MVP runs in the browser: two decks, mixer, EQ, crossfader, waveforms, the character and BPM detection with Sync. Training modes and later phases are not built yet.

Run it locally: `npm install`, then `npm run dev` (dev server), `npm run build` (output in `dist/`), `npm run preview` (serve the build), `npm test`, `npm run lint`.

## Deploy

DoJo is a static, client-side build with no backend, so deploying means copying `dist/` to the Lightsail box, where the existing nginx serves it.

**Prerequisites:** SSH access to the box, `rsync` on both machines, and nginx on the box.

**Environment variables** (nothing is committed):

- `DOJO_DEPLOY_HOST`: the Lightsail host name or IP.
- `DOJO_DEPLOY_USER`: the SSH user.
- `DOJO_DEPLOY_PATH`: the remote web root, e.g. `/var/www/dojo` (it must match `root` in the nginx snippet and be writable by that user).

**Deploy in one command:**

```sh
deploy/deploy.sh            # npm ci, npm run build, rsync dist/ to the box
deploy/deploy.sh --dry-run  # same build, but rsync only prints what it would send
deploy/deploy.sh --skip-build  # reuse the existing dist/
```

Files are uploaded with `--delay-updates`, so visitors never see an `index.html` that points at assets not yet uploaded.

DoJo shares the Lightsail box with Formic (`52-200-209-60.sslip.io`) and FUM (`fum.52.200.209.60.sslip.io`). [sslip.io](https://sslip.io) resolves any name ending in the box's IP to that IP, so each app gets its own host name with no DNS setup, and nginx picks the app by `server_name`.

**One-time setup on the box:**

```sh
sudo mkdir -p /var/www/dojo && sudo chown "$USER" /var/www/dojo
sudo cp deploy/nginx/dojo.conf /etc/nginx/sites-available/dojo
sudo ln -s /etc/nginx/sites-available/dojo /etc/nginx/sites-enabled/dojo
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d dojo.52.200.209.60.sslip.io   # HTTPS, as for Formic and FUM
```

Then deploy from your machine with `DOJO_DEPLOY_HOST=52.200.209.60`, `DOJO_DEPLOY_PATH=/var/www/dojo` and your SSH user (`ubuntu` on a default Lightsail Ubuntu image).

The snippet maps `.wasm` to `application/wasm` and `.mjs` to `text/javascript`, caches `assets/` (content-hashed) for a year as immutable, serves `index.html` with `no-cache`, gzips js/css/svg/wasm, and returns 404 for unknown paths (the app has no client-side routing, so there is no `index.html` fallback).

**Roll back:** check out the previous commit and run `deploy/deploy.sh` again.

**Served at:** https://dojo.52.200.209.60.sslip.io/

## More

The full design document, including licensing, costs, monetization, and risks, is in [docs/design-document.md](docs/design-document.md).
