import { base64ToBytes, clean, latin1, leadingNumber, u32be, u32le, utf8, type RangeReader } from './bytes';
import { joinGenres } from '../genre';
import type { CoverImage, TrackTags } from './types';

/** Parses a FLAC PICTURE block body; also the decoded METADATA_BLOCK_PICTURE of Ogg files. */
export function parseFlacPicture(b: Uint8Array): { type: number; image: CoverImage } | null {
  if (b.length < 32) return null;
  const type = u32be(b, 0);
  const mimeLen = u32be(b, 4);
  let i = 8;
  const mime = latin1(b.subarray(i, i + mimeLen)).toLowerCase() || 'image/jpeg';
  i += mimeLen;
  const descLen = u32be(b, i);
  i += 4 + descLen + 16; // description, then width, height, depth, colours
  const dataLen = u32be(b, i);
  i += 4;
  const data = b.subarray(i, i + dataLen);
  return data.length ? { type, image: { mime, data } } : null;
}

/** Parses a Vorbis comment block (no framing byte, no packet prefix). */
export function parseVorbisComment(b: Uint8Array): TrackTags {
  const out: TrackTags = {};
  if (b.length < 8) return out;
  let i = 4 + u32le(b, 0); // vendor string
  const count = u32le(b, i);
  i += 4;
  let picture: { type: number; image: CoverImage } | null = null;
  const genres: string[] = [];
  for (let n = 0; n < count && i + 4 <= b.length; n++) {
    const len = u32le(b, i);
    i += 4;
    const entry = b.subarray(i, i + len);
    i += len;
    const eq = entry.indexOf(0x3d); // '='
    if (eq < 0) continue;
    const key = latin1(entry.subarray(0, eq)).toUpperCase();
    const raw = entry.subarray(eq + 1);
    if (key === 'METADATA_BLOCK_PICTURE') {
      try {
        const pic = parseFlacPicture(base64ToBytes(latin1(raw)));
        if (pic && (!picture || (pic.type === 3 && picture.type !== 3))) picture = pic;
      } catch {
        /* bad base64: ignore the picture */
      }
      continue;
    }
    const value = clean(utf8(raw));
    switch (key) {
      case 'TITLE':
        out.title ??= value;
        break;
      case 'ARTIST':
        out.artist ??= value;
        break;
      case 'ALBUMARTIST':
      case 'ALBUM ARTIST':
        out.albumArtist ??= value;
        break;
      case 'ALBUM':
        out.album ??= value;
        break;
      case 'TRACKNUMBER':
        out.track ??= leadingNumber(value);
        break;
      case 'DISCNUMBER':
        out.disc ??= leadingNumber(value);
        break;
      case 'GENRE':
        if (value) genres.push(value);
        break;
    }
  }
  const genre = joinGenres(genres);
  if (genre) out.genre = genre;
  if (picture) out.cover = picture.image;
  return out;
}

/** Reads FLAC metadata blocks starting at `offset` (where "fLaC" is). */
export async function readFlac(read: RangeReader, offset: number): Promise<TrackTags> {
  const out: TrackTags = {};
  let i = offset + 4;
  for (let guard = 0; guard < 128; guard++) {
    const h = await read(i, 4);
    if (h.length < 4) break;
    const last = (h[0] & 0x80) !== 0;
    const type = h[0] & 0x7f;
    const len = (h[1] << 16) + (h[2] << 8) + h[3];
    if (type === 4) {
      const comment = parseVorbisComment(await read(i + 4, len));
      const cover = out.cover ?? comment.cover;
      Object.assign(out, comment);
      if (cover) out.cover = cover;
    } else if (type === 6 && !out.cover) {
      const pic = parseFlacPicture(await read(i + 4, len));
      if (pic) out.cover = pic.image;
    }
    i += 4 + len;
    if (last) break;
  }
  return out;
}

/** Reassembles the first `count` Ogg packets of the first logical stream in `b`. */
export function oggPackets(b: Uint8Array, count: number): Uint8Array[] {
  const packets: Uint8Array[] = [];
  let current: number[] = [];
  let i = 0;
  while (i + 27 <= b.length && packets.length < count) {
    if (latin1(b.subarray(i, i + 4)) !== 'OggS') break;
    const segments = b[i + 26];
    const table = b.subarray(i + 27, i + 27 + segments);
    let p = i + 27 + segments;
    for (const lace of table) {
      const chunk = b.subarray(p, p + lace);
      for (const x of chunk) current.push(x);
      p += lace;
      if (lace < 255) {
        packets.push(Uint8Array.from(current));
        current = [];
        if (packets.length >= count) break;
      }
    }
    i = p;
  }
  return packets;
}

/** Ogg Vorbis or Opus comments from the head of the file. */
export function parseOgg(head: Uint8Array): TrackTags {
  const [, comment] = oggPackets(head, 2);
  if (!comment) return {};
  if (comment[0] === 3 && latin1(comment.subarray(1, 7)) === 'vorbis') return parseVorbisComment(comment.subarray(7));
  if (latin1(comment.subarray(0, 8)) === 'OpusTags') return parseVorbisComment(comment.subarray(8));
  return {};
}
