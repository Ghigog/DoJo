/**
 * Genres, pure and UI-free: decoding what tag formats store (ID3 numeric
 * references, several values in one field) and folding spellings together, so
 * "Drum & Bass", "drum and bass" and "DnB" land under one chip.
 */

/** The ID3v1 genre list (0–147, with the Winamp extensions), indexed by its byte. */
export const ID3V1_GENRES: readonly string[] = [
  'Blues', 'Classic Rock', 'Country', 'Dance', 'Disco', 'Funk', 'Grunge', 'Hip-Hop', 'Jazz', 'Metal',
  'New Age', 'Oldies', 'Other', 'Pop', 'R&B', 'Rap', 'Reggae', 'Rock', 'Techno', 'Industrial',
  'Alternative', 'Ska', 'Death Metal', 'Pranks', 'Soundtrack', 'Euro-Techno', 'Ambient', 'Trip-Hop', 'Vocal', 'Jazz+Funk',
  'Fusion', 'Trance', 'Classical', 'Instrumental', 'Acid', 'House', 'Game', 'Sound Clip', 'Gospel', 'Noise',
  'Alternative Rock', 'Bass', 'Soul', 'Punk', 'Space', 'Meditative', 'Instrumental Pop', 'Instrumental Rock', 'Ethnic', 'Gothic',
  'Darkwave', 'Techno-Industrial', 'Electronic', 'Pop-Folk', 'Eurodance', 'Dream', 'Southern Rock', 'Comedy', 'Cult', 'Gangsta',
  'Top 40', 'Christian Rap', 'Pop/Funk', 'Jungle', 'Native American', 'Cabaret', 'New Wave', 'Psychedelic', 'Rave', 'Showtunes',
  'Trailer', 'Lo-Fi', 'Tribal', 'Acid Punk', 'Acid Jazz', 'Polka', 'Retro', 'Musical', 'Rock & Roll', 'Hard Rock',
  'Folk', 'Folk-Rock', 'National Folk', 'Swing', 'Fast Fusion', 'Bebop', 'Latin', 'Revival', 'Celtic', 'Bluegrass',
  'Avantgarde', 'Gothic Rock', 'Progressive Rock', 'Psychedelic Rock', 'Symphonic Rock', 'Slow Rock', 'Big Band', 'Chorus', 'Easy Listening', 'Acoustic',
  'Humour', 'Speech', 'Chanson', 'Opera', 'Chamber Music', 'Sonata', 'Symphony', 'Booty Bass', 'Primus', 'Porn Groove',
  'Satire', 'Slow Jam', 'Club', 'Tango', 'Samba', 'Folklore', 'Ballad', 'Power Ballad', 'Rhythmic Soul', 'Freestyle',
  'Duet', 'Punk Rock', 'Drum Solo', 'A Cappella', 'Euro-House', 'Dance Hall', 'Goa', 'Drum & Bass', 'Club-House', 'Hardcore',
  'Terror', 'Indie', 'BritPop', 'Negerpunk', 'Polsk Punk', 'Beat', 'Christian Gangsta Rap', 'Heavy Metal', 'Black Metal', 'Crossover',
  'Contemporary Christian', 'Christian Rock', 'Merengue', 'Salsa', 'Thrash Metal', 'Anime', 'JPop', 'Synthpop',
];

/** An ID3v1 genre byte as a name; undefined for 255 ("none") and unknown values. */
export function id3v1Genre(index: number): string | undefined {
  return ID3V1_GENRES[index];
}

/**
 * Decodes one ID3v2 TCON value: "(17)", "17", "(17)Rock", "(RX)"/"(CR)"
 * (remix, cover) or plain text. Numeric references become names.
 */
export function decodeId3Genre(raw: string): string[] {
  const out: string[] = [];
  let rest = raw.trim();
  // v2.3 style: one or more "(n)" references, optionally followed by a refinement.
  for (let m = /^\((\d+|RX|CR)\)/.exec(rest); m; m = /^\((\d+|RX|CR)\)/.exec(rest)) {
    rest = rest.slice(m[0].length);
    if (m[1] === 'RX') out.push('Remix');
    else if (m[1] === 'CR') out.push('Cover');
    else {
      const name = id3v1Genre(Number(m[1]));
      if (name) out.push(name);
    }
  }
  // "((" escapes a literal "(" at the start of the text.
  rest = rest.replace(/^\(\(/, '(').trim();
  if (!rest) return out;
  if (/^\d+$/.test(rest)) {
    const name = id3v1Genre(Number(rest));
    if (name) out.push(name);
    return out;
  }
  // A refinement replaces the reference it refines ("(4)Eurodisco" is just Eurodisco).
  if (out.length) out.pop();
  out.push(rest);
  return out;
}

/** Splits a genre field that holds several ("House; Deep House", "Techno / Minimal"). */
export function splitGenres(field: string | undefined): string[] {
  if (!field) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  // NUL too: ID3v2.4 separates values with it.
  // eslint-disable-next-line no-control-regex
  for (const part of field.split(/\s*(?:;|\/|\||,|\u0000)\s*/)) {
    const name = part.trim().replace(/\s+/g, ' ');
    const key = genreKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

/** Joins genre values for storage in one tag field. */
export function joinGenres(values: string[]): string | undefined {
  const parts = splitGenres(values.join('; '));
  return parts.length ? parts.join('; ') : undefined;
}

/** Spellings that mean the same genre, by key (after `baseKey`). */
const ALIASES: Record<string, string> = {
  dnb: 'drumandbass',
  dandb: 'drumandbass',
  drumnbass: 'drumandbass',
  drumbass: 'drumandbass',
  rnb: 'randb',
  ukg: 'ukgarage',
};

function baseKey(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&|\+/g, 'and')
    .replace(/\bn\b/g, 'and')
    .replace(/[^a-z0-9]/g, '');
}

/** One key per genre however it is spelt: case, accents, punctuation and a few aliases fold together. */
export function genreKey(name: string): string {
  const key = baseKey(name);
  return ALIASES[key] ?? key;
}

/** What the DJ sees for a track with no genre. */
export const NO_GENRE = 'No genre';
export const NO_GENRE_KEY = '';
