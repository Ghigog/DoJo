# DESIGN.md: how DoJo looks and feels

Every agent follows this when building anything a person sees. Source of truth for the mood is the product's design document, [docs/design-document.md](docs/design-document.md) ("Visual style" and "Gamified training"). The tokens are defined in code in [src/styles/tokens.css](src/styles/tokens.css) (CSS custom properties); that file is the source of the values, and the tables below describe the intent. Where code and this file differ, this file wins until the person says otherwise.

## The feeling

DoJo feels like a game, not pro DJ software, and not a toy: colourful, urban, a little punk, mostly cute. Think a street poster designed by a constructivist: paper ground, ink lines, flat colour, condensed type, and a paper-cutout coach who brings the warmth. The approved reference is the "DoJo UI Revamp" design canvas (https://claude.ai/artifact/F6xvrGr4m1rsLJpxSXSvwG).

### Principles

1. **Structure is ink; personality is cutouts.**
   Everything you touch sits on square paper cards with a 3 px ink border and a hard offset shadow (no blur, no gloss, no gradient washes). Characters, stickers and halftone are the only playful layer, and they never carry a control.
   *Example:* the coach stands beside the tip bubble under the decks, never inside a panel.
2. **One colour, one tool.**
   Crossfader red, volume yellow, tempo blue, EQ pink, cue/transport green, FX violet. Each tool owns its colour everywhere it appears; decks and chrome stay ink and paper. Brand red (the crossfader hue) also marks identity only: the wordmark, the deck letters and the playhead. Hit targets are at least 44 px.
3. **Controls never tilt.**
   Faders, knobs and buttons are straight and calm. Stickers, grades and the coach may rotate a few degrees.
4. **Numbers are mono.**
   BPM, time, tempo and scores use the mono face so readouts never jitter.
5. **The game always tells you how you're doing.**
   Training is levels, points, 1 to 3 stars, combos and a live rating meter that rises and falls during the mix, ending with a clear grade. Show score and state in the interface at all times; never hide it behind a menu. Exception: modes that hide information on purpose (beatmatching by ear hides BPM and sync) hide it completely and reveal it at the score.
6. **Original and welcoming.**
   All characters and art are original, inspired by the papercut feel of rhythm games like PaRappa the Rapper, never copied from them. A beginner should feel invited, not graded.

## Voice and tone

- Friendly, encouraging, short. Talk like the coach mascot: second person, active, one idea per sentence.
- Name tools as DJs do (crossfader, cue, EQ, tempo, phrase, bass swap); explain once, in the coach's tip, then use the plain word.
- Celebrate effort, be specific about misses: "Bass swap was 1 beat early. Try again!", not "Failed".
- Errors blame the situation, never the person, and say what to do next.
- No jargon walls, no sarcasm, no exclamation marks in errors. At most one exclamation mark per message.
- Use these words consistently: **level**, **star**, **combo**, **free play**, **survival mode**, **deck**, **track** (not "song" in mixing UI; "song" only for the library and unlocks).

## Colour tokens (values live in `src/styles/tokens.css`)

Names are the contract; hex values are the starting palette. Use tokens only, never raw hex in components.

| Token | Value | Use |
| --- | --- | --- |
| `--color-ground` | `#F1ECE2` | Page background (newsprint paper) |
| `--color-card` | `#FFFDF8` | Panels, bubbles, ghost buttons |
| `--color-ink` | `#111111` | Text, borders, rules, shadows, panel bars |
| `--color-ink-soft` | `#5A5550` | Secondary text on paper |
| `--color-on-ink` / `--color-on-ink-soft` | `#FFFDF8` / `#CFC8BC` | Text on the ink panel bars |
| `--color-tool-crossfader` | `#FF3B1F` | Crossfader; also `--color-brand` (wordmark, deck letters, playhead) |
| `--color-tool-volume` | `#FFD000` | Channel volume, UI sounds |
| `--color-tool-tempo` | `#2340FF` | Tempo slider and chip; focus ring |
| `--color-tool-eq` | `#FF5CA8` | All three EQ knobs (`-low`, `-mid`, `-high` alias it; the label says which) |
| `--color-tool-cue` | `#00B86B` | Play, pause, cue, cue marker |
| `--color-tool-fx` | `#7A3CFF` | The deck FX pad: XY pad, effect buttons, Wet, Bypass |
| `--color-on-*` | ink, or card on tempo blue and FX violet | Text and stripes on a tool colour; each pair passes 4.5:1 |
| `--color-good` / `--color-warn` / `--color-bad` / `--color-star` | `#00B86B` / `#FFD000` / `#C21807` / `#FFD000` | Status; `--color-bad` is dark enough for error text on paper |
| `--halftone` | | Decoration only |

Characters use the same flat tool hues plus card white, outlined in ink. Never rely on colour alone: pair it with an icon or label for state.

## Type

- Two families, no more. Display and UI: Archivo (variable, self-hosted) via `--font-display` / `--font-body`. Numbers: Space Mono via `--font-mono`.
- Headings are uppercase, weight 900, condensed with `font-stretch: var(--stretch-display)` (62%); track names and buttons use `--stretch-title` (75%). Labels are 13 px, weight 800, uppercase, `--tracking-label`.
- Scale (`--text-*`): 12, 13, 16, 18, 24, 28, 40, 88 px. Body 16 to 18, labels 13, track titles 24, BPM 28, deck letters 40 to 60, wordmark 88.
- Line height 1.35 body, 0.9 display.

## Spacing, lines and shadows

- 8 px grid with a 4 px half-step; spacing tokens `--space-1..8` = 4, 8, 12, 16, 24, 32, 48, 64 px.
- Lines: `--line-thin` 2 px (inner borders, ticks), `--line` 3 px (cards, buttons, knobs), `--line-rule` 4 px (header rule, tracks).
- Corners are square. Only things that turn or press like a pad are round (`--radius-full`): knobs and the play button.
- Shadows are hard offsets: `--shadow-sm` 3 px (caps, bubbles), `--shadow-md` 5 px (buttons, tip), `--shadow-lg` 8 px (panels).
- Panels: a `.panel` card with a `.panel-bar` (ink band) on top holding the title; content padding `--space-5`.
- Layout: deck A | mixer | deck B on desktop (1100 px and up), decks side by side with the mixer under them on tablets, all stacked on phones; the coach and tip sit under the stage. Keep controls clear of the device's edge and gesture bars (respect `env(safe-area-inset-*)`, at least 16 px from the bottom edge); never put a fader on a screen edge that triggers back or home swipes.

## Motion and sound

- Tokens: `--motion-fast` 120 ms (press), `--motion-base` 240 ms (panels, state changes), `--motion-slow` 480 ms (celebrations). Bounce easing `--ease-bounce: cubic-bezier(0.34, 1.56, 0.64, 1)`; standard `--ease-out: cubic-bezier(0.2, 0.8, 0.2, 1)`.
- Presses push the block into its shadow (3 px down and right) then spring back. Stars pop in one at a time. Characters bob on the beat, locked to the track's BPM.
- Audio-reactive motion must never lag a fader: the control itself follows the finger or mouse 1:1, with no easing.
- `prefers-reduced-motion`: drop bounce, keep fades of `--motion-fast`, keep characters static or on a slow two-frame sway.
- Sound: short, playful, musical UI sounds (soft pops, bubbly blips, tuned to a key that fits the music) on presses and rewards, at low volume, always well below the track. They must never mask the mix. A mute-UI-sounds setting is required, and the sounds never play in training modes where they would give away the answer.

## Components and their states

Every component defines all of these; a component missing one is not done.

- **Button / pad:** rest, hover (lifts 1 px, bigger shadow), pressed (pushed into its shadow), focus (3 px `--color-tool-tempo` ring, 3 px offset), disabled (40% opacity, no shadow, `not-allowed` cursor, still readable). Ghost variant: card fill, ink text.
- **Deck:** empty ("Drop a track here", a dashed ink outline and an arrow, and one Browse button that opens the crate; see "Track picker: the crate"), loading (marching-stripe skeleton plus "Reading your track…"), ready, playing, error ("Couldn't read that file. Try an MP3, WAV or OGG.").
- **Fader, knob, slider:** rest, dragging (thumb grows 1.1x, value bubble), disabled when the level doesn't allow the tool (locked padlock icon, and the coach explains when it unlocks).
- **Waveform:** loading skeleton, empty flat line, played portion in ink and the rest faint, brand-red playhead, green cue flag, beat and phrase markers (8, 16, 32 bars) as thin lines.
- **Rating meter and grade:** idle, live, final (grade letter plus 1 to 3 stars).
- **Lists (library, leaderboard):** loading skeleton rows, empty ("No songs unlocked yet. Win a level to unlock one."), error with a retry button.
- **Toasts and coach tips:** appear in `--motion-base`, auto-dismiss after 5 s unless they hold an error, which stays until dismissed.
- Touch and mouse: every hover effect has a touch equivalent via pressed state; no feature is hover-only.
- Accessibility: contrast at least 4.5:1, visible focus, full keyboard operation of decks, labels on every icon-only control.

## Tricks and heat

Free play scores transitions as tricks, after Dylan's "DoJo tricks: transition scoring design" and its prototype. Scoring is always on.

- **Board (header):** SET SCORE in mono, a paper heat card (ink band "HEAT 40 / 100", an ink bar split into four tiers) and a round sticker tilted 8° with the multiplier and tier ("×1.5 WARM"). Tier colours borrow tool hues (`--color-heat-cold` ink-soft, `-warm` volume yellow, `-hot` EQ pink, `-fire` crossfader red), so the sticker always names the tier. On fire adds halftone to the bar and a flickering flame on the sticker.
- **Trick cards:** paper cards over the top of the stage, tilted −2° / 1.5°, with an 8 px stripe in the colour of the tool the trick is mostly about (Swop! EQ pink, Marsta! tempo blue, Backwud! ink…), the icon on the left, a kind label (TRICK, LOWS/MIDS/HIGHS, NAMED COMBO), the name, mono points, "again · half" on repeats, and modifiers as yellow tags ("PENG! +50%"). Named combos have a yellow stripe. At most four show; they never take a pointer.
- **Running total:** an ink strip with a red shadow, "sum × combo COMBO × heat HEAT", and NOT BANKED YET while the line is open.
- **Land:** a green LANDED stamp with the payout and the heat gained. **Bail:** a paper card with a red shadow, the bail's icon and name in red, its plain term, the coach's fix and what it cost. Both fade (2.2 s, 4 s).
- **Coach:** cheer on a landed line, celebrate on reaching On fire, hmm on a bail; back to neutral after 2.5 s.
- Reduced motion drops the pop, stamp and flame animations for `--motion-fast` fades.

## Track picker: the crate

Choosing the next track is the heart of the flow, so it is fast, visual and tactile: you flick through albums like a deck of cards and pull one out. Approved design: the "Screens" row of the "DoJo UI Revamp" canvas (https://claude.ai/artifact/F6xvrGr4m1rsLJpxSXSvwG), artboards "Trainer · albums for deck A / B" and the interactive "Crate · thumb through, pull out a tape" part.

- **Where it opens:** a deck's Browse button pops the crate up in the bottom-left corner for deck A and the bottom-right corner for deck B, straight over the trainer. No modal, panel or backdrop colour: just the cards. The other deck, the mixer and the header stay visible. A click outside the crate or Esc closes it. Dropping a file on a deck still loads it directly.
- **Crates:** a crate is a folder of tracks, local or cloud (Koofr today), grouped into albums by tags, or by sub-folder when there are no tags. An untagged "Artist/Album" folder takes the parent folder as its artist; a top-level folder shows as a plain "Folder" card. A leading number in an untagged file name ("01 - Night Bus") becomes the track order, not part of the title. Crates are shared by both decks.
- **Buttons:** three ghost buttons under the crate, each with one crate of its own: **Local** (a folder from this device), **Cloud** (a folder from the cloud source chosen for it, Koofr today) and **Stream** (a playlist from the stream source chosen for it, YouTube in the local dev build only; no Stream button where there is none). A press turns this deck's crate to that button's crate; the button showing now is cue green. With nothing set yet, Local and Cloud pick a folder and Stream opens its card. Right-click (long-press on touch) a button for a small printed card (paper, ink border, hard shadow): the source choice when there is more than one, the button's current crate with a Remove button, then 'Choose a folder…' (Local, Cloud) or a one-line link field with a Set button (Stream). A new folder or link replaces the old one; nothing is kept as a list. Remove takes two presses (the first reads "Remove?" and tints the row, and disarms after about 3 s or on Esc). The 'Genres' paper tag is behind a feature flag for now.
- **Playlists:** pasting a playlist link under Stream makes it a crate straight away (named by the playlist's title) and the deck's crate opens on it; the other deck has it too, and Stream lists it under 'Your playlists'.
- **Album cards:** 220 × 300 px sleeves standing in a stack, packed 12 px apart in depth and seen from above and in front (CSS 3D, perspective from above). The stack curves gently: it bends toward the right on deck B and is mirrored on deck A. Each card's top edge is an 8 px stripe in the cover's colour with a paper label: artist (13 px label style), BPM range chip, album title (`--stretch-title`). Real cover art from the files' tags; a generated paper-cutout cover (flat tool colours, ink outline) when there is none.
- **Albums, artist by artist:** one stack of every album from every crate (no artist level to open first). Artists run A–Z, then the 'Various artists', 'Unknown artist' and 'Folder' buckets, and each artist's albums sit together. The first album of each artist carries a die-cut tab on its top edge with the artist's name in `--stretch-title`, like a record-shop divider (tabs step across the card; the buckets' tabs are hatched).
- **Stepping back:** click the pulled album (or the crate behind it) again to put it back and flick on; Esc does the same, and a second Esc closes. A click outside puts a pulled album back; with none pulled it closes.
- **Thumbing through:** the pointer's height over the crate picks the card "under the thumb", but only while the pointer is over the crate (the cards, from just above their tops down to their bottom edge). Higher means further back. A click anywhere on the crate pulls out the card that is showing, wherever the pointer is; nothing waits for the pointer to rest. Moving off the crate through a side keeps the card showing; leaving through the top or bottom lands on the back or front card, so a fast sweep reaches the end. A click outside the crate closes it. The cards in front of it fold forward from their bottom edge (rotateX 44° growing to 60° for the front-most), and the card itself flexes slightly (−5°), showing its label and the top of its cover. Mouse wheel and arrow keys step one card. Cards spring with `--ease-bounce` in about 260 ms; the cards follow the pointer immediately, never with a lag.
- **Pulling one out:** a click (or Enter) lifts the sleeve up out of the crate, larger and tilted 3° like a card held in the hand, with a hard 10 px shadow. The crate drops back (moves down and scales to 0.86). A round yellow sticker spins onto the sleeve with the track count and BPM range. Timing: the sleeve takes about 320 ms; tapes start 140 ms after the click.
- **Tapes:** the tracks slide out from behind the sleeve as cassettes (230 × 146 px). Each has a shell, a paper label (track number, title, BPM chip, a colour stripe, "Side A · length"), a window with two reels and the bottom tab. They stack like cards, 48 px apart with a slight tilt, beside the sleeve, toward the centre of the screen. The pointer's height over the stack raises the nearest tape 40 px so its whole label shows. Tapes never jump to the front, so moving to the next one is never blocked. Wheel and ↑/↓ step; click or Enter loads it into the deck; a green toast confirms ("Night Shift → deck A") and the tapes slide back into the sleeve, which drops back into the crate. A click outside or Esc puts the album back.
- **BPM chips** compare with the other deck: MATCH in cue green (within 1 BPM); the tempo change needed, e.g. "+1.6%", in tempo blue when the ±20% tempo slider can reach it; OUT (of range) on paper; "READING…" while BPM is still being found. Album chips turn tempo blue when any of the range fits.
- **Data it needs:** artist, album, title and cover from the files' tags; BPM worked out ahead of time (in the background, after a crate is added) and stored locally so the browser can show it before a track is loaded.
- **Reduced motion:** no bounce, no fold animation; cards and tapes change state with a `--motion-fast` fade; the pulled sleeve appears without lifting.
- **Colour exception:** covers, generated covers and tape shells are album art, not controls, so they may use any tool colour. The UI around them keeps one colour per tool.

## Do and don't

| Do | Don't |
| --- | --- |
| Square paper cards, ink borders, hard offset shadows | Glass, blur, gloss, gradient washes, soft drop shadows |
| One colour per tool, reused everywhere | Reuse a tool colour for decoration (brand red is the one named exception) |
| Condensed uppercase headings, mono numbers | Rounded "friendly" type, a third typeface |
| Flat paper-cutout characters outlined in ink | Gradients, 3D or realistic shading on characters |
| Tilt stickers and the coach | Tilt a control |
| "Nice! Bass swap landed on the phrase." | "Error: invalid transition" |
| Show a skeleton and a message while a track loads | Leave a blank deck or a spinner alone |
| Use tokens (`--space-4`, `--line`, `--shadow-md`) | Raw hex, px values or one-off fonts |
| Use original art | Copy PaRappa or any third-party character |
