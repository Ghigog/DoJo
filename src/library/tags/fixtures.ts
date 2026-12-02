/** Byte builders for tag-reader tests. Test-only. */

export const enc = (s: string) => new TextEncoder().encode(s);
export const latin = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));

export function concat(...parts: (Uint8Array | number[])[]): Uint8Array {
  const arrays = parts.map((p) => (p instanceof Uint8Array ? p : Uint8Array.from(p)));
  const out = new Uint8Array(arrays.reduce((n, a) => n + a.length, 0));
  let i = 0;
  for (const a of arrays) {
    out.set(a, i);
    i += a.length;
  }
  return out;
}

export const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
export const le32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
export const safe32 = (n: number) => [(n >>> 21) & 127, (n >>> 14) & 127, (n >>> 7) & 127, n & 127];

export function utf16bom(s: string): Uint8Array {
  const out = [0xff, 0xfe];
  for (const c of s) {
    const code = c.charCodeAt(0);
    out.push(code & 255, code >> 8);
  }
  return Uint8Array.from(out);
}

export function id3Frame(major: 3 | 4, id: string, data: Uint8Array): Uint8Array {
  return concat(latin(id), major === 4 ? safe32(data.length) : be32(data.length), [0, 0], data);
}

export function id3Tag(major: 2 | 3 | 4, frames: Uint8Array[], padding = 16): Uint8Array {
  const body = concat(...frames, new Uint8Array(padding));
  return concat(latin('ID3'), [major, 0, 0], safe32(body.length), body);
}

export const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);

export function vorbisComment(entries: string[]): Uint8Array {
  const vendor = enc('test');
  return concat(
    le32(vendor.length),
    vendor,
    le32(entries.length),
    ...entries.map((e) => {
      const b = enc(e);
      return concat(le32(b.length), b);
    }),
  );
}

export function flacPicture(type: number, mime: string, data: Uint8Array): Uint8Array {
  return concat(be32(type), be32(mime.length), latin(mime), be32(0), new Uint8Array(16), be32(data.length), data);
}

export function flacFile(blocks: [number, Uint8Array][]): Uint8Array {
  const parts: Uint8Array[] = [latin('fLaC')];
  blocks.forEach(([type, body], i) => {
    const last = i === blocks.length - 1 ? 0x80 : 0;
    parts.push(concat([last | type, (body.length >> 16) & 255, (body.length >> 8) & 255, body.length & 255], body));
  });
  return concat(...parts, new Uint8Array(64));
}

/** Packs packets into Ogg pages of at most `maxSegments` lacing values each. */
export function oggFile(packets: Uint8Array[], maxSegments = 255): Uint8Array {
  const laces: { lace: number; bytes: Uint8Array }[] = [];
  for (const p of packets) {
    let i = 0;
    for (;;) {
      const n = Math.min(255, p.length - i);
      laces.push({ lace: n, bytes: p.subarray(i, i + n) });
      i += n;
      if (n < 255) break;
    }
  }
  const pages: Uint8Array[] = [];
  for (let i = 0; i < laces.length; i += maxSegments) {
    const chunk = laces.slice(i, i + maxSegments);
    pages.push(
      concat(latin('OggS'), new Uint8Array(22), [chunk.length], chunk.map((c) => c.lace), ...chunk.map((c) => c.bytes)),
    );
  }
  return concat(...pages);
}

export function atom(type: string, ...children: Uint8Array[]): Uint8Array {
  const body = concat(...children);
  return concat(be32(body.length + 8), latin(type), body);
}

export function ilstItem(type: string, kind: number, payload: Uint8Array): Uint8Array {
  return atom(type, atom('data', Uint8Array.from(be32(kind)), new Uint8Array(4), payload));
}
