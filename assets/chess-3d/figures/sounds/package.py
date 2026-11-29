"""Copy the chosen takes into the runtime pack as Ogg Vorbis and derive per-kind gains from measured loudness.
    <earshot python> package.py <worktree root>"""
import json
import os
import shutil
import subprocess
import sys

from earshot import api

ROOT = sys.argv[1]
SRC = 'C:/disposable/chess-figures/sound'
OUT = os.path.join(ROOT, 'ui/3d/chess/figures-v1/sounds')
AUTH = os.path.join(ROOT, 'assets/chess-3d/figures/sounds')
CHOICE = {
    'step-armor': ['r2/step-armor-2', 'r2/step-armor-3', 'r2/step-armor-1'],
    'step-boots': ['r2/step-boots-cc0-1', 'r2/step-boots-cc0-2', 'r2/step-boots-cc0-3'],
    'step-soft': ['r2/step-soft-cc0-1', 'r2/step-soft-cc0-2', 'r2/step-soft-cc0-3', 'r2/step-soft-cc0-4'],
    'swing': ['r1/swing-1', 'r1/swing-2', 'r1/swing-3'],
    'hit-armor': ['r2/hit-armor-1', 'r2/hit-armor-2'],
    'hit-cloth': ['r2/hit-cloth-cc0-1', 'r2/hit-cloth-cc0-2', 'r2/hit-cloth-cc0-3'],
    'fall-armor': ['r2/fall-armor-1', 'r2/fall-armor-2'],
    'fall-cloth': ['r2/fall-cloth-cc0-2', 'r2/fall-cloth-cc0-1'],
}
# playback loudness each kind should reach at gain 1 relative to the others (integrated LUFS of the take)
TARGET = {'step-armor': -27.0, 'step-boots': -28.0, 'step-soft': -30.0, 'swing': -25.0,
          'hit-armor': -21.0, 'hit-cloth': -22.0, 'fall-armor': -20.0, 'fall-cloth': -21.0}
SOURCES = {
    'step-armor': 'Kenney "footstep_wood_000" (CC0, Impact Sounds, via internal/gamemaker/asset_packs/aurago-sounds step-wood.wav) pitched down, plus a synthesized low thump and plate-armour/mail rattle (earshot.forge.dsp modal synthesis)',
    'step-boots': 'Kenney "footstep_wood_000" / "footstep_concrete_000" (CC0, Impact Sounds, via aurago-sounds step-wood.wav / step-stone.wav) re-pitched and EQed, plus a synthesized low thump',
    'step-soft': 'earshot bank "swipe/cloth" (code-synthesized) plus the CC0 Kenney wooden footstep low-passed',
    'swing': 'earshot bank "swish/blade" (code-synthesized), dur 0.42 s, apex 0.12 s, seeds 1001-1003',
    'hit-armor': 'synthesized (earshot.forge.dsp: steel plate modes, contact grit, thump, mail jingle, room, mic)',
    'hit-cloth': 'Kenney "impactPunch_heavy_000" (CC0, Impact Sounds, via aurago-sounds impact-flesh.wav) re-pitched, plus earshot bank "swipe/cloth"',
    'fall-armor': 'synthesized (earshot.forge.dsp: three floor contacts with wood floor modes and thumps, plate-armour rattles, room, mic)',
    'fall-cloth': 'Kenney "impactPunch_heavy_000" (CC0) pitched down three times, plus synthesized floor thumps and earshot bank "swipe/velvet"',
}
os.makedirs(OUT, exist_ok=True)
os.makedirs(AUTH, exist_ok=True)
for old in os.listdir(OUT):
    os.remove(os.path.join(OUT, old))
record, gains = {}, {}
for kind, takes in CHOICE.items():
    levels = []
    for i, take in enumerate(takes, 1):
        wav = os.path.join(SRC, take + '.wav')
        ogg = os.path.join(OUT, f'{kind}-{i}.ogg')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-ac', '1', '-ar', '48000', '-c:a', 'libvorbis',
                        '-q:a', '4', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', ogg], check=True)
        m = api.measure(wav, light=True)
        level = m.get('lufs')
        levels.append(level)
        record[f'{kind}-{i}.ogg'] = {'take': take, 'bytes': os.path.getsize(ogg), 'lufs': level}
    mean = sum(levels) / len(levels)
    gains[kind] = round(min(1.0, max(0.05, 10 ** ((TARGET[kind] - mean) / 20))), 3)
    print(kind, [round(v, 1) for v in levels], 'gain', gains[kind], flush=True)
json.dump(gains, open(os.path.join(AUTH, 'gains.json'), 'w'), indent=2, sort_keys=True)
json.dump({'sources': SOURCES, 'files': record, 'target_lufs': TARGET,
           'generator': 'assets/chess-3d/figures/sounds/synth.py + package.py (earshot forge DSP and bank)'},
          open(os.path.join(AUTH, 'sounds.json'), 'w'), indent=2, sort_keys=True)
for script in ('synth.py', 'package.py', 'evaluate.py'):
    shutil.copyfile(os.path.join(SRC, script), os.path.join(AUTH, script))
print('total bytes', sum(v['bytes'] for v in record.values()))
