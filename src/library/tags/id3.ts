import { clean, latin1, leadingNumber, synchsafe, u24be, u32be, ascii, type RangeReader } from './bytes';
import { decodeId3Genre, id3v1Genre, joinGenres } from '../genre';
import type { CoverImage, TrackTags } from './types';

/** Size of the ID3v2 tag at the start of `head` (header and footer included), or 0. */
export function id3v2Size(head: Uint8Array): number {
  if (head.length < 10 || ascii(head, 0, 3) !== 'ID3') return 0;
  const footer = head[5] & 0x10 ? 10 : 0;
  return 10 + synchsafe(head, 6) + footer;
}

function unsync(b: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < b.length; i++) {
    out.push(b[i]);
    if (b[i] === 0xff && b[i + 1] === 0x00) i++;
  }
  return Uint8Array.from(out);
}

function decodeUtf16(b: Uint8Array, bigEndian: boolean): string {
  let s = '';
  for (let i = 0; i + 1 < b.length; i += 2) {
    s += String.fromCharCode(bigEndian ? (b[i] << 8) | b[i + 1] : b[i] | (b[i + 1] << 8));
  }
  return s;
}

/** Decodes ID3 text in `encoding` (0 latin1, 1 UTF-16+BOM, 2 UTF-16BE, 3 UTF-8). */
function decodeText(encoding: number, b: Uint8Array): string {
  if (encoding === 1) {
    if (b[0] === 0xfe && b[1] === 0xff) return decodeUtf16(b.subarray(2), true);
    if (b[0] === 0xff && b[1] === 0xfe) return decodeUtf16(b.subarray(2), false);
    return decodeUtf16(b, false);
  }
  if (encoding === 2) return decodeUtf16(b, true);
  if (encoding === 3) return new TextDecoder('utf-8').decode(b);
  return latin1(b);
}

/** Index just past the NUL terminator for this encoding, starting at `from`. */
function afterTerminator(b: Uint8Array, from: number, encoding: number): number {
  const wide = encoding === 1 || encoding === 2;
  if (!wide) {
    const i = b.indexOf(0, from);
    return i < 0 ? b.length : i + 1;
  }
  for (let i = from; i + 1 < b.length; i += 2) if (b[i] === 0 && b[i + 1] === 0) return i + 2;
  return b.length;
}

function textFrame(data: Uint8Array): string | undefined {
  if (data.length < 1) return undefined;
  const encoding = data[0];
  const body = data.subarray(1);
  // v2.4 may hold several values separated by NULs; the first is the one we show.
  const end = afterTerminator(body, 0, encoding);
  const wide = encoding === 1 || encoding === 2;
  const first = end < body.length ? body.subarray(0, end - (wide ? 2 : 1)) : body;
  return clean(decodeText(encoding, first));
}

/** Every value of a text frame (v2.4 separates several with NULs). */
function textValues(data: Uint8Array): string[] {
  if (data.length < 1) return [];
  const encoding = data[0];
  const body = data.subarray(1);
  const wide = encoding === 1 || encoding === 2;
  const out: string[] = [];
  for (let start = 0; start < body.length; ) {
    const end = afterTerminator(body, start, encoding);
    const terminated = wide ? body[end - 1] === 0 && body[end - 2] === 0 : body[end - 1] === 0;
    const value = clean(decodeText(encoding, body.subarray(start, terminated ? end - (wide ? 2 : 1) : end)));
    if (value) out.push(value);
    start = end;
  }
  return out;
}

function pictureFrame(data: Uint8Array, v22: boolean): { type: number; image: CoverImage } | null {
  if (data.length < 4) return null;
  const encoding = data[0];
  let i: number;
  let mime: string;
  if (v22) {
    const fmt = ascii(data, 1, 4).toLowerCase();
    mime = fmt === 'png' ? 'image/png' : 'image/jpeg';
    i = 4;
  } else {
    const end = data.indexOf(0, 1);
    if (end < 0) return null;
    mime = latin1(data.subarray(1, end)).toLowerCase() || 'image/jpeg';
    if (!mime.includes('/')) mime = `image/${mime === 'jpg' ? 'jpeg' : mime}`;
    i = end + 1;
  }
  const type = data[i];
  i = afterTerminator(data, i + 1, encoding);
  const image = data.subarray(i);
  return image.length ? { type, image: { mime, data: image } } : null;
}

