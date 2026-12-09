import { describe, expect, it } from 'vitest';
import { decodeId3Genre, genreKey, id3v1Genre, joinGenres, splitGenres } from './genre';

describe('genre', () => {
  it('maps ID3v1 bytes to names', () => {
    expect(id3v1Genre(0)).toBe('Blues');
    expect(id3v1Genre(35)).toBe('House');
    expect(id3v1Genre(127)).toBe('Drum & Bass');
    expect(id3v1Genre(147)).toBe('Synthpop');
    expect(id3v1Genre(255)).toBeUndefined();
  });

  it('decodes TCON values', () => {
    expect(decodeId3Genre('(RX)(CR)')).toEqual(['Remix', 'Cover']);
    expect(decodeId3Genre('((Weird))')).toEqual(['(Weird))']);
    expect(decodeId3Genre('(999)')).toEqual([]);
  });

  it('splits and de-duplicates several genres in one field', () => {
    expect(splitGenres('House; Deep House / house, Techno')).toEqual(['House', 'Deep House', 'Techno']);
    expect(splitGenres('  ')).toEqual([]);
    expect(splitGenres(undefined)).toEqual([]);
    expect(joinGenres(['Disco', 'disco', 'Funk'])).toBe('Disco; Funk');
    expect(joinGenres([])).toBeUndefined();
  });

  it('folds spellings of one genre to one key', () => {
    const dnb = genreKey('Drum & Bass');
    expect(['Drum and Bass', 'drum n bass', 'DnB', 'D&B', 'Drum + Bass'].map(genreKey)).toEqual([dnb, dnb, dnb, dnb, dnb]);
    expect(genreKey('Hip-Hop')).toBe(genreKey('hip hop'));
    expect(genreKey('R&B')).toBe(genreKey('RnB'));
    expect(genreKey('Électronique')).toBe('electronique');
    expect(genreKey('House')).not.toBe(genreKey('Deep House'));
  });
});
