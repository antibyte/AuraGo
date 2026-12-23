# Builds the finished audio files from the chosen takes.  py -3.13 chain.py sfx|music
# sfx: trim lead silence, cut the tail where it falls under -48 dB, fade, optional pitch/EQ/drive, level by loudest 50 ms, mono 48 kHz.
import subprocess, json, os, sys, re
import numpy as np
from concurrent.futures import ThreadPoolExecutor
SR = 48000
OUT = 'final'
GROUPS = json.load(open('picks.json', encoding='utf-8'))

def load(f, ch=1):
    p = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True)
    x = np.frombuffer(p.stdout, np.float32).copy()
    return x.reshape(-1, ch) if ch > 1 else x

def enc(x, f, br, ch=1):
    os.makedirs(os.path.dirname(f), exist_ok=True)
    p = subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-c:a', 'libvorbis', '-q:a', '4', '-map_metadata', '-1', f],
                       input=x.astype(np.float32).tobytes(), capture_output=True)
    if p.returncode: raise RuntimeError(p.stderr.decode()[-300:])

def env(x, ms=5):
    h = int(SR * ms / 1000); k = max(1, len(x) // h)
    return 20 * np.log10(np.sqrt((x[:k * h].reshape(k, h) ** 2).mean(1)) + 1e-9), h

def bq(x, kind, f, g=0, q=0.707):
    # RBJ biquads through ffmpeg keep this short
    fl = {'hp': f'highpass=f={f}:p=2', 'lp': f'lowpass=f={f}:p=2', 'pk': f'equalizer=f={f}:t=q:w={q}:g={g}', 'hs': f'highshelf=f={f}:g={g}', 'ls': f'lowshelf=f={f}:g={g}'}[kind]
    p = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af', fl, '-f', 'f32le', '-'], input=x.astype(np.float32).tobytes(), capture_output=True)
    return np.frombuffer(p.stdout, np.float32).copy()

def loud(x, ms=50):
    h = int(SR * ms / 1000)
    if len(x) < h: x = np.pad(x, (0, h - len(x)))
    c = np.cumsum(np.concatenate([[0], x.astype(np.float64) ** 2]))
    return 10 * np.log10(((c[h:] - c[:-h]) / h).max() + 1e-12)

def sfx(name, i, p):
    x = load('sfx-raw/' + p['take'] + '.mp3')
    if p.get('from') or p.get('to'): x = x[int(p.get('from', 0) * SR):int(p.get('to', 1e9) * SR) if p.get('to') else None]
    for e in p.get('eq', []): x = bq(x, *e)
    x = x - x.mean()
    db, h = env(x); top = db.max()
    if not p.get('loop'):
        on = int(np.argmax(db > top - p.get('gate', 34))) * h
        off = (len(db) - int(np.argmax(db[::-1] > top - p.get('tail', 48)))) * h
        x = x[max(0, on - int(.002 * SR)):min(len(x), off + int(.03 * SR))]
    if p.get('rate'):
        n = int(len(x) / p['rate']); x = np.interp(np.arange(n) * p['rate'], np.arange(len(x)), x)
    if p.get('max'): x = x[:int(p['max'] * SR)]
    if p.get('drive'): x = np.tanh(x / (abs(x).max() + 1e-9) * p['drive'])
    if p.get('loop'):
        n = int(p['loop'] * SR); a = x[-n:]; t = np.linspace(0, np.pi / 2, n)
        y = x[:-n].copy(); y[:n] = y[:n] * np.sin(t) + a * np.cos(t); x = y
    else:
        fi = int(.0015 * SR); fo = min(int(p.get('fade', .06) * SR), len(x) // 2)
        x[:fi] *= np.linspace(0, 1, fi); x[-fo:] *= np.cos(np.linspace(0, np.pi / 2, fo)) ** 2
    # everything to one level: the loudest 50 ms at -14 dBFS; peaks are rounded off at -1.5 dB
    g = -14 - loud(x); x = x * 10 ** (g / 20)
    c = 10 ** (-1.5 / 20); a = abs(x); k = .6 * c
    m = a > k; x[m] = np.sign(x[m]) * (k + (c - k) * np.tanh((a[m] - k) / (c - k)))
    f = f'{OUT}/sfx/{name}-{i + 1}.ogg'
    enc(x, f, ['-b:a', '96k' if len(x) < 5 * SR else '80k'])
    S = abs(np.fft.rfft(x * np.hanning(len(x)))) ** 2; fr = np.fft.rfftfreq(len(x), 1 / SR)
    return name, i, dict(take=p['take'], sec=round(len(x) / SR, 2), gain=round(float(g), 1), loud=round(float(loud(x)), 1), peak=round(float(20 * np.log10(abs(x).max())), 1),
                         small=round(float(10 * np.log10(S[fr > 300].sum() / S.sum() + 1e-9)), 1), cen=int((S * fr).sum() / S.sum()), kb=round(os.path.getsize(f) / 1024, 1))

if __name__ == '__main__':
    jobs = [(n, i, p if isinstance(p, dict) else {'take': p}) for n, ps in GROUPS['sfx'].items() for i, p in enumerate(ps)]
    only = sys.argv[1:]
    if only: jobs = [j for j in jobs if j[0] in only]
    with ThreadPoolExecutor(8) as ex: R = list(ex.map(lambda j: sfx(*j), jobs))
    tot = 0
    for n, i, r in R: print(f'{n}-{i + 1}'.ljust(20), ' '.join(f'{k}={v}' for k, v in r.items())); tot += r['kb']
    print('total kB', round(tot))
