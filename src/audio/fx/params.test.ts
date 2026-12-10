import { describe as group, expect, it } from 'vitest';
import {
  EFFECTS,
  describe,
  echoParams,
  filterParams,
  delayParams,
  flangerParams,
  phaserParams,
  reverbParams,
} from './params';

group('filterParams', () => {
  it('is open in the middle', () => {
    expect(filterParams(0.5, 1)).toEqual({ lowpass: 20000, highpass: 20, lowpassQ: 0.707, highpassQ: 0.707 });
    expect(filterParams(0.52, 1).lowpass).toBe(20000);
  });
  it('closes a low-pass to the left and opens a high-pass to the right, resonance on the moving one', () => {
    const left = filterParams(0, 1);
    expect(left.lowpass).toBeCloseTo(150);
    expect(left.lowpassQ).toBeCloseTo(12);
    expect(left.highpass).toBe(20);
    const right = filterParams(1, 0);
    expect(right.highpass).toBeCloseTo(8000);
    expect(right.highpassQ).toBeCloseTo(0.7);
    expect(right.lowpass).toBe(20000);
    expect(filterParams(0.25, 0).lowpass).toBeGreaterThan(filterParams(0.1, 0).lowpass);
  });
});

group('echoParams', () => {
  it('steps through beat lengths locked to the BPM', () => {
    expect(echoParams(0, 0, 120)).toMatchObject({ label: '1/16', seconds: 0.125 });
    expect(echoParams(0.5, 0, 120)).toMatchObject({ label: '1/4', seconds: 0.5 });
    expect(echoParams(1, 1, 120)).toMatchObject({ label: '1 bar', seconds: 2 });
    expect(echoParams(1, 1, 120).feedback).toBeCloseTo(0.85);
  });
  it('falls back to 120 BPM and never runs past the delay line', () => {
    expect(echoParams(0.5, 0, null).seconds).toBe(0.5);
    expect(echoParams(1, 0, 30).seconds).toBeLessThan(6);
  });
});

group('reverb and flanger', () => {
  it('steps reverb sizes and sweeps its tone', () => {
    expect(reverbParams(0, 0)).toMatchObject({ size: 0, decay: 0.5 });
    expect(reverbParams(1, 1).decay).toBe(5);
    expect(reverbParams(1, 1).tone).toBeCloseTo(16000);
  });
  it('flanger speeds up with X and deepens with Y', () => {
    expect(flangerParams(0, 0).rate).toBeCloseTo(0.05);
    expect(flangerParams(1, 0).rate).toBeCloseTo(5);
    expect(flangerParams(0, 1).sweep).toBeGreaterThan(flangerParams(0, 0).sweep);
  });
});

group('delay and phaser', () => {
  it('delay runs free from 20 ms to 1 s, whatever the BPM', () => {
    expect(delayParams(0, 0).seconds).toBeCloseTo(0.02);
    expect(delayParams(1, 1).seconds).toBeCloseTo(1);
    expect(delayParams(1, 1).feedback).toBeCloseTo(0.85);
    expect(describe('delay', 0, 0, 90).x).toBe('20 ms');
  });
  it('phaser speeds up with X and sweeps wider with Y', () => {
    expect(phaserParams(1, 0).rate).toBeCloseTo(5);
    expect(phaserParams(0, 1).swing).toBeGreaterThan(phaserParams(0, 0).swing);
  });
});

group('describe', () => {
  it('says what X and Y are set to for every effect', () => {
    for (const e of EFFECTS) {
      const d = describe(e.id, 0.8, 0.4, 128);
      expect(d.x.length).toBeGreaterThan(0);
      expect(d.y.length).toBeGreaterThan(0);
    }
    expect(describe('filter', 0.5, 0, null).x).toBe('Open');
    expect(describe('filter', 0, 0, null).x).toBe('LP 150');
    expect(describe('echo', 0.5, 0.4, 120)).toEqual({ x: '1/4', y: '40%' });
  });
});
