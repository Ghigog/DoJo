import { describe, expect, it, vi } from 'vitest';
import { createMusicBrainzLookup, pickArtist, titleCase, topGenres } from './musicbrainz';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('MusicBrainz genre lookup', () => {
  it('picks only a hit with the same name or alias and a strong score', () => {
    const hits = [
      { id: '1', name: 'Daft Punk Tribute', score: 100 },
      { id: '2', name: 'The Blessed Madonna', score: 95 },
      { id: '3', name: 'Kiko', score: 60 },
      { id: '4', name: 'Something', score: 90, aliases: [{ name: 'Lola Ferro' }] },
    ];
    expect(pickArtist(hits, 'Blessed Madonna')?.id).toBe('2');
    expect(pickArtist(hits, 'lola ferro')?.id).toBe('4');
    expect(pickArtist(hits, 'Kiko')).toBeNull();
    expect(pickArtist(hits, 'Daft Punk')).toBeNull();
    expect(pickArtist(hits, '  ')).toBeNull();
  });

  it('keeps the strongest genres, title-cased', () => {
    expect(
      topGenres([
        { name: 'house', count: 3 },
        { name: 'drum and bass', count: 9 },
        { name: 'uk garage', count: 5 },
        { name: 'downvoted', count: 0 },
      ]),
    ).toEqual(['Drum and Bass', 'UK Garage']);
    expect(titleCase('hip-hop')).toBe('Hip-Hop');
    expect(titleCase('r&b')).toBe('R&B');
  });

  it('searches, then fetches the artist genres; null when not found', async () => {
    const fetch = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes('/artist/?query=')) {
        return json({ artists: u.includes('Nobody') ? [] : [{ id: 'mbid-1', name: 'Lola Ferro', score: 100 }] });
      }
      return json({ genres: [{ name: 'deep house', count: 4 }] });
    });
    const lookup = createMusicBrainzLookup({ fetch: fetch as unknown as typeof globalThis.fetch });
    expect(await lookup('Lola Ferro')).toEqual(['Deep House']);
    expect(String(fetch.mock.calls[0][0])).toBe(
      'https://musicbrainz.org/ws/2/artist/?query=artist%3A%22Lola%20Ferro%22&limit=5&fmt=json',
    );
    expect(String(fetch.mock.calls[1][0])).toBe('https://musicbrainz.org/ws/2/artist/mbid-1?inc=genres&fmt=json');
    expect(await lookup('Nobody')).toBeNull();
    const down = createMusicBrainzLookup({ fetch: (async () => json({}, 503)) as typeof globalThis.fetch });
    await expect(down('Lola Ferro')).rejects.toThrow('503');
  });
});
