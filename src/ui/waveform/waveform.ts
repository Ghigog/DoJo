import './waveform.css';
import { PHRASE_BEATS } from '../../game/tricks/signals';
import { BAR_BEATS, ease, isBarStart, isOnBeat, isSectionStart, mixView, peakIn, viewFor, zoomWindow, type ZoomView } from './zoom';

export type WaveformState = 'empty' | 'loading' | 'ready';

export interface WaveformOptions {
  label: string;
  onSeek(seconds: number): void;
}

const KEY_SEEK_SECONDS = 5;
/** Beat ticks closer than this (px) thin out to every 4th, 16th, … beat. */
const MIN_TICK_GAP = 5;
/** Section starts closer than this (px) would be a red comb: they are left unmarked (the zoom shows them). */
const MIN_SECTION_GAP = 4;

/** True when 8-bar sections sit far enough apart on a waveform `width` px wide to mark each one. Pure. */
export function sectionsFit(bpm: number, duration: number, width: number): boolean {
  if (!(bpm > 0) || !(duration > 0) || !(width > 0)) return false;
  return ((PHRASE_BEATS * 60) / bpm / duration) * width >= MIN_SECTION_GAP;
}

/** The beat grid the ticks are drawn from: `offset` is the first beat, in seconds of track. */
export interface WaveformBeats {
  bpm: number;
  offset: number;
}

/**
 * How many beats apart the ticks are on a waveform `width` px wide: 1, 4, 16, 64… so they stay
 * at least MIN_TICK_GAP apart. Pure.
 */
export function beatTickStep(bpm: number, duration: number, width: number): number {
  if (!(bpm > 0) || !(duration > 0) || !(width > 0)) return 0;
  const beatPx = ((60 / bpm) / duration) * width;
  let step = 1;
  while (beatPx * step < MIN_TICK_GAP && step < 1 << 16) step *= 4;
  return step;
}
const BAR_WIDTH = 3;
const BAR_GAP = 2;
/** Zoomed in, the bars are finer: there is more detail to show. */
const ZOOM_BAR_WIDTH = 2;
const ZOOM_BAR_GAP = 1;
/** How long the zoom in or out takes. */
const ZOOM_MS = 220;
/** The whole-track overview strip above the zoomed view (px), and on short waveforms. */
const OVERVIEW_H = 14;
const OVERVIEW_H_SHORT = 10;
/** Waveforms shorter than this (px) get the slimmer strip. */
const SHORT_WAVEFORM = 64;

