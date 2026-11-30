"""Mix the victory cheers: a CC0 group cheer bed plus single CC0 shouts on top, so one side's figures sound like a
cheering crowd. Inputs are the trimmed takes in C:/disposable/chess-figures/cheer/takes (see cut.py there); outputs
go to r3/cheer-<n>.wav (48 kHz mono).   py -3.13 -I cheer_mix.py"""
import os
import subprocess

TAKES = 'C:/disposable/chess-figures/cheer/takes/'
OUT = 'C:/disposable/chess-figures/sound/r3/'
os.makedirs(OUT, exist_ok=True)
# Gains bring each part to its place in the mix: the bed near -16 LUFS, single voices a few dB under it
# (measured: crowd-1 -13.0, crowd-2 -15.2, female-2 -8.4, male-1 -14.6, male-3 -15.8 LUFS).
GAIN = {'cheer-crowd-1': -3.0, 'cheer-crowd-2': -0.8, 'cheer-female-2': -9.0, 'cheer-male-1': -3.0, 'cheer-male-3': -2.0}
# The beds are teens shouting "yeah" while clapping; a high shelf tames the claps (energy above ~4 kHz) so the
# shouts lead, as they should for figures that wave their arms instead of clapping.
BED = 'highshelf=f=4000:g=-6,'
# take: [(part, start seconds)]
MIX = {
    'cheer-1': [('cheer-crowd-1', 0.0), ('cheer-male-1', 0.15), ('cheer-female-2', 0.85), ('cheer-male-3', 1.9)],
    'cheer-2': [('cheer-crowd-2', 0.0), ('cheer-male-3', 0.1), ('cheer-female-2', 1.25), ('cheer-male-1', 2.2)],
    'cheer-3': [('cheer-crowd-1', 0.0), ('cheer-male-3', 0.35), ('cheer-female-2', 1.5), ('cheer-male-1', 0.9)],
}
for name, parts in MIX.items():
    cmd = ['ffmpeg', '-v', 'error', '-y']
    for part, _ in parts:
        cmd += ['-i', TAKES + part + '.wav']
    chains = []
    for i, (part, start) in enumerate(parts):
        ms = int(round(start * 1000))
        bed = BED if 'crowd' in part else ''
        chains.append(f'[{i}]{bed}volume={GAIN[part]}dB,adelay={ms}:all=1[p{i}]')
    labels = ''.join(f'[p{i}]' for i in range(len(parts)))
    chains.append(f'{labels}amix=inputs={len(parts)}:normalize=0:duration=longest,'
                  'alimiter=limit=0.8:attack=2:release=60:level=disabled,afade=t=out:st=3.6:d=0.6[out]')
    cmd += ['-filter_complex', ';'.join(chains), '-map', '[out]', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le',
            OUT + name + '.wav']
    subprocess.run(cmd, check=True)
    print('mixed', name)
