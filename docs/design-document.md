# Social DJ App: Design Document

Nov 2, 2026 · @Dylan Growcoot

## Overview

A web DJ app that starts as a private practice tool and grows into a social platform where people DJ live rooms, dance as avatars, and stream sets for tips.

The core idea combines three things no single product does today: real mixing, social rooms with dancing avatars, and shareable streams with tips. The build starts small and personal, then adds the social layer, then licensed mixing for audiences.

## Market landscape

Each piece exists somewhere, but nobody combines real mixing, social avatar rooms, and streaming with tips.

| Product | What it does | Gap |
| --- | --- | --- |
| Turntable.fm | Social rooms, avatars, take-turns song picking | No real mixing; original shut down 2014, revived since |
| Plug.dj | Social rooms with synced YouTube embeds | No mixing; couldn't cover its costs |
| djay, rekordbox | Real mixing with licensed streaming catalogs | Not social |
| Mixcloud Live | Licensed DJ live streams with tips | No rooms or avatars |
| Twitch DJ program | Streaming DJ sets with tips | Bring your own setup; no rooms |
| YouDJ and similar | Browser DJing | Few good options; no training focus |

Lesson from Plug.dj: a passionate community is not enough without a business model that covers costs from day one.

## Product phases

The app grows in three phases, each one legal at its own scale and each unlocking the next.

1. **Phase 1: Private DJ trainer.** A web app for practicing with your own tracks, for yourself. No licensing needed.
   - Gate to next phase: mixing feels good, training modes are fun to use.
2. **Phase 2: Social rooms on YouTube.** Rooms, avatars, dancing, and chat. Everyone plays songs from their own synced YouTube embed, like Plug.dj. Free and legal, but song-to-song only, no audio mixing.
   - Gate to next phase: an active community and revenue from cosmetics and tips that can cover license minimums.
3. **Phase 3: Licensed mixing.** DJs mix their own owned tracks live for audiences, with the app holding webcasting licenses like a venue. Offered as a premium mode.

## Phase 1: DJ trainer web app

The first build is a browser DJ app focused on training, since most DJ apps are just tools and good web options are rare.

### MVP

- [x] Two decks loading local audio files
- [x] Play, pause, and cue
- [x] Tempo slider
- [x] Crossfader and channel volume
- [x] 3-band EQ per deck
- [x] Waveform display
- [x] Beat sync (after MVP feels good)

### Training modes (the differentiator)

Status (Dec 2026): phrase counting is built (red 8-bar section marks on the waveforms). Beatmatching by ear is partly built: the Marsta! trick scores a match made by hand, but BPM and Sync aren't hidden yet. Transition replay and drills aren't built.

- **Beatmatching by ear:** BPM and sync hidden; the app scores how close you got.
- **Phrase counting:** overlays marking 8, 16, and 32 bar sections so you learn when to mix.
- **Transition replay and scoring:** like a rhythm game for DJing.
- **Drills:** timed challenges, such as matching two tracks in under 30 seconds.

### Tech stack

| Need | Tool |
| --- | --- |
| Decks, crossfader, EQ | Web Audio API (built-in filters) |
| Tempo change without pitch change | SoundTouchJS or Rubber Band (WebAssembly) |
| BPM and beat detection | web-audio-beat-detector or Essentia.js |
| Waveforms | wavesurfer.js or custom canvas |
| Hardware controllers | Web MIDI API |

## Visual style

The app should feel like a game, not pro DJ software: colorful 2D paper cutouts on a clean, strict paper-and-ink interface. Colorful, urban, a little punk, but mostly cute.

- **Characters and world:** flat 2D cutout look, like characters made of paper, inspired by the papercut feel of rhythm games such as PaRappa the Rapper. All characters and art are original.
- **Interface:** print and poster design, after the Russian constructivist and Swiss schools. Paper ground, ink lines, hard cut-paper shadows, square cards, condensed grotesk type, mono numbers, one flat colour per tool. Stickers and halftone carry the street energy.
- **Clarity first:** controls are big, clearly separated, and color-coded so each tool is easy to spot at a glance.
- **Fun in the details:** bouncy animations, characters reacting to the music, optional playful sounds on button presses, off by default and switched on from the header.
- **Two layers:** the cutout characters bring personality; the paper-and-ink interface keeps controls clean and readable.

## Gamified training

Training is structured as game levels: each challenge asks you to mix one song into another using specific tools, and later levels add more tools.

### Core loop

1. **Levels:** mix song A into song B using the tools the level allows.
2. **Tool progression:** early levels use crossfader and volume only; later levels add tempo, EQ, cueing, then effects.
3. **Points:** earned for using tools well and in specific combos, such as a bass swap with EQ timed to a phrase.
4. **Unlocks:** points unlock more songs.
5. **Survival mode:** keep mixing unlocked songs back to back without a bad transition for as long as you can.

### Additional ideas

Status (Dec 2026): built so far are points and tricks with star ratings (1 to 3 stars each), the coach (Teach me lessons and calls during free play), combos, a heat meter that works as the live rating meter, and survival mode (a points goal that keeps rising; under half of it for five minutes ends the set), two-player Co-op (each DJ picks the other's next track and mixes into it; a Nasty costs one of three lives) and Battle (each DJ mixes their own track into the other's, back to back, judged by a crowd's yays and boos; five boos and you leave the dancefloor; a whistle and air horn fire from big tricks and heat; in an online room, real listeners' yays and boos and a random online opponent wait for Phase 2). Not built yet: levels with limited tools, song unlocks, an end-of-mix grade, crowd reactions, the daily challenge, and ghost replays. Free play keeps scoring on (a deliberate change from the sandbox idea).

