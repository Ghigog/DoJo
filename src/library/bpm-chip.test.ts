import { describe, expect, it } from 'vitest';
import { READING_TEXT, albumChip, formatChange, inReach, tempoChangeTo, trackChip } from './bpm-chip';

describe('trackChip', () => {
  it('shows READING… until the BPM is known', () => {
    expect(trackChip(undefined, 126)).toMatchObject({ kind: 'reading', text: READING_TEXT });
  });

  it('says MATCH within 1 BPM of the other deck', () => {
    expect(trackChip(126, 126)).toMatchObject({ kind: 'match', text: '126 · MATCH' });
    expect(trackChip(125, 126)).toMatchObject({ kind: 'match' });
    expect(trackChip(127.4, 126.5)).toMatchObject({ kind: 'match', text: '127 · MATCH' });
  });

  it('shows the tempo change when the ±20% slider can reach it', () => {
    expect(trackChip(124, 126)).toMatchObject({ kind: 'fit', text: '124 · +1.6%' });
    expect(trackChip(130, 126)).toMatchObject({ kind: 'fit', text: '130 · −3.1%' });
    expect(trackChip(120, 129.6)).toMatchObject({ kind: 'fit', text: '120 · +8.0%' });
    expect(trackChip(105, 126)).toMatchObject({ kind: 'fit', text: '105 · +20.0%' });
    expect(trackChip(140, 126)).toMatchObject({ kind: 'fit', text: '140 · −10.0%' });
  });

  it('says OUT beyond ±20%', () => {
    expect(trackChip(100, 126)).toMatchObject({ kind: 'out', text: '100 · OUT' });
    expect(trackChip(160, 126)).toMatchObject({ kind: 'out' });
  });

  it('shows just the BPM without a peer, and a dash when none was found', () => {
    expect(trackChip(123.6, null)).toMatchObject({ kind: 'plain', text: '124' });
    expect(trackChip(null, 126)).toMatchObject({ kind: 'unknown', text: '—' });
  });

  it('has a spoken label', () => {
    expect(trackChip(130, 126).label).toBe('130 BPM, minus 3.1% tempo to match');
  });
});

describe('albumChip', () => {
  it('shows the known range, READING… while none is known', () => {
    expect(albumChip([undefined, undefined], 126)).toMatchObject({ kind: 'reading' });
    expect(albumChip([null], 126)).toMatchObject({ kind: 'unknown' });
    expect(albumChip([118, undefined, 124.4], null)).toMatchObject({ kind: 'plain', text: '118–124' });
    expect(albumChip([120, 120], null)).toMatchObject({ text: '120' });
  });

  it('turns tempo blue when any of the range is in reach', () => {
    expect(albumChip([96, 118], 126)).toMatchObject({ kind: 'fit' }); // 118 → +6.8%
    expect(albumChip([80, 100], 126)).toMatchObject({ kind: 'out' });
    expect(albumChip([100, 150], 126)).toMatchObject({ kind: 'fit' }); // spans the peer
  });
});

describe('helpers', () => {
  it('tempoChangeTo, inReach, formatChange', () => {
    expect(tempoChangeTo(100, 120)).toBeCloseTo(20);
    expect(inReach(100, 120)).toBe(true);
    expect(inReach(100, 120.5)).toBe(false);
    expect(formatChange(-0.04)).toBe('−0.0%');
    expect(formatChange(2)).toBe('+2.0%');
  });
});
