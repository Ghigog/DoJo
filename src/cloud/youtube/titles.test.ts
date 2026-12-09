import { describe, expect, it } from 'vitest';
import { channelArtist, cleanVideoTitle, videoTrackInfo } from './titles';

describe('YouTube titles', () => {
  it('splits "Artist - Title" and drops video noise', () => {
    expect(videoTrackInfo('Lola Ferro - Night Shift (Official Video)')).toEqual({ artist: 'Lola Ferro', title: 'Night Shift' });
    expect(videoTrackInfo('Kiko Brandt – Halfway [Official Audio]', { channel: 'Someone' })).toEqual({ artist: 'Kiko Brandt', title: 'Halfway' });
    expect(videoTrackInfo('Mira Okafor | Café (Lyrics)')).toEqual({ artist: 'Mira Okafor', title: 'Café' });
  });

  it('keeps remixes and mixes in the title', () => {
    expect(videoTrackInfo('Lola Ferro - Night Shift (Kiko Remix)').title).toBe('Night Shift (Kiko Remix)');
    expect(cleanVideoTitle('Boiler Room Set (Extended Mix) [HD]')).toBe('Boiler Room Set (Extended Mix)');
  });

  it('falls back to the artist field, then the channel', () => {
    expect(videoTrackInfo('Night Shift', { artist: 'Lola Ferro', channel: 'Label' })).toEqual({ title: 'Night Shift', artist: 'Lola Ferro' });
    expect(videoTrackInfo('Night Shift', { channel: 'Lola Ferro - Topic' })).toEqual({ title: 'Night Shift', artist: 'Lola Ferro' });
    expect(videoTrackInfo('A - B - C')).toEqual({ title: 'A - B - C' });
    expect(videoTrackInfo('Untitled')).toEqual({ title: 'Untitled' });
  });

  it('cleans channel names', () => {
    expect(channelArtist('LolaFerroVEVO')).toBe('LolaFerro');
    expect(channelArtist('Kiko Brandt Official')).toBe('Kiko Brandt');
    expect(channelArtist('')).toBeUndefined();
  });
});
