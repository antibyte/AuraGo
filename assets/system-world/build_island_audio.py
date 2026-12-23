"""System World island sound: cut, loop, level and encode the generated takes.

    python assets/system-world/build_island_audio.py --sources <dir> [--only <id>,<id>]
    python assets/system-world/build_island_audio.py --check

The CC0 field recordings of the city stay with build_audio.py. This script owns the island's music and the sounds
that were generated for it. island-audio-sources.json holds, for every sound, the model, the prompt and the hash of
the take that was chosen; the takes themselves are not in the repository. With --sources it expects each take at
<dir>/<source>.mp3, verifies its sha256 and writes ui/3d/system-world/island/audio/<id>.ogg plus manifest.json.

Kinds:
  * loop   a seamless loop: the last `seam` seconds are blended with equal power into the start;
  * shot   one event: silence is trimmed from both ends, the ends are faded, the peak is set;
  * music  a stereo piece that plays once and rests, so it only loses its silence and gets its level.

--check needs no sources: the shipped files must match the manifest, the manifest must list exactly the sounds of
island-audio-sources.json and the total must stay within the budget. The manifest carries no URLs or prompts.

Needs numpy and ffmpeg with libvorbis on PATH.
"""
import argparse
import concurrent.futures
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
SOURCES = HERE / 'island-audio-sources.json'
OUT = HERE.parent.parent / 'ui' / '3d' / 'system-world' / 'island' / 'audio'
RATE = 44100


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def ffmpeg(args, data=None):
    done = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', *args], input=data, capture_output=True)
    if done.returncode:
        sys.exit('ffmpeg failed:\n' + done.stderr.decode('utf-8', 'replace')[-2000:])
    return done


def decode(path):
    raw = ffmpeg(['-i', str(path), '-f', 'f32le', '-ac', '2', '-ar', str(RATE), '-']).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


def pcm(x):
    return ['-f', 'f32le', '-ar', str(RATE), '-ac', str(x.shape[1]), '-i', '-'], x.astype(np.float32).tobytes()


def loudness(x):
    """Integrated loudness (LUFS) and true peak (dBTP) from ffmpeg's EBU R 128 meter."""
    head, data = pcm(x)
    report = ffmpeg([*head, '-af', 'ebur128=peak=true', '-f', 'null', '-'], data).stderr.decode('utf-8', 'replace')
    summary = report[report.rfind('Summary:'):]
    return (float(re.search(r'I:\s+(-?[\d.]+) LUFS', summary).group(1)),
            float(re.search(r'Peak:\s+(-?[\d.]+|-inf) dBFS', summary).group(1)))


def highpass(x, hz):
    if not hz:
        return x
    head, data = pcm(x)
    raw = ffmpeg([*head, '-af', f'highpass=f={hz}:p=2', '-f', 'f32le', '-'], data).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, x.shape[1]).astype(np.float64)


def mono(x):
    """One channel. When the sides cancel each other in the sum, the louder side stands for both."""
    mid = x.mean(1)
    side = max(x[:, 0].std(), x[:, 1].std())
    if mid.std() < side * .6:
        mid = x[:, int(x[:, 1].std() > x[:, 0].std())]
    return mid[:, None]


def trim(x, floor_db):
    level = np.abs(x).max(1)
    loud = np.flatnonzero(level > level.max() * 10 ** (floor_db / 20))
    return x[max(0, loud[0] - int(.004 * RATE)):loud[-1] + int(.05 * RATE)]


def fade(x, seconds_in, seconds_out):
    x = x.copy()
    a, b = int(seconds_in * RATE), int(seconds_out * RATE)
    if a:
        x[:a] *= np.sin(np.linspace(0, np.pi / 2, a))[:, None] ** 2
    if b:
        x[-b:] *= np.cos(np.linspace(0, np.pi / 2, b))[:, None] ** 2
    return x


def loop(x, seam):
    x = x[int(.06 * RATE):-int(.06 * RATE)]      # the encoder's padding at both ends
    n = int(seam * RATE)
    ramp = np.linspace(0, np.pi / 2, n)[:, None]
    body = x[:-n].copy()
    body[:n] = body[:n] * np.sin(ramp) + x[-n:] * np.cos(ramp)
    return body


