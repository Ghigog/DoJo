import { describe, expect, it } from 'vitest';
import { MIX_ENTRIES, formatDuration, isMix, linkPath, parseYouTubeLink, playlistUrl, videoIdOf } from './links';

describe('parseYouTubeLink', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'video', 'dQw4w9WgXcQ'],
    ['youtube.com/watch?v=dQw4w9WgXcQ&t=42s', 'video', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ?si=abc', 'video', 'dQw4w9WgXcQ'],
    ['https://m.youtube.com/shorts/dQw4w9WgXcQ', 'video', 'dQw4w9WgXcQ'],
    ['https://music.youtube.com/watch?v=dQw4w9WgXcQ', 'video', 'dQw4w9WgXcQ'],
    ['  dQw4w9WgXcQ  ', 'video', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI', 'playlist', 'PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI'],
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabcdefghij', 'playlist', 'PLabcdefghij'],
    ['https://music.youtube.com/playlist?list=OLAK5uy_abc-DEF_123', 'playlist', 'OLAK5uy_abc-DEF_123'],
  ])('reads %s', (text, kind, id) => {
    expect(parseYouTubeLink(text)).toEqual({ kind, id });
  });

  it("opens YouTube's own Mix as a playlist", () => {
    expect(parseYouTubeLink('https://www.youtube.com/watch?v=14e_Z0v-n_8&list=RD14e_Z0v-n_8&start_radio=1')).toEqual({
      kind: 'playlist',
      id: 'RD14e_Z0v-n_8',
    });
  });

  it('reads a Mix from its seed video, a playlist from its playlist page', () => {
    expect(isMix('RD14e_Z0v-n_8')).toBe(true);
    expect(isMix('PLabcdefghij')).toBe(false);
    expect(playlistUrl('RD14e_Z0v-n_8')).toBe('https://www.youtube.com/watch?v=14e_Z0v-n_8&list=RD14e_Z0v-n_8');
    expect(playlistUrl('RDAMVM14e_Z0v-n_8')).toBe('https://www.youtube.com/watch?v=14e_Z0v-n_8&list=RDAMVM14e_Z0v-n_8');
    expect(playlistUrl('RDMM')).toBe('https://www.youtube.com/playlist?list=RDMM');
    expect(playlistUrl('PLabcdefghij')).toBe('https://www.youtube.com/playlist?list=PLabcdefghij');
    expect(MIX_ENTRIES).toBe(25);
  });

  it.each([
    '',
    'hello',
    'https://evil.example/watch?v=dQw4w9WgXcQ',
    'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com/channel/UC123',
    'javascript:alert(1)',
    'https://www.youtube.com/playlist?list=PL;rm -rf',
  ])('rejects %j', (text) => {
    expect(parseYouTubeLink(text)).toBeNull();
  });
});

describe('paths', () => {
  it('maps links to paths and files back to video ids', () => {
    expect(linkPath({ kind: 'playlist', id: 'PLx1' })).toBe('/playlist/PLx1');
    expect(videoIdOf('/playlist/PLx1/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(videoIdOf('/playlist/PLx1')).toBeNull();
  });

  it('formats durations', () => {
    expect(formatDuration(187)).toBe('3:07');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatDuration(null)).toBe('');
  });
});
