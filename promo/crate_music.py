"""A small fake library for the crate clip: original loops as tagged MP3s, artist/album folders."""
import importlib.util, subprocess, sys, os
spec = importlib.util.spec_from_file_location('m', '/home/user/promo/music_lib.py'); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
out = sys.argv[1]
albums = [
  ('Aya Moreno', 'Low Tide', [('Saltwater', 120, 55.0), ('Harbour Lights', 121, 61.7)]),
  ('Basement Atlas', 'Concrete Garden', [('Rebar', 124, 49.0), ('Moss Line', 124, 58.3)]),
  ('Cleo Vantablack', 'Night Shift', [('Paper Moon', 124, 49.0), ('Night Bus', 122, 55.0)]),
  ('Dub Kollektiv', 'Tape Hiss', [('Wow & Flutter', 118, 46.2), ('C90', 119, 51.9)]),
  ('Eko Park', 'Greenhouse', [('Fern', 123, 65.4), ('Glasshouse', 125, 55.0)]),
  ('Fiona Strobe', 'Afterhours', [('6AM', 126, 58.3), ('Last Train', 126, 61.7)]),
]
for artist, album, tracks in albums:
    d = f'{out}/{artist}/{album}'; os.makedirs(d, exist_ok=True)
    for i, (title, bpm, root) in enumerate(tracks, 1):
        wav = f'/tmp/{title}.wav'
        chord = [root * 4 * r for r in (1, 1.189, 1.498, 1.782)]
        m.track(bpm, 75, root, chord, hash(title) % 97, wav)
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-b:a', '192k', '-metadata', f'title={title}', '-metadata', f'artist={artist}',
                        '-metadata', f'album={album}', '-metadata', f'track={i}', '-id3v2_version', '3', f'{d}/{i:02d} {title}.mp3'], check=True)
        os.remove(wav)
