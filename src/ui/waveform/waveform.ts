import './waveform.css';

export type WaveformState = 'empty' | 'loading' | 'ready';

export interface WaveformOptions {
  label: string;
  onSeek(seconds: number): void;
}

const KEY_SEEK_SECONDS = 5;
const BAR_WIDTH = 3;
const BAR_GAP = 2;

export function createWaveform({ label, onSeek }: WaveformOptions) {
  const el = document.createElement('div');
  el.className = 'waveform';
  el.setAttribute('role', 'slider');
  el.setAttribute('aria-label', label);
  el.setAttribute('aria-valuemin', '0');

  const canvas = document.createElement('canvas');
  canvas.className = 'waveform__canvas';
  const skeleton = document.createElement('div');
  skeleton.className = 'waveform__skeleton';
  el.append(canvas, skeleton);

  let state: WaveformState = 'empty';
  let peaks: Float32Array = new Float32Array(0);
  let duration = 0;
  let progress = 0;
  let cue: number | null = null;

  const seekable = () => state === 'ready' && duration > 0;
  const clamp = (s: number) => Math.min(duration, Math.max(0, s));

  function color(name: string) {
    return getComputedStyle(el).getPropertyValue(name).trim() || 'currentColor';
  }

  function draw() {
    const ctx = canvas.getContext('2d');
    if (!ctx) return; // no canvas support (e.g. jsdom)
    const dpr = window.devicePixelRatio || 1;
    const w = el.clientWidth;
    const h = el.clientHeight;
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (state === 'loading' || w === 0) return;

    const mid = h / 2;
    const ink = color('--color-ink');
    const faint = color('--color-ink-faint');
    const cueColor = color('--color-tool-cue');
    const playhead = color('--color-brand');

    if (!seekable() || peaks.length === 0) {
      ctx.fillStyle = faint;
      ctx.fillRect(0, mid - 1, w, 2);
      return;
    }

    const playX = (progress / duration) * w;
    const bars = Math.max(1, Math.floor(w / (BAR_WIDTH + BAR_GAP)));
    for (let i = 0; i < bars; i++) {
      const from = Math.floor((i * peaks.length) / bars);
      const to = Math.max(from + 1, Math.floor(((i + 1) * peaks.length) / bars));
      let peak = 0;
      for (let p = from; p < to && p < peaks.length; p++) peak = Math.max(peak, peaks[p]);
      const x = i * (BAR_WIDTH + BAR_GAP);
      const barH = Math.max(2, Math.round(peak * (h - 16)));
      ctx.fillStyle = x + BAR_WIDTH / 2 <= playX ? ink : faint;
      ctx.fillRect(x, Math.round(mid - barH / 2), BAR_WIDTH, barH);
    }

    if (cue !== null) {
      const cx = Math.round((cue / duration) * w);
      ctx.fillStyle = cueColor;
      ctx.fillRect(cx - 1, 0, 2, h);
      ctx.beginPath(); // flag, outlined in ink like every cutout
      ctx.moveTo(cx - 8, 0);
      ctx.lineTo(cx + 8, 0);
      ctx.lineTo(cx, 12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.fillStyle = playhead;
    ctx.fillRect(Math.round(playX) - 2, 0, 4, h);
  }

  function syncAria() {
    el.setAttribute('aria-valuemax', String(Math.round(duration)));
    el.setAttribute('aria-valuenow', String(Math.round(progress)));
    el.setAttribute('aria-busy', String(state === 'loading'));
    el.tabIndex = seekable() ? 0 : -1;
    el.setAttribute('aria-disabled', String(!seekable()));
  }

  // Press to jump there, keep holding and drag to scrub through the track.
  let dragId: number | null = null;
  const seekAt = (clientX: number) => {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0) return;
    progress = clamp(((clientX - rect.left) / rect.width) * duration);
    onSeek(progress);
    draw();
  };
  const endDrag = (e: PointerEvent) => {
    if (e.pointerId !== dragId) return;
    dragId = null;
    el.classList.remove('is-scrubbing');
    if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);
  };

  el.addEventListener('pointerdown', (e) => {
    if (!seekable() || e.button !== 0 || dragId !== null) return;
    e.preventDefault();
    el.focus({ preventScroll: true });
    dragId = e.pointerId;
    el.setPointerCapture?.(e.pointerId);
    el.classList.add('is-scrubbing');
    seekAt(e.clientX);
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== dragId || !seekable()) return;
    seekAt(e.clientX);
  });
  el.addEventListener('pointerup', endDrag);
  el.addEventListener('pointercancel', endDrag);
  el.addEventListener('lostpointercapture', endDrag);

  el.addEventListener('keydown', (e) => {
    if (!seekable()) return;
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (dir === 0) return;
    e.preventDefault();
    onSeek(clamp(progress + dir * KEY_SEEK_SECONDS));
  });

  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(draw).observe(el);

  el.dataset.state = state;
  syncAria();

  return {
    el,
    setState(next: WaveformState) {
      state = next;
      el.dataset.state = next;
      syncAria();
      draw();
    },
    setPeaks(next: Float32Array, seconds: number) {
      peaks = next;
      duration = seconds;
      syncAria();
      draw();
    },
    setProgress(seconds: number) {
      progress = seconds;
      el.setAttribute('aria-valuenow', String(Math.round(seconds)));
      draw();
    },
    setCue(seconds: number) {
      cue = seconds;
      draw();
    },
  };
}
