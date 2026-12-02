# AGENTS.md

DoJo is a browser DJ trainer built with Vite + TypeScript (strict), no UI framework. The Phase 1 MVP as built today is local-only: it runs entirely in the browser and makes no network requests. That describes the current build, not a permanent rule — per `README.md` and `docs/design-document.md`, Phase 2 adds social rooms with YouTube embeds and Phase 3 adds licensed streaming, so DoJo is expected to grow networked features. Treat "local-only / offline" as a property of today's code to preserve where nothing asks otherwise, not as a product principle a networked feature would violate.

## Where things are

- `README.md` — short product overview: pitch, phases, Phase 1 focus, planned tech stack, visual style, status.
- `docs/` — documentation. Representative file: `docs/design-document.md`, the product and visual design document; follow it for look and feel.
- `.github/workflows/deploy.yml` — manual-only Deploy workflow (`workflow_dispatch`): `npm ci`, test, build, then `deploy/deploy.sh --skip-build` to Lightsail with the `LIGHTSAIL_SSH_KEY` secret. Never add a push or merge trigger.
- `.github/workflows/formic-agent.yml` — the Formic agent workflow. It runs the Formic coding agent on `workflow_dispatch` and pushes work to a `formic-staging/` branch. Installed and replaced by Formic; don't edit by hand.
- `AGENTS.md` — this file. `CLAUDE.md` just imports it (`@AGENTS.md`).

## Conventions

