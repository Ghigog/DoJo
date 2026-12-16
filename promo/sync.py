"""Line up screencast frames and the tapped audio: find the white flash and the beep, write a CFR video + wav."""
import json, subprocess, sys, numpy as np, os
from PIL import Image
d = sys.argv[1]; latency = float(sys.argv[2]) if len(sys.argv) > 2 else 0.0
frames = json.load(open(f'{d}/frames/frames.json'))
flash = None
for f in frames[:400]:
    im = Image.open(f['file']).convert('L').resize((64, 36))
    if np.asarray(im).mean() > 245: flash = f['t']; break
subprocess.run(['ffmpeg','-nostdin','-y','-loglevel','error','-i',f'{d}/audio.webm','-ac','2','-ar','48000',f'{d}/audio.wav'],check=True)
import wave
w = wave.open(f'{d}/audio.wav'); a = np.frombuffer(w.readframes(w.getnframes()), '<i2').reshape(-1,2).mean(1)/32768
sr = 48000
# beep: 2 kHz energy via Goertzel-ish in 5 ms windows over first 5 s
seg = a[:sr*5]; win = 240; t = np.arange(win)/sr
ref = np.exp(-2j*np.pi*2000*t)
e = np.array([abs((seg[i:i+win]*ref).sum()) for i in range(0, len(seg)-win, 48)])
beep = np.argmax(e > e.max()*0.5) * 48 / sr
print('flash', flash, 'beep', beep)
# audio time 0 at wall time W0 = flash - beep; visuals lag the tap by latency
W0 = flash - beep + latency
lines = []
for i, f in enumerate(frames):
    nxt = frames[i+1]['t'] if i+1 < len(frames) else f['t'] + 1/60
    lines.append(f"file '{os.path.abspath(f['file'])}'\nduration {nxt - f['t']:.6f}")
open(f'{d}/concat.txt','w').write('\n'.join(lines) + '\n')
json.dump({'video_start_wall': frames[0]['t'], 'audio_start_wall': W0, 'flash': flash}, open(f'{d}/sync.json','w'))
# audio offset relative to video start (positive: audio starts later)
off = W0 - frames[0]['t']
print('audio offset vs video', off)
subprocess.run(['ffmpeg','-nostdin','-y','-loglevel','error','-f','concat','-safe','0','-i',f'{d}/concat.txt',
  '-itsoffset', f'{off:.4f}', '-i', f'{d}/audio.wav',
  '-map','0:v','-map','1:a','-vf','fps=60,format=yuv420p','-c:v','libx264','-preset','veryfast','-crf','16','-c:a','aac','-b:a','256k', f'{d}/raw.mp4'],check=True)
