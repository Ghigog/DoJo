"""Edit a filmed clip: python3 direct.py <clip> <format>. Reads /tmp/promo/<clip>-<format>/ (marks.json, raw.mp4 from sync.py)."""
import json, subprocess, sys, os
import numpy as np
from PIL import Image
clip, fmt = sys.argv[1], sys.argv[2]
d = f'/tmp/promo/{clip}-{fmt}'
SIZE = {'16x9': (1920, 1080), '1x1': (1080, 1080), '5x4': (1350, 1080), '9x16': (1080, 1920)}
W, H = SIZE[fmt]
J = json.load(open(f'{d}/marks.json'))
S0 = json.load(open(f'{d}/sync.json'))['video_start_wall']
M = {k: v - S0 for k, v in J['marks'].items()}
R = J['rects']; dpr = J['dpr']; vw, vh = J['viewport']['width'], J['viewport']['height']
EV = [dict(e, t=e['wall'] - S0) for e in J.get('events', [])]
touch = fmt == '9x16'
def ev(prefix, typ='trick'):
    for e in EV:
        if e['type'] == typ and any(k.startswith(prefix) for k in e['keys']): return e['t']
    return None
def mk(prefix):
    for k, v in J['marks'].items():
        if k.startswith(prefix): return v - S0
    return None

# Per clip: captions [(name, t0, t1)], zooms [(t0, t1, rect name)], start, stop.
if clip == 'kat':
    start, stop = M['playA'] - 0.3, M['end']
    cap = [('kat-play', M['playA'] - 0.2, M['syncB'] - 0.05), ('kat-sync', M['syncB'], M['playB']), ('kat-drop', M['playB'] + 0.05, M['nudged'] - 2.5),
           ('kat-line', M['nudged'] - 2.4, M['synced'] + 0.8), ('kat-cut-touch' if touch else 'kat-cut', M['preKat'] + 0.3, M['kat'] + 0.05), ('kat-land', M['kat'] + 0.6, M['kat'] + 5.0)]
    zoom = [(M['preKat'] + 0.3, M['kat'] + 0.1, 'xfader'), (M['kat'] + 0.2, M['kat'] + 3.8, 'card')]
elif clip == 'marsta':
    land = ev('marsta') or M['landed']
    start, stop = M['playA'] - 0.3, max(M['end'], land + 6)
    cap = [('marsta-speed', M['tempo'] - 0.3, M['playB'] + 0.4), ('marsta-nosync', M['playB'] + 0.5, M['push']), ('marsta-push', M['push'] + 0.05, land - 0.1), ('marsta-land', land + 0.6, land + 4.6)]
    zoom = [(M['tempo'] - 0.2, M['matched'] + 0.2, 'tempo'), (M['push'] - 0.2, land - 0.3, 'disc'), (land, land + 3.6, 'card')]
elif clip == 'call':
    dropped = ev('drop') or M['dropped']
    start, stop = M['tap'] - 2.5, M['end']
    cap = [('call-tap', M['tap'] - 1.2, M['tap'] + 0.9), ('call-calls', M['tap'] + 1.0, M['drop'] + 0.3), ('call-land', dropped + 0.4, dropped + 3.4), ('call-next', M['combo'] + 1.0, M['end'] - 3.0)]
    zoom = [(M['tap'] - 0.8, M['drop'] + 0.2, 'call'), (dropped + 0.1, dropped + 3.4, 'card'), (M['combo'] + 0.6, M['end'] - 3.0, 'call2')]
elif clip == 'lesson':
    intro, first, count, result = mk('card:intro'), mk('step:xfade-out'), mk('step:do-kat'), mk('card:result')
    start, stop = M['start'] - 0.2, M['end']
    cap = [('lesson-teach', M['start'], first), ('lesson-marks', first + 0.1, count), ('lesson-count', count + 0.1, result), ('lesson-belt', M['closed'] + 0.2, M['end'] - 2.8)]
    zoom = [(result + 0.1, M['closed'] - 0.1, 'bubble'), (M['closed'] + 0.3, M['end'] - 2.8, 'coach')]
elif clip == 'crate':
    start, stop = M['a-open'] - 1.0, M['end']
    cap = [('crate-dig', M['a-open'] - 0.8, M['a-pulled']), ('crate-pick', M['a-pulled'] + 0.1, M['a-loaded'] + 1.0), ('crate-swap', M['c-load'] - 0.3, M['end'] - 2.6)]
    zoom = [(M['a-open'] + 0.1, M['a-load'] + 0.3, 'a-crate'), (M['c-open'] + 0.1, M['c-load'], 'c-crate'), (M['c-load'] + 0.1, M['end'] - 2.8, 'c-deck')]