/** Parses a whole ID3v2 tag (header included). */
export function parseId3v2(tag: Uint8Array): TrackTags {
  const out: TrackTags = {};
  if (id3v2Size(tag) === 0) return out;
  const major = tag[3];
  const flags = tag[5];
  const end = Math.min(tag.length, 10 + synchsafe(tag, 6));
  let body = tag.subarray(10, end);
  if (major < 4 && flags & 0x80) body = unsync(body);
  let i = 0;
  if (flags & 0x40) {
    // Extended header: v2.3 size excludes its own 4 bytes, v2.4 includes them.
    i = major === 4 ? synchsafe(body, 0) : u32be(body, 0) + 4;
  }
  const v22 = major === 2;
  const headerLen = v22 ? 6 : 10;
  let bestPicture: { type: number; image: CoverImage } | null = null;

  while (i + headerLen <= body.length) {
    const id = ascii(body, i, i + (v22 ? 3 : 4));
    if (!/^[A-Z0-9]{3,4}$/.test(id)) break; // padding
    const size = v22 ? u24be(body, i + 3) : major === 4 ? synchsafe(body, i + 4) : u32be(body, i + 4);
    const frameFlags = v22 ? 0 : body[i + 9];
    const formatFlags = v22 ? 0 : major === 4 ? frameFlags : 0;
    let data = body.subarray(i + headerLen, i + headerLen + size);
    i += headerLen + size;
    if (size <= 0) continue;
    // Skip compressed or encrypted frames (v2.3: 0x80/0x40, v2.4: 0x08/0x04).
    const statusFlags = v22 ? 0 : major === 4 ? frameFlags & 0x0c : frameFlags & 0xc0;
    if (statusFlags) continue;
    if (formatFlags & 0x01) data = data.subarray(4); // data length indicator
    if (formatFlags & 0x02) data = unsync(data);

    switch (id) {
      case 'TIT2':
      case 'TT2':
        out.title ??= textFrame(data);
        break;
      case 'TPE1':
      case 'TP1':
        out.artist ??= textFrame(data);
        break;
      case 'TPE2':
      case 'TP2':
        out.albumArtist ??= textFrame(data);
        break;
      case 'TALB':
      case 'TAL':
        out.album ??= textFrame(data);
        break;
      case 'TRCK':
      case 'TRK':
        out.track ??= leadingNumber(textFrame(data));
        break;
      case 'TPOS':
      case 'TPA':
        out.disc ??= leadingNumber(textFrame(data));
        break;
      case 'TCON':
      case 'TCO':
        out.genre ??= joinGenres(textValues(data).flatMap(decodeId3Genre));
        break;
      case 'APIC':
      case 'PIC': {
        const pic = pictureFrame(data, v22);
        // Front cover (type 3) wins; otherwise the first picture.
        if (pic && (!bestPicture || (pic.type === 3 && bestPicture.type !== 3))) bestPicture = pic;
        break;
      }
    }
  }
  if (bestPicture) out.cover = bestPicture.image;
  return out;
}

/** Parses the 128-byte ID3v1 tag at the end of a file. */
export function parseId3v1(tail: Uint8Array): TrackTags {
  if (tail.length < 128) return {};
  const b = tail.subarray(tail.length - 128);
  if (ascii(b, 0, 3) !== 'TAG') return {};
  const field = (start: number, len: number) => clean(latin1(b.subarray(start, start + len)).split('\u0000')[0]);
  const out: TrackTags = { title: field(3, 30), artist: field(33, 30), album: field(63, 30) };
  // ID3v1.1: a zero byte before the last comment byte means that byte is the track number.
  if (b[125] === 0 && b[126] !== 0) out.track = b[126];
  const genre = id3v1Genre(b[127]);
  if (genre) out.genre = genre;
  return out;
}

export async function readId3v2(read: RangeReader): Promise<{ tags: TrackTags; size: number } | null> {
  const head = await read(0, 10);
  const size = id3v2Size(head);
  if (!size) return null;
  return { tags: parseId3v2(await read(0, size)), size };
}
