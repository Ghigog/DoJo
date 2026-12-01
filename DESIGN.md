# DESIGN.md: how DoJo looks and feels

Every agent follows this when building anything a person sees. Source of truth for the mood is the product's design document, [docs/design-document.md](docs/design-document.md) ("Visual style" and "Gamified training"). The repository has no UI code, styles or tokens yet, so there is nothing to disagree with. The tokens below are **proposed** and are the first to be written down. When code arrives, define them once (suggested home: `src/styles/tokens.css`, CSS custom properties) and update this file to point at it. Where code and this file differ, this file wins until the person says otherwise.

## The feeling

DoJo feels like a game, not pro DJ software: flat, colourful paper-cutout characters on a clean, glossy, glassy interface.

### Principles

1. **Two layers: cutouts for personality, glass for control.**
   Characters, crowd, mascot and backdrops are flat 2D paper cutouts (no gradients or 3D shading; a thin paper-white edge and a soft drop shadow). Everything you touch (decks, faders, panels, menus) is frosted glass: translucent, blurred, soft gradient, gentle gloss, rounded. Never put a control on a cutout, and never render a character as glass.
   *Example:* the coach mascot sits beside the crossfader panel, not inside it.
2. **Clarity first: big, separated, colour-coded controls.**
   Each tool owns one colour everywhere it appears (crossfader, EQ, tempo, cue, volume). Hit targets are at least 48 px, with at least 12 px between neighbouring controls. A person finds a tool at a glance, with no label reading.
   *Example:* the EQ low/mid/high knobs use the same hues on both decks, and the level that unlocks EQ highlights that hue.
3. **Fun in the details.**
   Buttons bounce, characters react to the music, presses make playful sounds. Fun lives in feedback, never in the way of the task.
   *Example:* a clean transition makes the cutout crowd dance harder; a trainwreck makes them drift away.
4. **The game always tells you how you're doing.**
   Training is levels, points, 1 to 3 stars, combos and a live rating meter that rises and falls during the mix, ending with a clear grade. Show score and state in the interface at all times; never hide it behind a menu. Exception: modes that hide information on purpose (beatmatching by ear hides BPM and sync) hide it completely and reveal it at the score.
   *Example:* the live rating meter sits in a fixed spot above the decks for every level.
5. **Original and welcoming.**
   All characters and art are original, inspired by the papercut feel of rhythm games like PaRappa the Rapper, never copied from them. A beginner should feel invited, not graded.

## Voice and tone

- Friendly, encouraging, short. Talk like the coach mascot: second person, active, one idea per sentence.
- Name tools as DJs do (crossfader, cue, EQ, tempo, phrase, bass swap); explain once, in the coach's tip, then use the plain word.
- Celebrate effort, be specific about misses: "Bass swap was 1 beat early. Try again!", not "Failed".
- Errors blame the situation, never the person, and say what to do next.
- No jargon walls, no sarcasm, no exclamation marks in errors. At most one exclamation mark per message.
- Use these words consistently: **level**, **star**, **combo**, **free play**, **survival mode**, **deck**, **track** (not "song" in mixing UI; "song" only for the library and unlocks).

## Colour tokens (proposed)

Names are the contract; hex values are the starting palette. Use tokens only, never raw hex in components.

| Token | Value | Use |
| --- | --- | --- |
| `--color-bg-sky` | `#BDE9FF` to `#E9FBFF` gradient | App background (Frutiger Aero sky) |
| `--color-glass` | `rgba(255,255,255,0.35)` | Panel fill, with `backdrop-filter: blur(20px) saturate(140%)` |
| `--color-glass-edge` | `rgba(255,255,255,0.7)` | 1 px panel border and top gloss highlight |
| `--color-ink` | `#16324F` | Text on glass (contrast at least 4.5:1) |
| `--color-ink-soft` | `#4A6682` | Secondary text |
| `--color-tool-crossfader` | `#FF5C8A` | Crossfader and its meters |
| `--color-tool-volume` | `#FFB020` | Channel volume |
| `--color-tool-tempo` | `#2FBF71` | Tempo slider, sync |
| `--color-tool-eq` | `#8A5CFF` | EQ (low, mid, high are lightness steps of this hue) |
| `--color-tool-cue` | `#17B8E0` | Play, pause, cue |
| `--color-good` | `#2FBF71` | Success, clean transition |
| `--color-warn` | `#FFB020` | Caution |
| `--color-bad` | `#FF4D4D` | Error, trainwreck |
| `--color-star` | `#FFD43B` | Stars and rewards |

Cutout characters use saturated flat fills from the tool hues plus paper white `#FFFFFF`. Never rely on colour alone: pair it with an icon or label for state.

