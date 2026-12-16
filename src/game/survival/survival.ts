// Survival mode (Nico): a points goal that keeps rising while the DJ mixes. Landed lines push the score up; drop
// under half the goal for too long and the set is over. Pure and clock-free: feed it `sample` with the snapshot
// time, the engine's set score and whether any deck plays.

/** Points a minute the goal rises by at the start. */
export const GOAL_RATE = 200;
/** Points a minute the rate itself climbs by, every minute: the longer you last, the faster it rises. */
export const GOAL_RAMP = 20;
/** Under this share of the goal is the danger zone. */
export const DANGER_SHARE = 0.5;
/** Seconds in a row in the danger zone before the set is over. */
export const DANGER_SECONDS = 300;
/** The first minute is a warm-up: time to load and start a track before the danger zone counts. */
export const WARMUP_SECONDS = 60;

/** The goal `seconds` after the clock started: GOAL_RATE a minute, the rate climbing GOAL_RAMP a minute. */
export function goalAt(seconds: number): number {
  const m = Math.max(0, seconds) / 60;
  return Math.round(GOAL_RATE * m + (GOAL_RAMP / 2) * m * m);
}

export type SurvivalPhase = 'off' | 'waiting' | 'running' | 'out';

export interface SurvivalView {
  phase: SurvivalPhase;
  /** Seconds since the first Play. */
  elapsed: number;
  /** Points banked since survival started. */
  score: number;
  goal: number;
  /** Under DANGER_SHARE of the goal. */
  danger: boolean;
  /** Seconds left in the danger zone before the set ends (DANGER_SECONDS while safe). */
  dangerLeft: number;
  /** The longest set survived, in seconds (kept in storage). */
  best: number;
  /** This set beat the best (shown on the out card). */
  newBest: boolean;
}

export interface SurvivalOptions {
  onChange?: (view: SurvivalView) => void;
  /** The set is over: the app stops the music and shows the card. */
  onOut?: (view: SurvivalView) => void;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
  /** Shorter warm-up and danger spans (seconds), for the end-to-end test; DANGER_SECONDS and WARMUP_SECONDS otherwise. */
  dangerSeconds?: number;
  warmupSeconds?: number;
}

const STORAGE_KEY = 'dojo.survival.v1';

export function createSurvival({
  onChange = () => {}, onOut = () => {}, storage, dangerSeconds = DANGER_SECONDS, warmupSeconds = WARMUP_SECONDS,
}: SurvivalOptions = {}) {
  let phase: SurvivalPhase = 'off';
  /** The engine's set score when survival started: only what is banked from then counts. */
  let base = 0;
  let startedAt = 0;
  let now = 0;
  let endedAt = 0;
  let score = 0;
  let dangerSince: number | null = null;
  let best = readBest();
  let newBest = false;

  function readBest(): number {
    try {
      const raw = storage?.getItem(STORAGE_KEY);
      const n = raw ? Number(JSON.parse(raw).best) : 0;
      return Number.isFinite(n) && n > 0 ? n : 0;
    } catch {
      return 0;
    }
  }

  function view(): SurvivalView {
    const end = phase === 'out' ? endedAt : now;
    const elapsed = phase === 'running' || phase === 'out' ? Math.max(0, end - startedAt) : 0;
    const goal = goalAt(elapsed);
    const inDanger = dangerSince !== null;
    return {
      phase,
      elapsed,
      score,
      goal,
      danger: inDanger,
      dangerLeft: inDanger ? Math.max(0, dangerSeconds - (end - (dangerSince as number))) : dangerSeconds,
      best,
      newBest,
    };
  }

  /** A whole second passed, or something else changed: tell the app. */
  let lastSent = '';
  function send(force = false) {
    const v = view();
    const key = `${v.phase}|${Math.floor(v.elapsed)}|${v.score}|${v.danger}|${Math.ceil(v.dangerLeft)}`;
    if (!force && key === lastSent) return;
    lastSent = key;
    onChange(v);
  }

  return {
    /** Starts a set: the clock waits for the first Play, the score counts from `setScore`. */
    start(setScore: number) {
      phase = 'waiting';
      base = setScore;
      score = 0;
      dangerSince = null;
      newBest = false;
      send(true);
    },
    stop() {
      if (phase === 'off') return;
      phase = 'off';
      dangerSince = null;
      send(true);
    },
    isOn: () => phase === 'waiting' || phase === 'running',
    /** The out card is up (the set ended and hasn't been dismissed). */
    isOut: () => phase === 'out',
    view,
    /** About 30 times a second: the snapshot's time, the engine's set score, and whether any deck plays. */
    sample(t: number, setScore: number, playing: boolean) {
      now = t;
      if (phase === 'waiting') {
        if (!playing) return;
        phase = 'running';
        startedAt = t;
      }
      if (phase !== 'running') return;
      score = Math.max(0, setScore - base);
      const goal = goalAt(t - startedAt);
      if (t - startedAt >= warmupSeconds && score < goal * DANGER_SHARE) {
        if (dangerSince === null) dangerSince = t;
      } else {
        dangerSince = null;
      }
      if (dangerSince !== null && t - dangerSince >= dangerSeconds) {
        phase = 'out';
        endedAt = t;
        const lasted = t - startedAt;
        newBest = lasted > best;
        if (newBest) {
          best = lasted;
          try {
            storage?.setItem(STORAGE_KEY, JSON.stringify({ best }));
          } catch {
            // Private mode or full storage: the best just isn't kept.
          }
        }
        send(true);
        onOut(view());
        return;
      }
      send();
    },
  };
}

export type Survival = ReturnType<typeof createSurvival>;

/** "3:07" from seconds. */
export function clockWords(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
