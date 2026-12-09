import { describe, expect, it } from 'vitest';
import { bytesReader, readTags } from './tags';
import { parseId3v1 } from './id3';
import { oggPackets } from './vorbis';
import {
  PNG,
  atom,
  concat,
  enc,
  flacFile,
  flacPicture,
  id3Frame,
  id3Tag,
  ilstItem,
  latin,
  oggFile,
  utf16bom,
  vorbisComment,
} from './fixtures';

const read = (b: Uint8Array) => readTags(bytesReader(b), b.length);
const text = (encoding: number, body: Uint8Array) => concat([encoding], body);

describe('readTags: ID3v2', () => {
  it('reads v2.3 text frames in latin1 and UTF-16, the track number and the front cover', async () => {
    const tag = id3Tag(3, [
      id3Frame(3, 'TIT2', text(0, latin('Night Shift'))),
      id3Frame(3, 'TPE1', text(1, utf16bom('Lola Ferro'))),
      id3Frame(3, 'TALB', text(0, latin('Night Bus Tapes'))),
      id3Frame(3, 'TRCK', text(0, latin('3/12'))),
      id3Frame(3, 'APIC', concat([0], latin('image/jpeg'), [0], [4], latin('back'), [0], [9, 9])),
      id3Frame(3, 'APIC', concat([0], latin('image/png'), [0], [3], latin('front'), [0], PNG)),
    ]);
    const tags = await read(concat(tag, new Uint8Array(200)));
    expect(tags).toEqual({
      title: 'Night Shift',
      artist: 'Lola Ferro',
      album: 'Night Bus Tapes',
      track: 3,
      cover: { mime: 'image/png', data: PNG },
    });
  });

  it('reads v2.4 synchsafe frame sizes, UTF-8 text and the album artist', async () => {
    const longTitle = 'x'.repeat(200); // > 127 bytes, so the synchsafe size matters
    const tag = id3Tag(4, [
      id3Frame(4, 'TIT2', text(3, enc(longTitle))),
      id3Frame(4, 'TPE2', text(3, enc('Sol & the Staples'))),
      id3Frame(4, 'TALB', text(3, enc('Café Tapes'))),
      id3Frame(4, 'TPOS', text(3, enc('2'))),
    ]);
    expect(await read(tag)).toEqual({ title: longTitle, albumArtist: 'Sol & the Staples', album: 'Café Tapes', disc: 2 });
  });

  it('reads v2.2 three-letter frames', async () => {
    const frame = (id: string, body: Uint8Array) => concat(latin(id), [0, 0, body.length], body);
    const tag = id3Tag(2, [frame('TT2', text(0, latin('Old One'))), frame('TP1', text(0, latin('Tin Can Radio')))]);
    expect(await read(tag)).toEqual({ title: 'Old One', artist: 'Tin Can Radio' });
  });

  it('falls back to ID3v1 at the end of the file', async () => {
    const v1 = new Uint8Array(128);
    v1.set(latin('TAG'), 0);
    v1.set(latin('Halfway'), 3);
    v1.set(latin('Kiko Brandt'), 33);
    v1.set(latin('Ink Drop'), 63);
    v1[126] = 7;
    v1[127] = 255; // no genre
    const file = concat(new Uint8Array(500), v1);
    expect(await read(file)).toEqual({ title: 'Halfway', artist: 'Kiko Brandt', album: 'Ink Drop', track: 7 });
    v1[127] = 127; // Drum & Bass
    expect((await read(concat(new Uint8Array(500), v1)))?.genre).toBe('Drum & Bass');
    expect(parseId3v1(new Uint8Array(10))).toEqual({});
  });
});

