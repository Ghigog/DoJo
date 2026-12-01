import { REST_POSE, poseForLevel, reducedPose, type Pose } from './pose';
import './character.css';

export interface CharacterOptions {
  getLevel: () => number;
  isPlaying: () => boolean;
}

// Original character: the coach, a paper-cutout cat in a bucket hat, hoodie and headphones.
// Flat fills with ink outlines; the hard cut-paper shadow is a CSS drop-shadow.
const SVG = `
<svg viewBox="0 0 160 180" width="100%" height="100%" aria-hidden="true" focusable="false">
  <g transform="rotate(-4 80 100)" stroke="var(--color-ink)" stroke-width="3" stroke-linejoin="round">
    <path d="M28 180 Q32 126 80 120 Q128 126 132 180 Z" fill="var(--color-tool-tempo)"/>
    <path d="M66 128 L62 160 M94 128 L98 160" stroke="var(--color-card)" stroke-linecap="round"/>
    <rect x="60" y="150" width="40" height="18" fill="var(--color-tool-volume)"/>
    <ellipse cx="80" cy="82" rx="54" ry="46" fill="var(--color-card)"/>
    <path d="M46 50 Q50 14 80 12 Q110 14 114 50 Z" fill="var(--color-brand)"/>
    <path d="M24 52 Q80 34 136 52 Q80 66 24 52 Z" fill="var(--color-brand)"/>
    <path d="M26 58 L24 16 L58 42 Z" fill="var(--color-card)"/>
    <path d="M32 50 L31 28 L48 42 Z" fill="var(--color-tool-eq)" stroke-width="2"/>
    <path d="M134 58 L136 16 L102 42 Z" fill="var(--color-card)"/>
    <path d="M128 50 L129 28 L112 42 Z" fill="var(--color-tool-eq)" stroke-width="2"/>
    <rect x="18" y="72" width="16" height="28" fill="var(--color-tool-volume)"/>
    <rect x="126" y="72" width="16" height="28" fill="var(--color-tool-volume)"/>
    <g stroke="none">
      <ellipse cx="62" cy="86" rx="6" ry="8" fill="var(--color-ink)"/>
      <ellipse cx="98" cy="86" rx="6" ry="8" fill="var(--color-ink)"/>
      <circle cx="64" cy="83" r="2" fill="var(--color-card)"/>
      <circle cx="100" cy="83" r="2" fill="var(--color-card)"/>
      <ellipse cx="50" cy="102" rx="8" ry="4.5" fill="var(--color-tool-eq)"/>
      <ellipse cx="110" cy="102" rx="8" ry="4.5" fill="var(--color-tool-eq)"/>
    </g>
    <path d="M72 100 Q76 106 80 100 Q84 106 88 100" fill="none" stroke-linecap="round"/>
  </g>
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
