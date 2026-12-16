"""
DoJo's sample tracks: original house tracks synthesised from scratch here (no samples, no
third-party audio), so a new DJ can try the app before bringing their own music.

    python3 scripts/samples/make_samples.py

Needs numpy and ffmpeg (libmp3lame). Writes public/samples/*.mp3 (128 kbps, ID3 tags) and
src/library/samples-list.ts (titles, BPM, key, length and size, so the crate shows them
without downloading anything). The artists are made up.

Every track is DJ-shaped, in 8-bar phrases from the first kick at 0:00:
  bars  0-15  intro: kick and hats only, to mix in over
  bars 16-47  groove: clap, bass, then chord stabs
  bars 48-55  breakdown: no kick, pad and stabs, a riser into the drop
  bars 56-79  drop: everything
  bars 80-95  outro: kick and hats only, to mix out of
"""
import json, os, subprocess, sys, tempfile, wave
import numpy as np

SR = 44100
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'public', 'samples')
LIST = os.path.join(ROOT, 'src', 'library', 'samples-list.ts')
BARS = 96

# Bass roots (Hz) for the minor keys used, with their Camelot codes.
KEYS = {'A': (55.0, '8A'), 'C': (65.41, '5A'), 'D': (73.42, '7A'), 'E': (41.2, '9A'), 'G': (49.0, '6A'), 'F': (43.65, '4A')}

TRACKS = [
    # artist, album, genre, title, bpm, key, seed, bass pattern (semitones per 8th offbeat, None = rest), stab beats
    ('Kumo Club', 'Low Tide', 'Deep House', 'Saltwater', 120, 'A', 11, [0, None, 0, 12, 0, None, 10, 7], (1.5, 3.5)),
    ('Kumo Club', 'Low Tide', 'Deep House', 'Harbour Lights', 121, 'C', 12, [0, 0, 7, 0, None, 12, 0, 5], (0.5, 2.5)),
    ('Tatami Tapes', 'Night Shift', 'House', 'Paper Moon', 124, 'G', 21, [0, 0, 0, 12, 0, 0, 10, 0], (0.5, 1.5, 3)),
    ('Tatami Tapes', 'Night Shift', 'House', 'Night Bus', 122, 'D', 22, [0, 12, None, 0, 7, None, 0, 10], (1.5, 3.5)),
    ('Ink & Paper', 'Concrete Bloom', 'Tech House', 'Rebar', 125, 'E', 31, [0, None, 0, None, 0, 3, 0, None], (2.5,)),
    ('Ink & Paper', 'Concrete Bloom', 'Tech House', 'Moss Line', 126, 'F', 32, [0, 0, None, 0, 0, None, 12, 0], (0.75, 2.75)),
]


# What the app's own key reader (src/audio/key/key.ts analyseKey) hears in each track, so the crate
# and the deck agree; a minor 7th chord reads as its relative major in some. None: no clear key.
# Check again after changing a track: load it into a deck and read the key beside the BPM.
HEARD_KEY = {'Saltwater': '8B', 'Harbour Lights': '5A', 'Paper Moon': '6A', 'Night Bus': '8A', 'Rebar': '9B', 'Moss Line': None}


def saw(f, t):
    return 2 * ((f * t) % 1.0) - 1


def lp(x, a):
    """One-pole low-pass, as a short FIR (fast enough in numpy)."""
    n = int(min(400, max(4, 3 / a)))
    return np.convolve(x, a * (1 - a) ** np.arange(n))[: len(x)]


