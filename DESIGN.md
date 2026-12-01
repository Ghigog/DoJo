# DESIGN.md: how DoJo looks and feels

Every agent follows this when building anything a person sees. Source of truth for the mood is the product's design document, [docs/design-document.md](docs/design-document.md) ("Visual style" and "Gamified training"). The tokens are defined in code in [src/styles/tokens.css](src/styles/tokens.css) (CSS custom properties); that file is the source of the values, and the tables below describe the intent. Where code and this file differ, this file wins until the person says otherwise.

## The feeling

DoJo feels like a game, not pro DJ software, and not a toy: colourful, urban, a little punk, mostly cute. Think a street poster designed by a constructivist: paper ground, ink lines, flat colour, condensed type, and a paper-cutout coach who brings the warmth. The approved reference is the "DoJo UI Revamp" design canvas (https://claude.ai/artifact/F6xvrGr4m1rsLJpxSXSvwG).

### Principles

1. **Structure is ink; personality is cutouts.**
   Everything you touch sits on square paper cards with a 3 px ink border and a hard offset shadow (no blur, no gloss, no gradient washes). Characters, stickers, tape and halftone are the only playful layer, and they never carry a control.
   *Example:* the coach stands beside the tip bubble under the decks, never inside a panel.
2. **One colour, one tool.**
   Crossfader red, volume yellow, tempo blue, EQ pink, cue/transport green. Each tool owns its colour everywhere it appears; decks and chrome stay ink and paper. Brand red (the crossfader hue) also marks identity only: the wordmark, the deck letters and the playhead. Hit targets are at least 44 px.
3. **Controls never tilt.**
   Faders, knobs and buttons are straight and calm. Stickers, tape, grades and the coach may rotate a few degrees.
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
| `--color-on-*` | ink, or card on tempo blue | Text and stripes on a tool colour; each pair passes 4.5:1 |
| `--color-good` / `--color-warn` / `--color-bad` / `--color-star` | `#00B86B` / `#FFD000` / `#C21807` / `#FFD000` | Status; `--color-bad` is dark enough for error text on paper |
| `--color-tape`, `--halftone` | | Decoration only |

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
- **Deck:** empty ("Drop a track here", a dashed ink outline and an arrow), loading (marching-stripe skeleton plus "Reading your track…"), ready, playing, error ("Couldn't read that file. Try an MP3, WAV or OGG.").
- **Fader, knob, slider:** rest, dragging (thumb grows 1.1x, value bubble), disabled when the level doesn't allow the tool (locked padlock icon, and the coach explains when it unlocks).
- **Waveform:** loading skeleton, empty flat line, played portion in ink and the rest faint, brand-red playhead, green cue flag, beat and phrase markers (8, 16, 32 bars) as thin lines.
- **Rating meter and grade:** idle, live, final (grade letter plus 1 to 3 stars).
- **Lists (library, leaderboard):** loading skeleton rows, empty ("No songs unlocked yet. Win a level to unlock one."), error with a retry button.
- **Toasts and coach tips:** appear in `--motion-base`, auto-dismiss after 5 s unless they hold an error, which stays until dismissed.
- Touch and mouse: every hover effect has a touch equivalent via pressed state; no feature is hover-only.
- Accessibility: contrast at least 4.5:1, visible focus, full keyboard operation of decks, labels on every icon-only control.

## Do and don't

| Do | Don't |
| --- | --- |
| Square paper cards, ink borders, hard offset shadows | Glass, blur, gloss, gradient washes, soft drop shadows |
| One colour per tool, reused everywhere | Reuse a tool colour for decoration (brand red is the one named exception) |
| Condensed uppercase headings, mono numbers | Rounded "friendly" type, a third typeface |
| Flat paper-cutout characters outlined in ink | Gradients, 3D or realistic shading on characters |
| Tilt stickers, tape and the coach | Tilt a control |
| "Nice! Bass swap landed on the phrase." | "Error: invalid transition" |
| Show a skeleton and a message while a track loads | Leave a blank deck or a spinner alone |
| Use tokens (`--space-4`, `--line`, `--shadow-md`) | Raw hex, px values or one-off fonts |
| Use original art | Copy PaRappa or any third-party character |
