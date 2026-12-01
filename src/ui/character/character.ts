import { REST_POSE, poseForLevel, reducedPose, type Pose } from './pose';
import './character.css';

export interface CharacterOptions {
  getLevel: () => number;
  isPlaying: () => boolean;
}

// Original character: a round paper "bean" with ears, eyes and a smile.
// Flat fills only, white edge via stroke; the shadow is CSS drop-shadow.
const SVG = `
<svg viewBox="0 0 120 140" width="100%" height="100%" aria-hidden="true" focusable="false">
  <g class="dojo-character__body" stroke="var(--color-paper)" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">
    <path d="M22 52 L14 14 L48 34 Z" fill="var(--color-tool-crossfader)"/>
    <path d="M98 52 L106 14 L72 34 Z" fill="var(--color-tool-crossfader)"/>
    <path d="M36 128 Q30 112 44 108 L50 126 Z" fill="var(--color-tool-volume)"/>
    <path d="M84 128 Q90 112 76 108 L70 126 Z" fill="var(--color-tool-volume)"/>
    <path d="M60 22 C98 22 112 52 108 84 C104 116 84 130 60 130 C36 130 16 116 12 84 C8 52 22 22 60 22 Z" fill="var(--color-tool-tempo)"/>
    <path d="M34 92 C40 118 80 118 86 92 C70 100 50 100 34 92 Z" fill="var(--color-tool-cue)"/>
  </g>
  <circle cx="44" cy="64" r="10" fill="var(--color-paper)"/>
  <circle cx="76" cy="64" r="10" fill="var(--color-paper)"/>
  <circle cx="46" cy="66" r="5" fill="var(--color-ink)"/>
  <circle cx="74" cy="66" r="5" fill="var(--color-ink)"/>
  <path d="M50 84 Q60 94 70 84" fill="none" stroke="var(--color-ink)" stroke-width="4" stroke-linecap="round"/>
</svg>`;

function toTransform(p: Pose): string {
  return `translateY(${p.y.toFixed(1)}px) rotate(${p.rotate}deg) scale(${p.scaleX.toFixed(3)}, ${p.scaleY.toFixed(3)})`;
}

export function createCharacter({ getLevel, isPlaying }: CharacterOptions) {
  const el = document.createElement('div');
  el.className = 'dojo-character';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = SVG;

  const reduceQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let frame = 0;
  let last = '';

  function tick(now: number) {
    const playing = isPlaying();
    const pose = reduceQuery?.matches ? reducedPose(playing, now) : poseForLevel(getLevel(), playing);
    const transform = toTransform(pose);
    if (transform !== last) {
      el.style.transform = transform;
      last = transform;
    }
    frame = requestAnimationFrame(tick);
  }

  el.style.transform = toTransform(REST_POSE);
  frame = requestAnimationFrame(tick);

  return {
    el,
    destroy() {
      cancelAnimationFrame(frame);
      frame = 0;
    },
  };
}
