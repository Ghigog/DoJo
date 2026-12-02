import { ascii, type RangeReader } from './bytes';
import { parseId3v1, readId3v2 } from './id3';
import { compactTags, type TrackTags } from './types';
import { parseOgg, readFlac } from './vorbis';
import { readMp4 } from './mp4';

export { blobReader, bytesReader, type RangeReader } from './bytes';
export type { CoverImage, TrackTags } from './types';

/** How much of an Ogg file's head to read for its comment header (covers can be large). */
const OGG_HEAD = 2 * 1024 * 1024;

/**
 * Reads artist, album, title, track number and cover from an audio file.
 * Supports ID3v2.2–2.4 and ID3v1 (MP3, also WAV/AAC/FLAC with an ID3 head),
 * FLAC, Ogg Vorbis/Opus and MP4/M4A. Only the bytes it needs are read.
 * Returns null when the file has no usable tags; never throws.
 */
export async function readTags(read: RangeReader, fileSize: number): Promise<TrackTags | null> {
  try {
    let tags: TrackTags = {};
    let offset = 0;
    const id3 = await readId3v2(read);
    if (id3) {
      tags = id3.tags;
      offset = id3.size;
    }
    const magic = await read(offset, 12);
    const sig = ascii(magic, 0, 4);
    if (sig === 'fLaC') tags = { ...(await readFlac(read, offset)), ...stripEmpty(tags) };
    else if (sig === 'OggS') tags = { ...parseOgg(await read(offset, OGG_HEAD)), ...stripEmpty(tags) };
    else if (ascii(magic, 4, 8) === 'ftyp') tags = { ...(await readMp4(read, fileSize)), ...stripEmpty(tags) };

    if (!compactTags(tags) && fileSize >= 128) tags = parseId3v1(await read(fileSize - 128, 128));
    return compactTags(tags);
  } catch {
    return null;
  }
}

function stripEmpty(tags: TrackTags): TrackTags {
  return compactTags(tags) ?? {};
}