def render(bpm, key, seed, bass_pattern, stab_beats):
    r = np.random.default_rng(seed)
    root, _ = KEYS[key]
    chord = [root * 4 * k for k in (1, 1.189, 1.498, 1.782)]  # minor 7th, two octaves up
    beat = 60 / bpm
    beats = BARS * 4
    n = int((beats * beat + 2.0) * SR)  # a short tail after the last bar
    L = np.zeros(n)
    R = np.zeros(n)

    def add(sig, at, pan=0.0, g=1.0):
        s = int(round(at * SR))
        if s >= n:
            return
        e = min(n, s + len(sig))
        x = sig[: e - s] * g
        L[s:e] += x * (1 - pan) ** 0.5 * 0.9
        R[s:e] += x * (1 + pan) ** 0.5 * 0.9

    t = np.arange(int(0.45 * SR)) / SR
    kick = np.sin(2 * np.pi * (46 * t + (95 / 28) * (1 - np.exp(-t * 28)))) * np.exp(-t * 7)
    kick[:60] += np.linspace(0.3, 0, 60)
    kick = np.tanh(kick * 1.6) * 0.8
    tc = np.arange(int(0.25 * SR)) / SR
    clap = lp(r.uniform(-1, 1, len(tc)), 0.35) * (np.exp(-tc * 28) + 0.5 * np.exp(-np.maximum(tc - 0.012, 0) * 30) * (tc > 0.012))
    clap = (clap - lp(clap, 0.05)) * 0.55

    def noise_hit(length, g, bright=0.25):
        tt = np.arange(int(length * SR)) / SR
        w = r.uniform(-1, 1, len(tt))
        w = w - lp(w, bright)
        return w * np.exp(-tt * (6 / length)) * g

    ohat = noise_hit(0.18, 0.22)
    chat = noise_hit(0.035, 0.12)
    tr = np.arange(int(0.06 * SR)) / SR
    rim = (np.sin(2 * np.pi * 820 * tr) + 0.4 * np.sin(2 * np.pi * 1640 * tr)) * np.exp(-tr * 60) * 0.18
    rim_on = seed % 3 != 0

    def stab(freqs, dur, g, bright):
        tt = np.arange(int(dur * SR)) / SR
        v = sum(saw(f * d, tt) for f in freqs for d in (0.997, 1.003)) / (2 * len(freqs))
        return lp(v * np.exp(-tt * 9), bright) * g

    bass_len = int(beat * 0.45 * SR)
    tb = np.arange(bass_len) / SR

    def bass_note(semis):
        f = root * 2 ** (semis / 12)
        bs = (np.sin(2 * np.pi * f * tb) + 0.35 * saw(f, tb)) * np.minimum(1, tb * 200) * np.exp(-tb * 5)
        return lp(bs, 0.08) * 0.55

    for b in range(beats):
        at = b * beat
        bar, inbar = divmod(b, 4)
        intro, groove, breakdown, drop, outro = bar < 16, 16 <= bar < 48, 48 <= bar < 56, 56 <= bar < 80, bar >= 80
        if not breakdown:
            add(kick, at)
        hats = not breakdown or bar >= 54
        if hats and (bar >= 8 or not intro):
            add(ohat, at + beat / 2, 0.25)
        if hats:
            for s16 in (0.25, 0.75):
                add(chat, at + beat * s16, -0.3, 0.5 if intro or outro else 0.8)
        if (groove or drop) and inbar in (1, 3):
            add(clap, at, 0.05)
        if rim_on and (drop or (groove and bar >= 32)) and inbar == 2:
            add(rim, at + beat * 0.75, 0.4)
        if groove or drop:
            semis = bass_pattern[b % len(bass_pattern)]
            if semis is not None:
                add(bass_note(semis), at + beat * 0.5)
        if (bar >= 24 and (groove or drop)) or breakdown:
            ch = chord if (bar // 2) % 2 == 0 else [c * 2 ** (-2 / 12) for c in chord]
            for sb in stab_beats:
                if int(sb) == inbar:
                    bright = 0.05 + 0.1 * (bar - 48) / 8 if breakdown else 0.12
                    add(stab(ch, beat * 0.7, 0.5, bright), at + beat * (sb - int(sb)), -0.2 if inbar < 2 else 0.2)
        if b % 32 == 0 and 0 < bar < 80:
            add(noise_hit(1.4, 0.35), at)
    # Riser over the breakdown's last two bars.
    rs, re_ = int(54 * 4 * beat * SR), int(56 * 4 * beat * SR)
    tt = np.linspace(0, 1, re_ - rs)
    w = r.uniform(-1, 1, len(tt))
    riser = (w - lp(w, 0.2)) * tt ** 2 * 0.25
    L[rs:re_] += riser
    R[rs:re_] += riser
    # Pad under the groove, swelling through the breakdown and the drop.
    tt = np.arange(n) / SR
    pad = sum(np.sin(2 * np.pi * c * tt + i) for i, c in enumerate(chord)) / len(chord)
    bar_at = tt / (4 * beat)
    env = np.interp(bar_at, [0, 24, 28, 48, 50, 56, 80, 82, BARS + 1], [0, 0, 0.05, 0.05, 0.11, 0.11, 0.07, 0, 0])
    L += pad * env
    R += np.roll(pad, 300) * env
    # Stereo delay send.
    d = int(beat * 0.75 * SR)
    Ld = np.zeros(n)
    Rd = np.zeros(n)
    Ld[d:] = R[:-d] * 0.18
    Rd[d:] = L[:-d] * 0.18
    L += Ld
    R += Rd
    m = np.stack([L, R], 1)
    m = np.tanh(m / np.abs(m).max() * 1.4) * 0.89
    # Short fade over the tail.
    m[-int(1.5 * SR):] *= np.linspace(1, 0, int(1.5 * SR))[:, None]
    return (m * 32767).astype('<i2')


def slug(title):
    return ''.join(c if c.isalnum() else '-' for c in title.lower()).strip('-')


def main():
    os.makedirs(OUT, exist_ok=True)
    rows = []
    for number, (artist, album, genre, title, bpm, key, seed, bass, stabs) in enumerate(TRACKS):
        pcm = render(bpm, key, seed, bass, stabs)
        name = f'{slug(title)}.mp3'
        path = os.path.join(OUT, name)
        with tempfile.TemporaryDirectory() as tmp:
            wav = os.path.join(tmp, 'track.wav')
            with wave.open(wav, 'wb') as w:
                w.setnchannels(2)
                w.setsampwidth(2)
                w.setframerate(SR)
                w.writeframes(pcm.tobytes())
            track_no = [t[1] for t in TRACKS[: number + 1]].count(album)
            subprocess.run(
                ['ffmpeg', '-nostdin', '-y', '-loglevel', 'error', '-i', wav, '-c:a', 'libmp3lame', '-b:a', '128k',
                 '-metadata', f'title={title}', '-metadata', f'artist={artist}', '-metadata', f'album={album}',
                 '-metadata', f'genre={genre}', '-metadata', f'track={track_no}', '-id3v2_version', '3', path],
                check=True,
            )
        rows.append({
            'file': name, 'title': title, 'artist': artist, 'album': album, 'genre': genre, 'track': track_no,
            'bpm': bpm, 'musicKey': HEARD_KEY[title], 'duration': round(len(pcm) / SR, 2), 'size': os.path.getsize(path),
        })
        print(f'{name}: {os.path.getsize(path) / 1e6:.1f} MB', file=sys.stderr)
    with open(LIST, 'w') as f:
        f.write('// Generated by scripts/samples/make_samples.py: do not edit by hand.\n')
        f.write("import type { SampleTrack } from './samples';\n\n")
        f.write('export const SAMPLE_TRACKS: SampleTrack[] = ')
        f.write(json.dumps(rows, indent=2, ensure_ascii=False))
        f.write(';\n')


if __name__ == '__main__':
    main()
