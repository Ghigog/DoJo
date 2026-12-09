import { ascii, clean, u16be, u32be, utf8, type RangeReader } from './bytes';
import { id3v1Genre, joinGenres } from '../genre';
import type { TrackTags } from './types';

interface Atom {
  type: string;
  start: number;
  /** Where the payload starts. */
  body: number;
  end: number;
}

function atomsIn(b: Uint8Array, from: number, to: number): Atom[] {
  const out: Atom[] = [];
  let i = from;
  while (i + 8 <= to) {
    let size = u32be(b, i);
    const type = ascii(b, i + 4, i + 8);
    let body = i + 8;
    if (size === 1) {
      size = u32be(b, i + 8) * 2 ** 32 + u32be(b, i + 12);
      body = i + 16;
    } else if (size === 0) {
      size = to - i;
    }
    if (size < 8) break;
    out.push({ type, start: i, body, end: Math.min(to, i + size) });
    i += size;
  }
  return out;
}

const child = (b: Uint8Array, a: Atom, type: string) => atomsIn(b, a.body, a.end).find((c) => c.type === type);

/** Parses a whole `moov` atom (header included). */
export function parseMoov(moov: Uint8Array): TrackTags {
  const out: TrackTags = {};
  const [root] = atomsIn(moov, 0, moov.length);
  if (!root || root.type !== 'moov') return out;
  const udta = child(moov, root, 'udta');
  const meta = udta && child(moov, udta, 'meta');
  if (!meta) return out;
  // `meta` is a full box (4 bytes of version and flags) except in some QuickTime files.
  const full = ascii(moov, meta.body + 4, meta.body + 8) !== 'hdlr';
  const ilst = atomsIn(moov, meta.body + (full ? 4 : 0), meta.end).find((c) => c.type === 'ilst');
  if (!ilst) return out;
  for (const item of atomsIn(moov, ilst.body, ilst.end)) {
    const data = child(moov, item, 'data');
    if (!data || data.end - data.body < 8) continue;
    const kind = u32be(moov, data.body) & 0xffffff;
    const payload = moov.subarray(data.body + 8, data.end);
    const text = () => clean(utf8(payload));
    switch (item.type) {
      case '©nam':
        out.title ??= text();
        break;
      case '©ART':
        out.artist ??= text();
        break;
      case 'aART':
        out.albumArtist ??= text();
        break;
      case '©alb':
        out.album ??= text();
        break;
      case '©gen':
        out.genre ??= joinGenres([text() ?? '']);
        break;
      case 'gnre':
        // ID3v1 index plus one.
        if (payload.length >= 2) out.genre ??= id3v1Genre(u16be(payload, 0) - 1);
        break;
      case 'trkn':
        if (payload.length >= 4) out.track ??= u16be(payload, 2);
        break;
      case 'disk':
        if (payload.length >= 4) out.disc ??= u16be(payload, 2);
        break;
      case 'covr':
        if (!out.cover && payload.length) {
          out.cover = { mime: kind === 14 ? 'image/png' : 'image/jpeg', data: payload };
        }
        break;
    }
  }
  return out;
}

/** Finds `moov` among the top-level atoms, reading only atom headers until then. */
export async function readMp4(read: RangeReader, fileSize: number): Promise<TrackTags> {
  let i = 0;
  for (let guard = 0; guard < 64 && i + 8 <= fileSize; guard++) {
    const h = await read(i, 16);
    if (h.length < 8) break;
    let size = u32be(h, 0);
    const type = ascii(h, 4, 8);
    if (size === 1) size = u32be(h, 8) * 2 ** 32 + u32be(h, 12);
    else if (size === 0) size = fileSize - i;
    if (size < 8) break;
    if (type === 'moov') return parseMoov(await read(i, size));
    i += size;
  }
  return {};
}
