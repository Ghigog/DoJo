import { describe, expect, it } from 'vitest';
import { buildListing, formatSize } from './listing';

describe('buildListing', () => {
  it('puts folders first and drops non-audio files', () => {
    const l = buildListing(
      [{ name: 'Zed', path: '/Zed' }, { name: 'Abe', path: '/Abe' }],
      ['t.mp3', 'b.MP3', 'a.flac', 'n.txt', 'c.jpg', 'x.M4A', 'noext'].map((name) => ({ name, path: `/${name}`, size: 1 })),
    );
    expect(l.folders.map((f) => f.name)).toEqual(['Abe', 'Zed']);
    expect(l.files.map((f) => f.name)).toEqual(['a.flac', 'b.MP3', 't.mp3', 'x.M4A']);
  });
});

describe('formatSize', () => {
  it('formats bytes compactly', () => {
    expect(formatSize(512)).toBe('512 B');
    expect(formatSize(1536)).toBe('1.5 KB');
    expect(formatSize(8.4 * 1024 * 1024)).toBe('8.4 MB');
    expect(formatSize(-1)).toBe('');
  });
});
