import { REST_POSE, poseForLevel, reducedPose, type Pose } from './pose';
import {
  CSS_PALETTE,
  coachSvg,
  confettiPieces,
  confettoMarkup,
  detailForSize,
  faceMarkup,
  type Detail,
  type Mood,
} from './coach-svg';
import type { Group } from '../../game/tricks/catalog';
import './character.css';

export type { Detail, Mood } from './coach-svg';

export interface CharacterOptions {
  getLevel: () => number;
  isPlaying: () => boolean;
  /** Detail tier, or 'auto' (default) to pick it from the rendered height. */
  detail?: Detail | 'auto';
  mood?: Mood;
  /** The Teach me group whose colour the jacket wears (`beltFor`); null or omitted is white. */
  belt?: Group | null;
  /** A tap on the coach (it calls a trick); without it the coach is pure decoration. */
  onTap?: () => void;
}

/** How long the celebrate confetti stays in the DOM (the CSS animation is a little shorter). */
export const CONFETTI_MS = 1100;

// Original character: the coach, a paper-cutout cat in a bucket hat, hoodie and headphones.
// Drawn as a die-cut sticker (card-white border, hard ink shadow) with an ink layer shadow
// under each cut piece; see coach-svg.ts for the pieces.

function toTransform(p: Pose): string {
  return `translateY(${p.y.toFixed(1)}px) rotate(${p.rotate}deg) scale(${p.scaleX.toFixed(3)}, ${p.scaleY.toFixed(3)})`;
}

export function createCharacter({ getLevel, isPlaying, detail: detailOption = 'auto', mood: initialMood = 'neutral', belt = null, onTap }: CharacterOptions) {
  const el = document.createElement('div');
  el.className = 'dojo-character';
  if (onTap) {
    // Not focusable: the keys already have the decks; a click or tap on the coach asks for a call.
    el.classList.add('is-tappable');
    el.addEventListener('click', () => onTap());
  }
  el.setAttribute('aria-hidden', 'true');

  /** The jacket's colour: a data attribute that character.css turns into `--coach-jacket`. */
  function setBelt(next: Group | null) {
    if (next) el.dataset.belt = next;
    else delete el.dataset.belt;
  }
  setBelt(belt);

  const reduceQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const reduced = () => reduceQuery?.matches === true;

  let detail: Detail = detailOption === 'auto' ? 'full' : detailOption;
  let auto = detailOption === 'auto';
  let mood: Mood = initialMood;
  let shades = false;
  let confettiTimer: ReturnType<typeof setTimeout> | undefined;

  function render() {
    el.innerHTML = coachSvg({ detail, mood, shades });
    el.dataset.detail = detail;
    el.dataset.mood = mood;
  }

  function face(): SVGGElement | null {
    return el.querySelector('.coach-face');
  }

  function clearConfetti() {
    clearTimeout(confettiTimer);
    confettiTimer = undefined;
    const layer = el.querySelector('.coach-confetti');
    if (layer) layer.innerHTML = '';
  }

  function burst() {
    clearConfetti();
    if (reduced()) return; // reduced motion: the star eyes carry it, no falling paper
    const layer = el.querySelector('.coach-confetti');
    if (!layer) return;
    layer.innerHTML = confettiPieces(CSS_PALETTE)
      .map((c, i) => {
        // Each slip flies out from the coach's middle, then drifts down and fades.
        const fromX = ((80 - c.x) * 0.7).toFixed(1);
        const fromY = ((96 - c.y) * 0.7).toFixed(1);
        const spin = i % 2 === 0 ? 90 : -90;
        const style = `--from-x:${fromX}px;--from-y:${fromY}px;--spin:${spin}deg;--delay:${i * 30}ms`;
        return `<g class="coach-confetto" style="${style}">${confettoMarkup(c, CSS_PALETTE.ink)}</g>`;
      })
      .join('');
    confettiTimer = setTimeout(clearConfetti, CONFETTI_MS);
  }

  /** Swap only the face layer; the seven cut pieces never move, so the silhouette holds mid-bob. */
  function setMood(next: Mood) {
    const g = face();
    const changed = next !== mood;
    mood = next;
    el.dataset.mood = mood;
    if (g && changed) {
      g.innerHTML = faceMarkup(mood, detail);
      g.setAttribute('data-mood', mood);
      if (reduced()) {
        // A --motion-fast fade in place of any movement.
        g.classList.add('is-entering');
        void g.getBoundingClientRect();
        g.classList.remove('is-entering');
      }
    }
    if (next === 'celebrate') burst();
    // A good thing hops, a bad one shakes its head; neutral just settles. Restarted each time, even for the same mood.
    const react = next === 'cheer' || next === 'celebrate' ? 'bounce' : next === 'hmm' ? 'shake' : null;
    if (react) {
      delete el.dataset.react;
      void el.getBoundingClientRect();
      el.dataset.react = react;
    }
  }

  /** Sunglasses on (they drop down over his eyes) while he mixes by himself, off when he hands back. */
  function setShades(on: boolean) {
    if (on === shades) return;
    shades = on;
    el.toggleAttribute('data-shades', on);
    clearConfetti();
    render();
  }

  function setDetail(next: Detail | 'auto') {
    auto = next === 'auto';
    const tier = next === 'auto' ? detailForSize(el.getBoundingClientRect().height || Infinity) : next;
    if (tier === detail && el.firstChild) return;
    detail = tier;
    clearConfetti();
    render();
  }

  render();

  let observer: ResizeObserver | undefined;
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver((entries) => {
      if (!auto) return;
      const height = entries[entries.length - 1]?.contentRect.height ?? 0;
      if (height <= 0) return; // not laid out yet (hidden or detached)
      const tier = detailForSize(height);
      if (tier !== detail) {
        detail = tier;
        clearConfetti();
        render();
      }
    });
    observer.observe(el);
  }

  let frame = 0;
  let last = '';

  function tick(now: number) {
    const playing = isPlaying();
    const pose = reduced() ? reducedPose(playing, now) : poseForLevel(getLevel(), playing);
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
    setMood,
    setDetail,
    setBelt,
    setShades,
    hasShades: () => shades,
    getBelt: () => (el.dataset.belt as Group | undefined) ?? null,
    getMood: () => mood,
    getDetail: () => detail,
    destroy() {
      cancelAnimationFrame(frame);
      frame = 0;
      observer?.disconnect();
      clearConfetti();
    },
  };
}
