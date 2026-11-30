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
    'cheer': ['r3/cheer-1', 'r3/cheer-2', 'r3/cheer-3'],
}
# playback loudness each kind should reach at gain 1 relative to the others (integrated LUFS of the take)
TARGET = {'step-armor': -27.0, 'step-boots': -28.0, 'step-soft': -30.0, 'swing': -25.0,
          'hit-armor': -21.0, 'hit-cloth': -22.0, 'fall-armor': -20.0, 'fall-cloth': -21.0, 'cheer': -19.0}
SOURCES = {
    'step-armor': 'Kenney "footstep_wood_000" (CC0, Impact Sounds, via internal/gamemaker/asset_packs/aurago-sounds step-wood.wav) pitched down, plus a synthesized low thump and plate-armour/mail rattle (earshot.forge.dsp modal synthesis)',
    'step-boots': 'Kenney "footstep_wood_000" / "footstep_concrete_000" (CC0, Impact Sounds, via aurago-sounds step-wood.wav / step-stone.wav) re-pitched and EQed, plus a synthesized low thump',
    'step-soft': 'earshot bank "swipe/cloth" (code-synthesized) plus the CC0 Kenney wooden footstep low-passed',
    'swing': 'earshot bank "swish/blade" (code-synthesized), dur 0.42 s, apex 0.12 s, seeds 1001-1003',
    'hit-armor': 'synthesized (earshot.forge.dsp: steel plate modes, contact grit, thump, mail jingle, room, mic)',
    'hit-cloth': 'Kenney "impactPunch_heavy_000" (CC0, Impact Sounds, via aurago-sounds impact-flesh.wav) re-pitched, plus earshot bank "swipe/cloth"',
    'fall-armor': 'synthesized (earshot.forge.dsp: three floor contacts with wood floor modes and thumps, plate-armour rattles, room, mic)',
    'fall-cloth': 'Kenney "impactPunch_heavy_000" (CC0) pitched down three times, plus synthesized floor thumps and earshot bank "swipe/velvet"',
    'cheer': 'Victory cheer of one army (cheer_cut.py + cheer_mix.py): bed of BigSoundBank "Shouts and Applauses of Teens #1" / "#2" by DenisChardonnet (CC0; teens shouting "yeah" and clapping, claps tamed by a 4 kHz high shelf), with single shouts on top from OpenGameArt "Female Warrior Cheer" by SkyRae (CC0) and "Voice Clip Pack - Male Adventurer RPG" by wolfwoot / Brandon Song (CC0; "yes0", also re-pitched x0.84 and x1.09)',
}
DOWNLOADS = [
    {'id': 'bsb-0236', 'title': 'Shouts and Applauses of Teens #1', 'author': 'DenisChardonnet', 'page': 'https://bigsoundbank.com/shouts-and-applauses-of-teens-1-s0236.html',
     'download': 'https://bigsoundbank.com/UPLOAD/ogg/0236.ogg', 'bytes': 140725, 'sha256': '2b87f685dc05496c7a4668f14b44ba73d4a805beb4a7964d5c6edff455d98f1a', 'license': 'CC0-1.0'},
    {'id': 'bsb-0237', 'title': 'Shouts and Applauses of Teens #2', 'author': 'DenisChardonnet', 'page': 'https://bigsoundbank.com/shouts-and-applauses-of-teens-2-s0237.html',
     'download': 'https://bigsoundbank.com/UPLOAD/ogg/0237.ogg', 'bytes': 187299, 'sha256': '4348fcd8b0dd6c3a65e76e3e0e6d957827850f7493c3f2264b1103c144cced8c', 'license': 'CC0-1.0'},
    {'id': 'oga-female-warrior-cheer', 'title': 'Female Warrior Cheer', 'author': 'SkyRae', 'page': 'https://opengameart.org/content/female-warrior-cheer',
     'download': 'https://opengameart.org/sites/default/files/weirdwarriornosieslol.mp3', 'bytes': 281076, 'sha256': 'f8ff06ee7becd03296f346948717dc4b14280704f32cf3a5b28d4d1834ca7ee0', 'license': 'CC0-1.0 (multi-licensed; CC0 chosen)'},
    {'id': 'oga-male-adventurer', 'title': 'Voice Clip Pack - Male Adventurer RPG', 'author': 'wolfwoot (credit appreciated as "Brandon Song")', 'page': 'https://opengameart.org/content/voice-clip-pack-male-adventurer-rpg',
     'download': 'https://opengameart.org/sites/default/files/RPG%20Male%20Adventurer.zip', 'bytes': 3717331, 'sha256': 'eb874f027758ccf9eca0449d09dc3220dc44eb4095e8b0da93351d276e176f7f', 'license': 'CC0-1.0', 'member': 'RPG Male Adventurer/yes0.wav'},
]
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
json.dump({'sources': SOURCES, 'downloads': DOWNLOADS, 'files': record, 'target_lufs': TARGET,
           'generator': 'assets/chess-3d/figures/sounds/synth.py + package.py (earshot forge DSP and bank)'},
          open(os.path.join(AUTH, 'sounds.json'), 'w'), indent=2, sort_keys=True)
for script in ('synth.py', 'package.py', 'evaluate.py', 'cheer_cut.py', 'cheer_mix.py'):
    shutil.copyfile(os.path.join(SRC, script), os.path.join(AUTH, script))
print('total bytes', sum(v['bytes'] for v in record.values()))
