"""Cut the cheer takes from the approved CC0 downloads into takes/ (48 kHz mono WAV, short fades).
   py -3.13 -I cut.py"""
import os
import subprocess

D = 'C:/disposable/chess-figures/cheer/dl/'
OUT = 'C:/disposable/chess-figures/cheer/takes/'
os.makedirs(OUT, exist_ok=True)
# name: (source, start, end, extra filter)
TAKES = {
    'cheer-crowd-1': (D + 'bsb-0236/0236.ogg', 0.02, 3.70, ''),
    'cheer-crowd-2': (D + 'bsb-0237/0237.ogg', 0.02, 3.90, ''),
    'cheer-female-1': (D + 'oga-female-cheer/weirdwarriornosieslol.mp3', 0.36, 1.42, ''),
    'cheer-female-2': (D + 'oga-female-cheer/weirdwarriornosieslol.mp3', 1.69, 2.83, ''),
    'cheer-female-3': (D + 'oga-female-cheer/weirdwarriornosieslol.mp3', 3.18, 4.04, ''),
    'cheer-female-4': (D + 'oga-female-cheer/weirdwarriornosieslol.mp3', 4.25, 4.69, ''),
    'cheer-female-5': (D + 'oga-female-cheer/weirdwarriornosieslol.mp3', 6.19, 6.72, ''),
    'cheer-male-1': (D + 'oga-male-adventurer/yes0.wav', 0.0, 0.70, ''),
    # the same shouted "Yes!" a little lower and higher: three different men in the crowd
    'cheer-male-2': (D + 'oga-male-adventurer/yes0.wav', 0.0, 0.70, 'rubberband=pitch=0.84,'),
    'cheer-male-3': (D + 'oga-male-adventurer/yes0.wav', 0.0, 0.70, 'rubberband=pitch=1.09,'),
}
for name, (src, start, end, extra) in TAKES.items():
    length = end - start
    fade = min(0.25, length * 0.3)
    flt = f'{extra}afade=t=in:st=0:d=0.008,afade=t=out:st={length - fade:.3f}:d={fade:.3f}'
    cmd = ['ffmpeg', '-v', 'error', '-y', '-ss', f'{start:.3f}', '-t', f'{length:.3f}', '-i', src,
           '-af', flt, '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', OUT + name + '.wav']
    subprocess.run(cmd, check=True)
    print('cut', name, round(length, 2))