## Type

- Display and headings: a rounded, friendly sans (proposed Nunito, weight 800) via `--font-display`.
- Body and UI: the same family at 500 to 700 via `--font-body`; numerals (BPM, score, timer) use tabular figures.
- Scale (`--text-*`): 12, 14, 16, 20, 28, 40 px. Body is 16, control labels 14, scores and grades 40.
- Line height 1.4 body, 1.15 headings. Text on glass is `--color-ink` only.

## Spacing and radii

- 4 px base; spacing tokens `--space-1..8` = 4, 8, 12, 16, 24, 32, 48, 64 px.
- Radii: `--radius-sm` 12 px (chips, inputs), `--radius-md` 20 px (buttons, cards), `--radius-lg` 32 px (panels), `--radius-full` for knobs, faders and pills. Nothing has square corners.
- Panels: `--space-5` padding, soft shadow `0 8px 24px rgba(22,50,79,0.15)`, top inner gloss `inset 0 1px 0 var(--color-glass-edge)`.
- Layout: two decks side by side with the crossfader and mixer between them on desktop; on a phone, stack the decks with the mixer pinned between. Keep controls clear of the device's edge and gesture bars (respect `env(safe-area-inset-*)`, at least 16 px from the bottom edge); never put a fader on a screen edge that triggers back or home swipes.

## Motion and sound

- Tokens: `--motion-fast` 120 ms (press), `--motion-base` 240 ms (panels, state changes), `--motion-slow` 480 ms (celebrations). Bounce easing `--ease-bounce: cubic-bezier(0.34, 1.56, 0.64, 1)`; standard `--ease-out: cubic-bezier(0.2, 0.8, 0.2, 1)`.
- Presses squash to 0.94 then spring back. Stars pop in one at a time. Characters bob on the beat, locked to the track's BPM.
- Audio-reactive motion must never lag a fader: the control itself follows the finger or mouse 1:1, with no easing.
- `prefers-reduced-motion`: drop bounce, keep fades of `--motion-fast`, keep characters static or on a slow two-frame sway.
- Sound: short, playful, musical UI sounds (soft pops, bubbly blips, tuned to a key that fits the music) on presses and rewards, at low volume, always well below the track. They must never mask the mix. A mute-UI-sounds setting is required, and the sounds never play in training modes where they would give away the answer.

## Components and their states

Every component defines all of these; a component missing one is not done.

- **Button / pad:** rest, hover (brighter gloss), pressed (squash), focus (3 px `--color-tool-cue` ring), disabled (40% opacity, no gloss, `not-allowed` cursor, still readable).
- **Deck:** empty ("Drop a track here", a dashed glass outline and a cutout arrow), loading (waveform skeleton shimmer plus "Reading your track…"), ready, playing, error ("Couldn't read that file. Try an MP3, WAV or OGG.").
- **Fader, knob, slider:** rest, dragging (thumb grows 1.1x, value bubble), disabled when the level doesn't allow the tool (locked padlock icon, and the coach explains when it unlocks).
- **Waveform:** loading skeleton, empty flat line, played portion in the tool hue, beat and phrase markers (8, 16, 32 bars) as thin lines.
- **Rating meter and grade:** idle, live, final (grade letter plus 1 to 3 stars).
- **Lists (library, leaderboard):** loading skeleton rows, empty ("No songs unlocked yet. Win a level to unlock one."), error with a retry button.
- **Toasts and coach tips:** appear in `--motion-base`, auto-dismiss after 5 s unless they hold an error, which stays until dismissed.
- Touch and mouse: every hover effect has a touch equivalent via pressed state; no feature is hover-only.
- Accessibility: contrast at least 4.5:1, visible focus, full keyboard operation of decks, labels on every icon-only control.

## Do and don't

| Do | Don't |
| --- | --- |
| Frosted glass panels with a soft gloss and rounded corners | Dark, dense, skeuomorphic pro-DJ chrome with tiny knobs |
| One colour per tool, reused everywhere | Reuse a tool colour for decoration |
| Flat paper-cutout characters with an edge and soft shadow | Gradients, 3D or realistic shading on characters |
| "Nice! Bass swap landed on the phrase." | "Error: invalid transition" |
| Show a skeleton and a message while a track loads | Leave a blank deck or a spinner alone |
| Bounce on press, ease out on panels | Linear, abrupt or slow motion; motion that delays audio control |
| Use tokens (`--space-4`, `--radius-md`) | Raw hex, px values or one-off fonts |
| Use original art | Copy PaRappa, Frutiger Aero stock art or any third-party character |