/** Height of the overview strip on a waveform `h` px tall, at zoom `amount` (it slides in as the view zooms). Pure. */
export function overviewHeight(h: number, amount: number): number {
  const full = h < SHORT_WAVEFORM ? OVERVIEW_H_SHORT : OVERVIEW_H;
  return Math.round(full * Math.min(1, Math.max(0, amount)));
}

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
  let beats: WaveformBeats | null = null;
  /** Finer peaks for the zoomed view (any length, spanning the track); empty until computed. */
  let detail: Float32Array = new Float32Array(0);
  let playing = false;
  let scratching = false;
  /** The view drawn now, the one it is heading for, and where the move started. */
  let view: ZoomView = viewFor(null, false, false);
  let viewTo: ZoomView = view;
  let viewFrom: ZoomView = view;
  let zoomFrame = 0;
  let zoomStart = 0;
  /** While a press scrubs the zoomed view, the stretch of track it maps to (fixed, so it never runs away). */
  let dragWindow: [number, number] | null = null;

  const seekable = () => state === 'ready' && duration > 0;
  const clamp = (s: number) => Math.min(duration, Math.max(0, s));

  function color(name: string) {
    return getComputedStyle(el).getPropertyValue(name).trim() || 'currentColor';
  }

  function draw() {
    el.toggleAttribute('data-on-beat', seekable() && onBeatNow());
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

    const strip = overviewHeight(h, view.amount);
    if (strip > 0) {
      drawOverview(ctx, w, strip, { ink, faint });
      ctx.save();
      ctx.translate(0, strip);
      drawZoomed(ctx, w, h - strip, { ink, faint, cueColor, playhead });
      ctx.restore();
      return;
    }
    if (view.amount > 0) {
      drawZoomed(ctx, w, h, { ink, faint, cueColor, playhead });
      return;
    }

    // Beat ticks along the top and bottom edges; every 4th tick (or 16th when thinned) is taller.
    const step = beats ? beatTickStep(beats.bpm, duration, w) : 0;
    if (beats && step > 0) {
      const period = 60 / beats.bpm;
      const marks = sectionsFit(beats.bpm, duration, w);
      // The grid runs back into the intro too: the first beat is where the music starts.
      const n0 = -Math.floor(beats.offset / period / step) * step;
      // Every bar's first beat is a darker, wider ink tick, while every beat has a tick of its own.
      const barMarks = step === 1;
      for (let n = n0, t = beats.offset + n0 * period; t <= duration; n += step, t = beats.offset + n * period) {
        if (marks && isSectionStart(n)) continue; // drawn red below
        const x = Math.round((t / duration) * w);
        if (barMarks && isBarStart(n)) {
          ctx.fillStyle = ink;
          ctx.fillRect(x, 0, 2, 7);
          ctx.fillRect(x, h - 7, 2, 7);
          continue;
        }
        const len = n % (step * 4) === 0 ? 7 : 4;
        ctx.fillStyle = faint;
        ctx.fillRect(x, 0, 1, len);
        ctx.fillRect(x, h - len, 1, len);
      }
      // The first beat of each 8-bar section is red, taller and wider: where a Dabbul Drop! lands.
      if (marks) {
        ctx.fillStyle = color('--color-section');
        const s0 = -Math.floor(beats.offset / period / PHRASE_BEATS) * PHRASE_BEATS;
        for (let n = s0, t = beats.offset + s0 * period; t <= duration; n += PHRASE_BEATS, t = beats.offset + n * period) {
          const x = Math.round((t / duration) * w);
          ctx.fillRect(x - 1, 0, 2, 10);
          ctx.fillRect(x - 1, h - 10, 2, 10);
        }
      }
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

    if (cue !== null) drawCue(ctx, Math.round((cue / duration) * w), h, cueColor, ink);
    drawPlayhead(ctx, playX, h, playhead);
  }

  /**
   * The whole track in a thin strip above the zoomed view: where the playhead is, the red 8-bar
   * section starts (so drops still show), and a box round the stretch the view below shows.
   */
  function drawOverview(
    ctx: CanvasRenderingContext2D,
    w: number,
    sh: number,
    c: { ink: string; faint: string },
  ) {
    const mid = sh / 2;
    const playX = (progress / duration) * w;
    const pitch = 2;
    const bars = Math.max(1, Math.floor(w / pitch));
    for (let i = 0; i < bars; i++) {
      const from = Math.floor((i * peaks.length) / bars);
      const to = Math.max(from + 1, Math.floor(((i + 1) * peaks.length) / bars));
      let peak = 0;
      for (let p = from; p < to && p < peaks.length; p++) peak = Math.max(peak, peaks[p]);
      const x = i * pitch;
      const barH = Math.max(1, Math.round(peak * (sh - 3)));
      ctx.fillStyle = x <= playX ? c.ink : c.faint;
      ctx.fillRect(x, Math.round(mid - barH / 2), 1, barH);
    }
    if (beats && sectionsFit(beats.bpm, duration, w)) {
      const period = 60 / beats.bpm;
      ctx.fillStyle = color('--color-section');
      const s0 = -Math.floor(beats.offset / period / PHRASE_BEATS) * PHRASE_BEATS;
      for (let n = s0, t = beats.offset + s0 * period; t <= duration; n += PHRASE_BEATS, t = beats.offset + n * period) {
        ctx.fillRect(Math.round((t / duration) * w) - 1, 0, 2, sh);
      }
    }
    // The stretch shown below: a shaded box outlined in ink, so "you are here" never reads as a red section mark.
    const [t0, t1] = mainWindow();
    const bw = Math.max(8, ((t1 - t0) / duration) * w);
    const bx = Math.min(w - bw, Math.max(0, playX - bw / 2));
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = c.ink;
    ctx.fillRect(bx, 0, bw, sh);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 2;
    ctx.strokeRect(Math.round(bx) + 1, 1, Math.round(bw) - 2, sh - 2);
    ctx.fillRect(0, sh - 1, w, 1);
  }

  /** The stretch of track the main view shows now, in seconds. */
  function mainWindow(): [number, number] {
    return zoomWindow(progress, duration, view.half, view.amount);
  }

  /** Blue while the playhead sits on a beat, when the DJ is placing it: scratching or paused. */
  function onBeatNow() {
    return (scratching || !playing) && isOnBeat(progress, beats);
  }

  function drawPlayhead(ctx: CanvasRenderingContext2D, x: number, h: number, playhead: string) {
    ctx.fillStyle = onBeatNow() ? color('--color-beat-hit') : playhead;
    ctx.fillRect(Math.round(x) - 2, 0, 4, h);
  }

  function drawCue(ctx: CanvasRenderingContext2D, cx: number, h: number, cueColor: string, ink: string) {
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

  /** A few beats round the playhead, in finer bars, with every beat ticked and its on-beat zone shaded. */
  function drawZoomed(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    c: { ink: string; faint: string; cueColor: string; playhead: string },
  ) {
    const mid = h / 2;
    const zoom = view.amount;
    const [t0, t1] = mainWindow();
    const span = t1 - t0;
    if (!(span > 0)) return;
    const xOf = (t: number) => ((t - t0) / span) * w;
    const blue = color('--color-beat-hit');

    if (beats && beats.bpm > 0) {
      const period = 60 / beats.bpm;
      const step = beatTickStep(beats.bpm, span, w) || 1;
      const first = Math.ceil((t0 - beats.offset) / period / step) * step;
      // Where letting go counts as on the beat: a light blue band round each beat, while placing the
      // playhead (scratching or paused); playing at tempo it would only flicker past.
      if (step === 1 && (scratching || !playing)) {
        ctx.globalAlpha = 0.14 * zoom;
        ctx.fillStyle = blue;
        const half = (period / 8 / span) * w;
        for (let n = first - 1; beats.offset + n * period <= t1 + period; n++) {
          const x = xOf(beats.offset + n * period);
          ctx.fillRect(x - half, 0, half * 2, h);
        }
        ctx.globalAlpha = 1;
      }
      const hitBeat = onBeatNow() ? Math.round((progress - beats.offset) / period) : null;
      const section = color('--color-section');
      for (let n = first; beats.offset + n * period <= Math.min(t1, duration); n += step) {
        const t = beats.offset + n * period;
        if (t < 0) continue;
        const x = Math.round(xOf(t));
        const opens = isSectionStart(n);
        if (opens) {
          // A section start: a dashed red line right through, so the drop point reads at a glance and
          // never looks like the solid playhead.
          ctx.globalAlpha = 0.6 * zoom;
          ctx.fillStyle = section;
          for (let y = 18; y < h - 18; y += 8) ctx.fillRect(x - 1, y, 2, Math.min(4, h - 18 - y));
          ctx.globalAlpha = 1;
        }
        // Bar starts stand taller and thicker than the other beats; section starts are red on top of that.
        const bar = step <= BAR_BEATS && isBarStart(n);
        const len = opens ? 16 : bar ? 13 : 7;
        ctx.fillStyle = n === hitBeat ? blue : opens ? section : c.ink;
        const width = n === hitBeat || opens || bar ? 3 : 2;
        ctx.fillRect(x - Math.floor(width / 2), 0, width, len);
        ctx.fillRect(x - Math.floor(width / 2), h - len, width, len);
      }
    }

    const source = detail.length > 0 ? detail : peaks;
    const pitch = ZOOM_BAR_WIDTH + ZOOM_BAR_GAP;
    const bars = Math.ceil(w / pitch);
    const playX = xOf(progress);
    for (let i = 0; i < bars; i++) {
      const x = i * pitch;
      const from = t0 + (x / w) * span;
      const to = t0 + ((x + pitch) / w) * span;
      if (to <= 0 || from >= duration) continue;
      const peak = peakIn(source, duration, from, to);
      const barH = Math.max(2, Math.round(peak * (h - 26)));
      ctx.fillStyle = x + ZOOM_BAR_WIDTH / 2 <= playX ? c.ink : c.faint;
      ctx.fillRect(x, Math.round(mid - barH / 2), ZOOM_BAR_WIDTH, barH);
    }

    if (cue !== null && cue >= t0 && cue <= t1) drawCue(ctx, Math.round(xOf(cue)), h, c.cueColor, c.ink);
    drawPlayhead(ctx, playX, h, c.playhead);
  }

  function stepZoom(now: number) {
    const t = Math.min(1, (now - zoomStart) / ZOOM_MS);
    view = mixView(viewFrom, viewTo, ease(t));
    draw();
    zoomFrame = t < 1 ? requestAnimationFrame(stepZoom) : 0;
  }

  /** Heads for the view that fits now: whole track paused, 16 beats playing, 4 beats scratching. */
  function retarget() {
    const target = viewFor(beats, playing, scratching);
    el.toggleAttribute('data-zoomed', target.amount > 0);
    el.dataset.view = scratching ? 'scratch' : playing ? 'play' : 'track';
    if (target.amount === viewTo.amount && target.half === viewTo.half) return;
    viewTo = target;
    if (zoomFrame) cancelAnimationFrame(zoomFrame);
    zoomFrame = 0;
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Nothing on screen yet (no track): jump, there is nothing to animate.
    if (reduced || typeof requestAnimationFrame !== 'function' || !seekable()) {
      view = target;
      draw();
      return;
    }
    viewFrom = view;
    zoomStart = performance.now();
    zoomFrame = requestAnimationFrame(stepZoom);
    draw();
  }

  function setZoomed(on: boolean) {
    if (on === scratching) return;
    scratching = on;
    retarget();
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
    const [t0, t1] = dragWindow ?? [0, duration];
    progress = clamp(t0 + ((clientX - rect.left) / rect.width) * (t1 - t0));
    onSeek(progress);
    draw();
  };
  const endDrag = (e: PointerEvent) => {
    if (e.pointerId !== dragId) return;
    dragId = null;
    dragWindow = null;
    el.classList.remove('is-scrubbing');
    if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);
  };

  el.addEventListener('pointerdown', (e) => {
    if (!seekable() || e.button !== 0 || dragId !== null) return;
    e.preventDefault();
    el.focus({ preventScroll: true });
    dragId = e.pointerId;
    // A press on the overview strip (or a whole-track view) seeks through the whole track; one on
    // the zoomed view below seeks within the stretch it showed at the press.
    const rect = el.getBoundingClientRect();
    const strip = overviewHeight(rect.height || el.clientHeight, view.amount);
    const onStrip = strip > 0 && e.clientY - rect.top < strip + 2;
    dragWindow = view.amount > 0 && !onStrip ? mainWindow() : null;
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
      if (seconds !== duration) detail = new Float32Array(0);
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
    /** Finer peaks over the whole track, drawn when zoomed in (the overview peaks until they arrive). */
    setDetail(next: Float32Array) {
      detail = next;
      if (view.amount > 0) draw();
    },
    /**
     * Playing, the view zooms to 16 beats round the playhead; paused, back out to the whole track.
     * While playing at tempo the playhead keeps its colour; paused or scratching, it turns blue on a beat.
     */
    setPlaying(next: boolean) {
      if (next === playing) return;
      playing = next;
      retarget();
    },
    /** Zooms in close on the playhead while scratching (closer than playing), and back out after. */
    setZoomed,
    /** The track's beat grid, drawn as ticks; null hides them. */
    setBeats(next: WaveformBeats | null) {
      beats = next;
      el.toggleAttribute('data-beats', !!next);
      retarget();
      draw();
    },
  };
}