def cut(rec, source):
    x = decode(source)
    if rec.get('start') or rec.get('seconds'):
        a = int(rec.get('start', 0) * RATE)
        x = x[a:a + int(rec['seconds'] * RATE)] if rec.get('seconds') else x[a:]
    if rec.get('channels', 1) == 1:
        x = mono(x)
    x = highpass(x, rec.get('highpass', 0))
    if rec['kind'] == 'loop':
        x = loop(x, rec.get('seam', 1.5))
    elif rec['kind'] == 'shot':
        x = fade(trim(x, -52), .003, rec.get('fade_out', .12))
    else:
        x = fade(trim(x, -58), .02, rec.get('fade_out', 1.2))
    if rec['kind'] == 'shot':
        x *= 10 ** (rec['peak_db'] / 20) / np.abs(x).max()
        return x, None, 20 * np.log10(np.abs(x).max())
    level, peak = loudness(x)
    gain = min(rec['lufs'] - level, -1.5 - peak)
    return x * 10 ** (gain / 20), round(level + gain, 1), round(peak + gain, 1)


def build(folder, only):
    spec = json.loads(SOURCES.read_text(encoding='utf-8'))
    OUT.mkdir(parents=True, exist_ok=True)
    shipped = OUT / 'manifest.json'
    keep = {}
    if only:
        unknown = only - {rec['id'] for rec in spec['sounds']}
        if unknown:
            sys.exit('--only names unknown sounds: ' + ', '.join(sorted(unknown)))
        if shipped.exists():
            keep = {e['id']: e for e in json.loads(shipped.read_text(encoding='utf-8'))['sounds']}

    def make(rec):
        if only and rec['id'] not in only:
            if rec['id'] not in keep:
                sys.exit(f"{rec['id']}: not in the shipped manifest; build it too")
            return keep[rec['id']]
        source = folder / (rec['source'] + '.mp3')
        digest = sha256(source)
        if rec.get('sha256') and rec['sha256'] != digest:
            sys.exit(f"{rec['id']}: {source.name} is not the documented take")
        rec['sha256'] = digest
        x, lufs, peak = cut(rec, source)
        out = OUT / (rec['id'] + '.ogg')
        head, data = pcm(x)
        ffmpeg(['-y', *head, '-c:a', 'libvorbis', '-q:a', str(rec.get('quality', 3)), '-map_metadata', '-1',
                '-fflags', '+bitexact', '-flags:a', '+bitexact', str(out)], data)
        entry = {'id': rec['id'], 'file': out.name, 'kind': rec['kind'], 'bytes': out.stat().st_size,
                 'sha256': sha256(out), 'seconds': round(len(x) / RATE, 3), 'channels': x.shape[1],
                 'peak_db': round(float(peak), 1)}
        if lufs is not None:
            entry['lufs'] = lufs
        print(f"{rec['id']:16} {entry['seconds']:8.2f} s {entry['channels']} ch {entry['bytes']:9} B  lufs {lufs}  peak {entry['peak_db']}", flush=True)
        return entry

    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        entries = list(pool.map(make, spec['sounds']))
    total = sum(e['bytes'] for e in entries)
    shipped.write_text(json.dumps({'schema_version': 1, 'rate': RATE, 'total_bytes': total, 'sounds': entries}, indent=2) + '\n',
                       encoding='utf-8', newline='\n')
    SOURCES.write_text(json.dumps(spec, indent=2, ensure_ascii=False) + '\n', encoding='utf-8', newline='\n')
    print('total', total)


def check():
    spec = json.loads(SOURCES.read_text(encoding='utf-8'))
    manifest = json.loads((OUT / 'manifest.json').read_text(encoding='utf-8'))
    problems = []
    if [r['id'] for r in spec['sounds']] != [e['id'] for e in manifest['sounds']]:
        problems.append('manifest and island-audio-sources.json list different sounds')
    for entry in manifest['sounds']:
        path = OUT / entry['file']
        if not path.exists() or path.stat().st_size != entry['bytes'] or sha256(path) != entry['sha256']:
            problems.append(f"{entry['id']}: file and manifest differ")
    total = sum(e['bytes'] for e in manifest['sounds'])
    if total != manifest['total_bytes'] or total > spec['budget_bytes']:
        problems.append(f'total {total} bytes, budget {spec["budget_bytes"]}')
    if problems:
        sys.exit('\n'.join(problems))
    print(f"{len(manifest['sounds'])} sounds, {total} bytes: ok")


def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--sources', type=Path)
    parser.add_argument('--only')
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    if args.check:
        check()
    elif args.sources:
        build(args.sources, set(args.only.split(',')) if args.only else None)
    else:
        parser.error('give --sources <dir> or --check')


main()
