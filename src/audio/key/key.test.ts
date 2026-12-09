import { describe, expect, it } from 'vitest';
import {
  analyseKey,
  camelot,
  chromagram,
  harmonicMatch,
  keyFromCamelot,
  keyFromChroma,
  keyName,
  monoDownsampled,
  type MusicalKey,
} from './key';

const SR = 44100;
const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** A fake AudioBuffer of sine tones: each note with its weight, for `seconds`. */
function tones(notes: [number, number][], seconds = 6): AudioBuffer {
  const length = SR * seconds;
  const data = new Float32Array(length);
  for (const [midi, weight] of notes) {
    const w = (2 * Math.PI * midiHz(midi)) / SR;
    for (let i = 0; i < length; i++) data[i] += weight * Math.sin(w * i);
  }
  return { numberOfChannels: 1, sampleRate: SR, length, duration: seconds, getChannelData: () => data } as unknown as AudioBuffer;
}

describe('key detection', () => {
  it('names keys on the Camelot wheel', () => {
    const k = (tonic: number, mode: MusicalKey['mode']) => camelot({ tonic, mode });
    expect(k(0, 'major')).toBe('8B'); // C
    expect(k(9, 'minor')).toBe('8A'); // Am
    expect(k(7, 'major')).toBe('9B'); // G
    expect(k(4, 'minor')).toBe('9A'); // Em
    expect(k(11, 'major')).toBe('1B'); // B
    expect(k(8, 'minor')).toBe('1A'); // G♯m
    expect(keyName({ tonic: 3, mode: 'major' })).toBe('E♭ major');
    for (let t = 0; t < 12; t++) {
      for (const mode of ['major', 'minor'] as const) expect(keyFromCamelot(camelot({ tonic: t, mode }))).toEqual({ tonic: t, mode });
    }
    expect(keyFromCamelot('13A')).toBeNull();
  });

  it('says which keys mix', () => {
    expect(harmonicMatch('8A', '8A')).toBe('same');
    expect(harmonicMatch('8A', '8B')).toBe('near'); // relative major
    expect(harmonicMatch('8A', '9A')).toBe('near');
    expect(harmonicMatch('12B', '1B')).toBe('near'); // wraps
    expect(harmonicMatch('8A', '10A')).toBeNull();
    expect(harmonicMatch('8A', '9B')).toBeNull();
    expect(harmonicMatch(null, '8A')).toBeNull();
  });

  it('matches profiles: a C major scale weighted to C, E, G is C major', () => {
    const chroma = [6, 0, 2, 0, 5, 2, 0, 5, 0, 2, 0, 2];
    expect(keyFromChroma(chroma)).toMatchObject({ tonic: 0, mode: 'major' });
    expect(keyFromChroma(new Array(12).fill(0))).toBeNull();
  });

  it('builds a chromagram whose peaks are the notes played', () => {
    const { samples, sampleRate } = monoDownsampled(tones([[57, 1], [64, 0.6]], 3)); // A3, E4
    const chroma = chromagram(samples, sampleRate);
    const top = chroma.map((v, i) => [v, i] as const).sort((a, b) => b[0] - a[0]).slice(0, 2).map(([, i]) => i);
    expect(top.sort()).toEqual([4, 9]);
  });

  it('finds A minor and G major in synthetic chords', async () => {
    // A minor: A2, A3, C4, E4, with the tonic loudest.
    expect(await analyseKey(tones([[45, 1], [57, 1], [60, 0.7], [64, 0.7], [62, 0.2], [59, 0.2]]))).toBe('8A');
    // G major: G2, G3, B3, D4 and a little C and A.
    expect(await analyseKey(tones([[43, 1], [55, 1], [59, 0.7], [62, 0.7], [60, 0.2], [57, 0.2]]))).toBe('9B');
  });

  it('gives up on silence', async () => {
    expect(await analyseKey(tones([], 2))).toBeNull();
  });
});