zmax = 1.45 if touch else 1.7

def ease(x): x = min(1, max(0, x)); return x * x * (3 - 2 * x)
def target(name):
    if name not in R: return (1.0, vw / 2, vh / 2)
    x0, y0, x1, y1 = R[name]; rw, rh = (x1 - x0) * 1.3, (y1 - y0) * 1.3
    z = max(1.0, min(zmax, vw / rw, vh / rh))
    return (z, (x0 + x1) / 2, (y0 + y1) / 2)
FULL = (1.0, vw / 2, vh / 2)
def view(t):
    for t0, t1, name in zoom:
        if t0 - 0.5 <= t <= t1 + 0.6:
            tg = target(name)
            u = ease((t - (t0 - 0.5)) / 0.5) if t < t0 else ease((t1 + 0.6 - t) / 0.6) if t > t1 else 1.0
            return tuple(FULL[i] + (tg[i] - FULL[i]) * u for i in range(3))
    return FULL
SW, SH = vw * dpr, vh * dpr
# the frame: source aspect vs output aspect should match (we film at the output aspect)
def crop(t):
    z, cx, cy = view(t)
    cw, ch = SW / z, SH / z
    x = min(max(cx * dpr - cw / 2, 0), SW - cw); y = min(max(cy * dpr - ch / 2, 0), SH - ch)
    return (x, y, x + cw, y + ch)
ovd = f'/tmp/promo-ov/{W}x{H}'
ov = {n: Image.open(f'{ovd}/{n}.png').convert('RGBA') for n in {c[0] for c in cap} | {'end'}}
END = 2.6
end_at = stop - END
FPS = 60
src = f'{d}/raw.mp4'
dec = subprocess.Popen(['ffmpeg', '-nostdin', '-loglevel', 'error', '-ss', f'{start:.3f}', '-i', src, '-t', f'{stop - start:.3f}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
tmpv = f'{d}/edit-v.mp4'
enc = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', tmpv], stdin=subprocess.PIPE)
n = int(round((stop - start) * FPS)); fsz = SW * SH * 3
endimg = ov['end']
print('frames', n, flush=True)
for i in range(n):
    buf = dec.stdout.read(fsz)
    if len(buf) < fsz: break
    t = start + i / FPS
    if t >= end_at + 0.4:
        enc.stdin.write(endimg.convert('RGB').tobytes()); continue
    im = Image.frombuffer('RGB', (SW, SH), buf).resize((W, H), Image.LANCZOS, box=crop(t)).convert('RGBA')
    for name, t0, t1 in cap:
        if t0 - 0.01 <= t <= t1 and t1 > t0:
            a = min(ease((t - t0) / 0.18), ease((t1 - t) / 0.15))
            o = ov[name]
            if a < 1:
                o = o.copy(); o.putalpha(o.getchannel('A').point(lambda v: int(v * a)))
            im.alpha_composite(o, (0, int(28 * (1 - a))))
    if t >= end_at:
        u = ease((t - end_at) / 0.4)
        im.alpha_composite(endimg, (0, int(H * (1 - u))))
    enc.stdin.write(im.convert('RGB').tobytes())
enc.stdin.close(); enc.wait(); dec.kill(); dec.wait()
os.makedirs('/mnt/project-files/promo/clips', exist_ok=True)
outp = f'/mnt/project-files/promo/clips/{clip}-{fmt}.mp4'
tmpa = f'{d}/edit-a.wav'
subprocess.run(['ffmpeg', '-nostdin', '-y', '-loglevel', 'error', '-ss', f'{start:.3f}', '-i', src, '-t', f'{stop - start:.3f}', '-vn',
    '-af', f"afade=t=in:d=0.08,afade=t=out:st={stop - start - 1.8:.3f}:d=1.8,loudnorm=I=-14:TP=-1.5:LRA=11", '-ar', '48000', tmpa], check=True)
subprocess.run(['ffmpeg', '-nostdin', '-y', '-loglevel', 'error', '-i', tmpv, '-i', tmpa, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-shortest', '/tmp/out.mp4'], check=True)
subprocess.run(['cp', '/tmp/out.mp4', outp], check=True)
print('wrote', outp, round(stop - start, 1), 's')
