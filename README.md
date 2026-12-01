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

DoJo should feel like a game, not pro DJ software: flat, colorful paper-cutout characters on a clean, glossy, glassy Frutiger Aero interface with big, color-coded controls.

## Status

The Phase 1 MVP runs in the browser: two decks, mixer, EQ, crossfader, waveforms and the character. Run `npm install` then `npm run dev`. Beat sync, training modes and later phases are not built yet.

## More

The full design document, including licensing, costs, monetization, and risks, is in [docs/design-document.md](docs/design-document.md).
