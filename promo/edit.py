"""Compose a clip: zooms on the 2x recording, caption overlays, end card; audio trimmed, faded, loudness-normalised."""
import json, subprocess, sys, numpy as np
from PIL import Image
spec = json.load(open(sys.argv[1]))
src, out = spec['src'], spec['out']
W, H = spec.get('size', [1920, 1080]); SW, SH = spec['src_size']; css = spec['css_scale']
S, E, FPS = spec['start'], spec['stop'], 60
ov = {k: Image.open(v).convert('RGBA') for k, v in spec['overlays'].items()}

def ease(x): x = min(1, max(0, x)); return x * x * (3 - 2 * x)

def view(t):
    keys = spec['zoom']  # [t, z, cx, cy] keyframes in css px, eased between
    if t <= keys[0][0]: k = keys[0]; return k[1:]
    for a, b in zip(keys, keys[1:]):
        if a[0] <= t <= b[0]:
            u = ease((t - a[0]) / (b[0] - a[0]))
            return [a[i] + (b[i] - a[i]) * u for i in (1, 2, 3)]
    return keys[-1][1:]

def crop_for(t):
    z, cx, cy = view(t)
    cw, ch = SW / z, SH / z
    x = min(max(cx * css - cw / 2, 0), SW - cw); y = min(max(cy * css - ch / 2, 0), SH - ch)
    return (x, y, x + cw, y + ch)

dec = subprocess.Popen(['ffmpeg', '-loglevel', 'error', '-ss', str(S), '-i', src, '-t', str(E - S), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
enc = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '/tmp/edit-video.mp4'], stdin=subprocess.PIPE)
n = int(round((E - S) * FPS)); fsz = SW * SH * 3
for i in range(n):
    buf = dec.stdout.read(fsz)
    if len(buf) < fsz: break
    t = S + i / FPS
    im = Image.frombuffer('RGB', (SW, SH), buf).resize((W, H), Image.LANCZOS, box=crop_for(t)).convert('RGBA')
    for c in spec['captions']:  # [name, t0, t1]
        name, t0, t1 = c[:3]; dy = c[3] if len(c) > 3 else 0
        if t0 - 0.01 <= t <= t1:
            a = min(ease((t - t0) / 0.18), ease((t1 - t) / 0.15))
            o = ov[name]
            if a < 1:
                o = o.copy(); al = o.getchannel('A').point(lambda v: int(v * a)); o.putalpha(al)
            im.alpha_composite(o, (0, dy + int(28 * (1 - a))))
    if 'end' in spec and t >= spec['end_at']:
        u = ease((t - spec['end_at']) / 0.35)
        im.alpha_composite(ov['end'], (0, int(H * (1 - u))))
    enc.stdin.write(im.convert('RGB').tobytes())
enc.stdin.close(); enc.wait(); dec.wait()
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', str(S), '-i', src, '-t', str(E - S), '-vn',
    '-af', f"afade=t=in:d=0.05,afade=t=out:st={E - S - 1.6}:d=1.6,loudnorm=I=-14:TP=-1.5:LRA=11", '-ar', '48000', '/tmp/edit-audio.wav'], check=True)
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', '/tmp/edit-video.mp4', '-i', '/tmp/edit-audio.wav', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k',
    '-movflags', '+faststart', '-shortest', out], check=True)
print('wrote', out)
