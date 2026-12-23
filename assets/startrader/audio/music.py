# Cuts [0, loop end + overlap] of every track, measures loudness, encodes Ogg Vorbis.  py -3.13 music.py
import json, subprocess, re, os
from concurrent.futures import ThreadPoolExecutor
L = json.load(open('loops.json'))
OVER = 2.7
TARGET = {'combat': -17, 'boss': -17, 'deep-space': -20, 'tension': -19, 'hyper': -18}
os.makedirs('final/music', exist_ok=True)
def one(n):
    r = L[n]; out = f'final/music/{n}.ogg'; sec = min(r['end'] + OVER, r['dur'] - 0.05)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', r['file'], '-t', f'{sec:.4f}', '-map', '0:a', '-map_metadata', '-1', '-ar', '48000', '-c:a', 'libvorbis', '-q:a', '3.5', out], check=True)
    p = subprocess.run(['ffmpeg', '-hide_banner', '-i', out, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    I = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', p)[-1]); lra = float(re.findall(r'LRA:\s+([\d.]+) LU', p)[-1]); tp = float(re.findall(r'Peak:\s+(-?[\d.]+) dBFS', p)[-1])
    return n, dict(file=f'music/{n}.ogg', gainDb=round(TARGET.get(n, -18) - I, 1), seconds=round(sec, 2), loopFrom=round(r['start'], 3), loopAt=round(r['end'], 3)), I, lra, tp, os.path.getsize(out)
with ThreadPoolExecutor(5) as ex: R = list(ex.map(one, L))
tot = 0
for n, m, I, lra, tp, sz in R: print(n.ljust(14), m, 'LUFS', I, 'LRA', lra, 'peak', tp, round(sz / 1024), 'kB'); tot += sz
json.dump({n: m for n, m, *_ in R}, open('music.json', 'w'), indent=1); print('total MB', round(tot / 1048576, 1))