describe('readTags: genre', () => {
  it('reads ID3v2.3 numeric references and refinements', async () => {
    const genre = async (value: string) =>
      (await read(id3Tag(3, [id3Frame(3, 'TCON', text(0, latin(value)))])))?.genre;
    expect(await genre('(35)')).toBe('House');
    expect(await genre('18')).toBe('Techno');
    expect(await genre('(4)Eurodisco')).toBe('Eurodisco');
    expect(await genre('(35)(18)')).toBe('House; Techno');
    expect(await genre('Deep House')).toBe('Deep House');
  });

  it('reads every NUL-separated ID3v2.4 value, in UTF-8 and UTF-16', async () => {
    const utf8 = id3Tag(4, [id3Frame(4, 'TCON', text(3, concat(enc('House'), [0], enc('Techno'), [0])))]);
    expect((await read(utf8))?.genre).toBe('House; Techno');
    const wide = id3Tag(4, [id3Frame(4, 'TCON', text(1, concat(utf16bom('Garage'), [0, 0], utf16bom('Dubstep'))))]);
    expect((await read(wide))?.genre).toBe('Garage; Dubstep');
  });

  it('reads Vorbis GENRE entries and MP4 ©gen / gnre', async () => {
    const flac = flacFile([
      [0, new Uint8Array(34)],
      [4, vorbisComment(['TITLE=A', 'GENRE=Disco', 'genre=Funk'])],
    ]);
    expect((await read(flac))?.genre).toBe('Disco; Funk');
    const mp4 = (item: Uint8Array) =>
      concat(
        atom('ftyp', latin('M4A '), new Uint8Array(8)),
        atom('moov', atom('udta', atom('meta', new Uint8Array(4), atom('hdlr', new Uint8Array(25)), atom('ilst', item)))),
      );
    expect((await read(mp4(ilstItem('©gen', 1, enc('Afro House')))))?.genre).toBe('Afro House');
    expect((await read(mp4(ilstItem('gnre', 0, Uint8Array.from([0, 36])))))?.genre).toBe('House');
  });
});

describe('readTags: FLAC and Ogg', () => {
  it('reads Vorbis comments and the picture block', async () => {
    const file = flacFile([
      [0, new Uint8Array(34)],
      [4, vorbisComment(['TITLE=Paper Moon', 'artist=Mira Okafor', 'ALBUM=Saltwater', 'TRACKNUMBER=05'])],
      [6, flacPicture(3, 'image/png', PNG)],
    ]);
    expect(await read(file)).toEqual({
      title: 'Paper Moon',
      artist: 'Mira Okafor',
      album: 'Saltwater',
      track: 5,
      cover: { mime: 'image/png', data: PNG },
    });
  });

  it('reads Ogg Vorbis comments across several pages, with a base64 picture', async () => {
    const pic = btoa(String.fromCharCode(...flacPicture(3, 'image/png', PNG)));
    const comment = concat([3], latin('vorbis'), vorbisComment(['TITLE=Top Deck', `METADATA_BLOCK_PICTURE=${pic}`, 'X=' + 'y'.repeat(700)]), [1]);
    const file = oggFile([concat([1], latin('vorbis'), new Uint8Array(22)), comment, new Uint8Array(40)], 2);
    expect(oggPackets(file, 2)[1]).toEqual(comment);
    expect(await read(file)).toEqual({ title: 'Top Deck', cover: { mime: 'image/png', data: PNG } });
  });

  it('reads Opus tags', async () => {
    const file = oggFile([concat(latin('OpusHead'), new Uint8Array(11)), concat(latin('OpusTags'), vorbisComment(['ALBUM=Static']))]);
    expect(await read(file)).toEqual({ album: 'Static' });
  });
});

describe('readTags: MP4', () => {
  it('finds moov after mdat and reads the ilst items', async () => {
    const ilst = atom(
      'ilst',
      ilstItem('©nam', 1, enc('Rooftop')),
      ilstItem('©ART', 1, enc('Ruby Scissors')),
      ilstItem('©alb', 1, enc('Pinking Shears')),
      ilstItem('trkn', 0, Uint8Array.from([0, 0, 0, 4, 0, 10, 0, 0])),
      ilstItem('covr', 14, PNG),
    );
    const meta = atom('meta', new Uint8Array(4), atom('hdlr', new Uint8Array(25)), ilst);
    const file = concat(atom('ftyp', latin('M4A '), new Uint8Array(8)), atom('mdat', new Uint8Array(1000)), atom('moov', atom('udta', meta)));
    expect(await read(file)).toEqual({
      title: 'Rooftop',
      artist: 'Ruby Scissors',
      album: 'Pinking Shears',
      track: 4,
      cover: { mime: 'image/png', data: PNG },
    });
  });
});

describe('readTags: no tags', () => {
  it('returns null for untagged or broken files and never throws', async () => {
    expect(await read(new Uint8Array(300))).toBeNull();
    expect(await read(latin('ID3\u0004\u0000\u0000\u007f\u007f\u007f\u007f'))).toBeNull();
    expect(await read(new Uint8Array(0))).toBeNull();
  });
});