- Commands: `npm install`, `npm run dev` (dev server), `npm run build` (`tsc --noEmit && vite build`, output in `dist/`), `npm test` (Vitest, jsdom), `npm run lint` (ESLint flat config), `deploy/deploy.sh [--dry-run] [--skip-build]` (build and rsync `dist/` to Lightsail; needs `DOJO_DEPLOY_HOST`, `DOJO_DEPLOY_USER`, `DOJO_DEPLOY_PATH`).
- One-screen rule: the page never scrolls (html/body/#app are 100dvh). New features go into the one-screen layout (header, stage columns or a panel), never into rows below the stage; panels shrink with dvh clamps and height media queries.
- Components are plain functions `createX(options) => { el: HTMLElement, ...methods }`. No UI framework.
- Use tokens from `src/styles/tokens.css` only; no raw hex outside it. Fonts are self-hosted (`@fontsource-variable/archivo`, `@fontsource/space-mono`, imported once via `src/styles/fonts.ts`); the Phase 1 app makes no network requests (see the note at the top — later phases will).
- Each component previews on its own Vite dev page, `src/ui/<name>/demo.html`, served by `npm run dev` at `/src/ui/<name>/demo.html`.
- All runtime dependencies (`soundtouchjs`, `web-audio-beat-detector` and the two font packages) are already installed; waveforms are a custom canvas.
- `src/` — app code. `src/styles/tokens.css` holds the design tokens; `src/styles/global.css` the base styles, `.panel` card and `.panel-bar` header band; `src/styles/fonts.ts` the font imports; `src/main.ts` the entry.
- When you add a main directory (e.g. `src/`, `tests/`), add it here with one representative file or function.
- `src/ui/` — components, one folder each. `src/ui/waveform/waveform.ts` is `createWaveform({ label, onSeek })` (canvas waveform, role=slider); `peaks.ts` is the pure `computePeaks`.
- `src/audio/` — Web Audio code. `src/audio/deck/deck.ts` is `createDeckPlayer(ctx, output)` (decode, play, pause, cue, seek, tempo via soundtouchjs); `cue.ts` is the pure cue state machine. `src/audio/mixer/mixer.ts` is `createMixer(ctx)` (per-deck 3-band EQ, volume, crossfader, master level); `context.ts` holds the shared AudioContext.
- `src/ui/controls/` — paper-and-ink controls kit. `createButton`, `createSlider` (optional `ticks`), `createKnob` from `index.ts` (import it once for `controls.css`). `src/ui/ui-sounds.ts` has `playBlip` and the persisted mute.
- `src/ui/mixer/` — `createMixerPanel({ mixer })` in `mixer-panel.ts`: one panel with per-deck volume faders, 3-band EQ knobs and the crossfader.
- `src/ui/deck/` — `createDeck({ id, player })` in `deck.ts`: deck panel (drop/pick a file, waveform, play/cue, tempo slider + Reset) driven by a `DeckPlayer`.
- `src/ui/character/` — `createCharacter({ getLevel, isPlaying })` in `character.ts`: decorative paper-cutout SVG that bobs to the level; `pose.ts` is the pure `poseForLevel` / `reducedPose`.
- `src/app/` — page composition. `src/app/app.ts` is `createApp(root)`: header (brand, the coach character, 'UI sounds' toggle) above the stage of two decks and the mixer panel; `unlock.ts` is `unlockOnFirstGesture`. Layout lives in `src/styles/layout.css` (desktop deck A | mixer | deck B; stacked on phones).
- `src/audio/beat/` — `beat.ts`: `analyseBpm(buffer)` (web-audio-beat-detector `guess`) and the pure `syncTempoPercent(ownBpm, otherBpm, otherTempoPercent)` (±8%). Decks show BPM and a Sync button via `deck.setPeer(otherDeck)`.
- `deploy/` — static deploy to Lightsail. `deploy/deploy.sh` builds and rsyncs `dist/`; `deploy/caddy/dojo.caddy` is the site block for the box's Caddyfile (HTTPS, caching, 404 not SPA fallback); live at https://dojo.52.200.209.60.sslip.io/. See README 'Deploy'.
- `src/ui/disc/` — `createDisc({ label, onScratch, onScratchEnd })` in `disc.ts`: paper-cutout record that turns with `setPosition` and scratches on wheel; `angle.ts` is the pure `angleFor` / `secondsForNotches` (1 rev = 1.8s, 1 notch = 0.15s).
- `src/ui/shortcut-sheet/` — `createShortcutSheet({ rows })` in `shortcut-sheet.ts`: modal printed-card list of keyboard shortcuts (`open`/`close`/`toggle`/`isOpen`); Esc and Close only, the `?` key is wired elsewhere.
- `src/app/shortcuts.ts` — pure `resolveShortcut(event)` → action, the `SHORTCUTS` rows, and `createShortcuts({ decks, crossfader, sheet })` (active deck, cue/play/sync, crossfader sweep, nudge, `?` sheet); `createApp` installs it.
- `src/cloud/` — music sources. `src/cloud/source.ts` is the `MusicSource` port (`SourceError`, descriptor); `koofr/koofr.ts` is `createKoofrClient` / `createKoofrSource`; `listing.ts` the pure `buildListing` / `formatSize`; `credentials.ts` the session/local credential store. Cloud sources are called directly from the browser (no relay); the Content-Security-Policy in `index.html` allows each provider's origin (`https://app.koofr.net`). `createApp` builds the source registry (Koofr live; Google Drive, Dropbox, OneDrive 'coming soon').
- `src/ui/source/` — `createSourceSheet({ sources, store, onPick })` in `source-sheet.ts`: modal picker, connect and browse sheet (`open(deckId)`/`close`); a pick goes to that deck's `loadRemote(name, download, sourceName)`, shown on the deck as 'From cloud'.
- `src/library/` — the crate's library model, pure and UI-free. `albums.ts` is `groupAlbums(tracks, crateName)` (albums from tags, else sub-folder 'Folder' cards); `cover.ts` is `generatedCover(seed)` (paper-cutout cover as token names); `tags/tags.ts` is `readTags(read, size)`, a minimal ID3v2/ID3v1, FLAC, Ogg Vorbis/Opus and MP4 tag reader over a `RangeReader` (`blobReader(file)` reads only the slices it needs).