- **Star ratings:** 1 to 3 stars per level, so players replay for a better score.
- **Live rating meter:** a meter that rises and falls during the mix, rhythm-game style, with a clear grade at the end.
- **Crowd reactions:** a cutout crowd that dances harder for good mixes and drifts away during trainwrecks. This previews the Phase 2 avatar rooms.
- **Coach character:** an original mascot who introduces each tool and gives tips.
- **Combos:** chaining clean transitions builds a multiplier.
- **Daily challenge:** one shared level per day with a leaderboard.
- **Ghost replays:** race your own best transition, shown as a faint replay.
- **Free play:** a sandbox with every unlocked tool and song, no scoring.

### Song library for levels

Status (Dec 2026): DoJo ships six original sample tracks (the Samples crate), made by `scripts/samples/make_samples.py`.

Songs bundled with the game must be royalty-free, Creative Commons with commercial use allowed, or commissioned. Unlocking a song only unlocks it inside the game, which keeps Phase 1 license-free. Free play can also load the player's own files.

## Phase 2: Social rooms and streaming

The social room is the real differentiator: people join, chat, and dance as little avatars while a DJ plays.

- **Rooms:** anyone can create one; open rooms and invite-only rooms (invite-only is a privacy and vibe feature, not a legal strategy).
- **Avatars:** customizable characters that dance to the music.
- **Playback:** each listener plays songs from their own synced YouTube embed, so YouTube streams to each person directly.
- **Genre playlists:** playlists generated by genre.
- **Shareable links:** DJs share a room link so anyone can tune in.
- **Tips:** listeners tip DJs inside the app.

Streams stay inside the app rather than going out to Twitch, since outside platforms don't cover the music.

## Licensing strategy

The chosen model: DJs bring tracks they own, and the app holds the webcasting licenses, the same way a club pays blanket licenses for the DJs it hosts.

### Conclusions reached

| Approach considered | Verdict |
| --- | --- |
| Mixing YouTube Music audio | Not allowed. No public API; terms forbid altering, rebroadcasting, or monetizing tracks. |
| App streams the audio instead of playing it | Not a loophole. Streaming to listeners is itself a public performance. |
| DJs play tracks they own | Solves the audio source, but ownership covers personal listening only. |
| Invite-only rooms count as private | No. Public means beyond family and close friends; links, strangers, and tips make it public (Aereo case). |
| Stay unlicensed until big enough | No legal size cutoff; DMCA takedowns and per-song damages make it risky. |
| **Owned tracks + app holds licenses** | **Chosen.** Legal, keeps open rooms, links, streams, and tips. |
| Synced YouTube embeds per listener | Legal and free for Phase 2, but no audio mixing. |

### Licenses needed for Phase 3

- **SoundExchange** statutory webcasting license (sound recordings)
- **ASCAP, BMI, SESAC, GMR** (songwriters and compositions)
- Statutory license has non-interactive rules, such as limits on consecutive songs by one artist; needs mapping to DJ sets.

Not legal advice; confirm with a music licensing attorney before launching anything with money involved.

## Costs

Licensing costs about $0.04 per listener-hour, plus a few thousand dollars a year in minimums. Phases 1 and 2 have no licensing cost.

- **SoundExchange:** $0.0025 per performance for free streams in 2026 (interim rate; final rate pending), with a $1,000 annual minimum per station. A performance is one song heard by one listener. ([SoundExchange 2026 memo](https://www.soundexchange.com/wp-content/uploads/2025/12/2026-Commercial-Webcaster-Memo.pdf))
- **Songwriter groups:** usually a small percentage of revenue with modest annual minimums; estimated a few thousand dollars a year early on (approximate).

### Estimated monthly cost (about 17 songs per hour, 2 hours per listener per day)

| Listeners | Monthly cost |
| --- | --- |
| 100 | \~$250 |
| 1,000 | \~$2,500 |
| 10,000 | \~$25,000 |

## Monetization

Revenue starts in Phase 2 so the community can fund licensing before Phase 3 turns on. If an average listener tips about $1 a month, licensing is covered with room to spare.

| Stream | How it works | Starts |
| --- | --- | --- |
| Tip split | Platform takes 15 to 30% of tips to DJs | Phase 2 |
| Avatar cosmetics | Outfits, dance moves, accessories for the dancing avatars | Phase 2 |
| Subscription | Perks like custom avatars, room themes, bigger rooms | Phase 2 |
| Premium licensed mixing | Real live mixing for audiences as a paid mode | Phase 3 |

Avatar cosmetics could be the strongest earner, since the dancing avatars are the app's unique piece.

## Risks and open questions

- **Business model:** Plug.dj shows a loved product can still fail if revenue doesn't cover costs.
- **YouTube terms:** synced embeds must stay within YouTube's API rules; no audio changes.
- **Non-interactive rules:** how the statutory license's limits apply to live DJ sets is unclear.
- **Final 2026 rates:** SoundExchange commercial webcaster rates were still pending.
- **Tips and money:** may bring extra rules; needs attorney review.
- **Track sourcing for Phase 3:** owned uploads vs. a partner catalog like Beatport is undecided.

## Next steps

- [x] Build the Phase 1 MVP: two decks, tempo, crossfader, EQ, waveforms
- [x] Add beat sync
- [ ] Design the first three levels and source royalty-free songs for them
- [ ] Talk to a music licensing attorney before Phase 3
