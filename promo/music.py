"""Two original house loops for DoJo promo clips (written from scratch here, no samples)."""
import numpy as np, sys, wave
SR = 44100
rng = np.random.default_rng(7)

def saw(f, t):
    return 2 * ((f * t) % 1.0) - 1

def lp(x, a):  # one-pole low-pass
    y = np.empty_like(x); s = 0.0
    for i in range(len(x)):
        s += a * (x[i] - s); y[i] = s
    return y

def lp_fast(x, a):
    # vectorised one-pole via lfilter-like recursion using cumulative trick is hard; use block FIR approx
    n = int(min(400, max(4, 3 / a)))
    k = a * (1 - a) ** np.arange(n)
    return np.convolve(x, k)[:len(x)]

def track(bpm, seconds, root, chord, seed, name):
    r = np.random.default_rng(seed)
    n = int(seconds * SR)
    L = np.zeros(n); R = np.zeros(n)
    beat = 60 / bpm
    def add(sig, at, pan=0.0, g=1.0):
        s = int(round(at * SR))
        if s >= n: return
        e = min(n, s + len(sig)); sig = sig[:e - s] * g
        L[s:e] += sig * (1 - pan) ** 0.5 * 0.9; R[s:e] += sig * (1 + pan) ** 0.5 * 0.9
    t = np.arange(int(0.45 * SR)) / SR
    kick = np.sin(2*np.pi*(48*t + (90/28)*(1-np.exp(-t*28)))) * np.exp(-t*7)
    kick[:60] += np.linspace(0.3, 0, 60)
    kick = np.tanh(kick * 1.6) * 0.8
    tc = np.arange(int(0.25*SR))/SR
    clap = lp_fast(r.uniform(-1,1,len(tc)), 0.35) * (np.exp(-tc*28) + 0.5*np.exp(-np.maximum(tc-0.012,0)*30)*(tc>0.012))
    clap = (clap - lp_fast(clap, 0.05)) * 0.55
    th = np.arange(int(0.04*SR))/SR
    def hat(length, g):
        tt = np.arange(int(length*SR))/SR
        w = r.uniform(-1,1,len(tt)); w = w - lp_fast(w, 0.25)
        return w * np.exp(-tt*(6/length)) * g
    ohat = hat(0.18, 0.22); chat = hat(0.035, 0.12)
    beats = int(seconds / beat)
    bars = beats // 4
    # chord stab
    def stab(freqs, dur, g):
        tt = np.arange(int(dur*SR))/SR
        v = sum(saw(f*d, tt) for f in freqs for d in (0.997, 1.003)) / (2*len(freqs))
        env = np.exp(-tt*9)
        return lp_fast(v * env, 0.12) * g
    bassline = [0, 0, 0, 12, 0, 0, 10, 0] if seed % 2 else [0, 0, 7, 0, 0, 12, 0, 5]
    for b in range(beats):
        at = b * beat
        bar = b // 4; section = bar // 8; inbar = b % 4
        intro = bar < 4
        add(kick, at, 0, 1.0)
        if not intro or bar >= 2:
            add(ohat, at + beat/2, 0.25, 1.0)
        for s16 in (0.25, 0.75):
            add(chat, at + beat*s16, -0.3, 0.8 if not intro else 0.5)
        if inbar in (1, 3) and not intro:
            add(clap, at, 0.05, 1.0)
        # bass: offbeat 8ths
        if not intro:
            for k, off in enumerate((0.5,)):
                step = (b*1) % len(bassline)
                f = root * 2 ** (bassline[step]/12)
                tt = np.arange(int(beat*0.45*SR))/SR
                bs = (np.sin(2*np.pi*f*tt) + 0.35*saw(f, tt)) * np.minimum(1, tt*200) * np.exp(-tt*5)
                add(lp_fast(bs, 0.08) * 0.55, at + beat*off, 0, 1.0)
        # stabs: on the "and" of 2 and 4, every bar after intro, from section 1 more
        if bar >= 8 and inbar in (1, 3):
            ch = chord if (bar//2) % 2 == 0 else [c * 2**(-2/12) for c in chord]
            add(stab(ch, beat*0.7, 0.5), at + beat*0.5, -0.2 if inbar==1 else 0.2, 1.0)
        # crash at section start
        if b % 32 == 0 and b > 0:
            add(hat(1.4, 0.35), at, 0, 1.0)
    # pad bed under everything after bar 8
    tt = np.arange(n)/SR
    pad = sum(np.sin(2*np.pi*c*tt + i) for i, c in enumerate(chord)) / len(chord)
    padenv = np.clip((tt - 8*4*beat)/ (4*beat), 0, 1) * 0.06
    L += pad*padenv; R += np.roll(pad, 300)*padenv
    # simple stereo delay send
    d = int(beat*0.75*SR)
    for ch, other in ((L, R), (R, L)):
        pass
    Ld = np.zeros(n); Rd = np.zeros(n)
    Ld[d:] = R[:-d]*0.18; Rd[d:] = L[:-d]*0.18
    L += Ld; R += Rd
    m = np.stack([L, R], 1)
    m = np.tanh(m / np.abs(m).max() * 1.4) * 0.89
    pcm = (m * 32767).astype('<i2')
    with wave.open(name, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())

out = sys.argv[1]
track(122, 150, 55.0, [220.0, 261.6, 329.6, 392.0], 3, f'{out}/DoJo Demo - Night Bus.wav')      # A minor 7
track(124, 150, 49.0, [196.0, 233.1, 293.7, 349.2], 4, f'{out}/DoJo Demo - Paper Moon.wav')     # G minor 7
