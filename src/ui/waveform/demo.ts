import '@fontsource/nunito/500.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import '../../styles/tokens.css';
import '../../styles/global.css';
import { createWaveform, type WaveformState } from './waveform';

const DURATION = 180;
const readout = document.getElementById('readout')!;

const wave = createWaveform({
  label: 'Demo waveform',
  onSeek(seconds) {
    wave.setProgress(seconds);
    readout.textContent = `Seek to ${seconds.toFixed(1)} s`;
  },
});

const peaks = new Float32Array(600);
for (let i = 0; i < peaks.length; i++) {
  const swell = 0.55 + 0.35 * Math.sin(i / 40);
  peaks[i] = Math.min(1, Math.max(0.05, swell * (0.5 + 0.5 * Math.abs(Math.sin(i * 1.7)))));
}

document.getElementById('mount')!.append(wave.el);
wave.setPeaks(peaks, DURATION);
wave.setState('ready');
wave.setProgress(45);
wave.setCue(30);

for (const state of ['empty', 'loading', 'ready'] as WaveformState[]) {
  const b = document.createElement('button');
  b.textContent = state;
  b.onclick = () => wave.setState(state);
  document.getElementById('states')!.append(b);
}
