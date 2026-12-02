/** Small byte helpers shared by the tag readers. */

/** Reads `length` bytes at `offset`; returns fewer at the end of the file. */
export type RangeReader = (offset: number, length: number) => Promise<Uint8Array>;

/** A reader over bytes already in memory (tests, small files). */
export function bytesReader(bytes: Uint8Array): RangeReader {
  return async (offset, length) => bytes.subarray(offset, Math.min(bytes.length, offset + length));
}

/** A reader over a Blob or File: only the requested slice is read. */
export function blobReader(blob: Blob): RangeReader {
  return async (offset, length) => new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer());
}

export function ascii(b: Uint8Array, start = 0, end = b.length): string {
  let s = '';
  for (let i = start; i < end && i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
}

export function u32be(b: Uint8Array, i: number): number {
  return ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
}

export function u24be(b: Uint8Array, i: number): number {
  return (b[i] << 16) + (b[i + 1] << 8) + b[i + 2];
}

export function u16be(b: Uint8Array, i: number): number {
  return (b[i] << 8) + b[i + 1];
}

export function u32le(b: Uint8Array, i: number): number {
  return b[i] + (b[i + 1] << 8) + (b[i + 2] << 16) + ((b[i + 3] << 24) >>> 0);
}

export function synchsafe(b: Uint8Array, i: number): number {
  return ((b[i] & 0x7f) << 21) | ((b[i + 1] & 0x7f) << 14) | ((b[i + 2] & 0x7f) << 7) | (b[i + 3] & 0x7f);
}

export function utf8(b: Uint8Array): string {
  return new TextDecoder('utf-8').decode(b);
}

export function latin1(b: Uint8Array): string {
  return ascii(b);
}

/** Trims whitespace and stray NULs; empty becomes undefined. */
export function clean(s: string | undefined): string | undefined {
  // eslint-disable-next-line no-control-regex
  const t = s?.replace(/\u0000+$/g, '').trim();
  return t ? t : undefined;
}

/** "3/12" → 3. */
export function leadingNumber(s: string | undefined): number | undefined {
  const m = s?.match(/^\s*(\d+)/);
  return m ? Number(m[1]) : undefined;
}

export function base64ToBytes(s: string): Uint8Array {
  const bin = atob(s.replace(/\s+/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
