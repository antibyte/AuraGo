"""Writes the duel pack of the chess app from the solved pairings: python pack_build.py <out dir> [kinds]

Run it in the work directory: final/<attacker>__<victim>.npz (bake_all.py final), weapons/weapons.glb (weapons.py) and
sfx/ogg/*.ogg (sfx_build.py) -> clips.bin, manifest.json, weapons.glb, sounds/*.ogg, NOTICE.txt
"""
import glob
import json
import os
import shutil
import sys

import numpy as np

from reduce import keys
from scenes import GAIN, SCENES, SKIP

HERE = os.path.dirname(os.path.abspath(__file__))
SFX = os.path.join('sfx', 'ogg')
VICTIMS = ('pawn', 'knight', 'bishop', 'rook', 'queen')
# these two never touch the victim: one attacker clip for pawns, one for everybody else
SHARED = {'bishop': 'rook', 'queen': 'rook'}
PALM = {'pawn': [0, .05, .005]}
ACCENT = {'white': '#2f4f8f', 'black': '#6a1414'}


def pad(b):
    return b + b'\0' * (-len(b) % 4)


def quats(q):
    q = q / np.linalg.norm(q, axis=-1, keepdims=True)
    return pad(np.round(q * 32767).astype('<i2').tobytes())


class Clips:
    def __init__(self, joints):
        self.joints, self.data, self.info = joints, bytearray(), {}
        self.tol = np.array([.8 * (2 if 'Hand' in j or 'Head' in j or 'Toe' in j else 1) for j in joints])

    def add(self, name, ref, q, h, wq=None, wp=None):
        k = keys(q, h, wq, wp, self.tol, .0015)
        out = pad(k.astype('<u2').tobytes()) + quats(q[k]) + h[k].astype('<f4').tobytes()
        if wq is not None:
            out += quats(wq[k]) + wp[k].astype('<f4').tobytes()
        self.info[name] = dict(ref=ref, frames=len(q), keys=len(k), offset=len(self.data), weapon=wq is not None)
        self.data += out


def travel(z):
    return [round(float(x), 5) for x in z['travel']]


def main(out, kinds):
    os.makedirs(os.path.join(out, 'sounds'), exist_ok=True)
    first = np.load(glob.glob(os.path.join('final', '*.npz'))[0])
    joints = [str(j) for j in first['joints']]
    clips, duels, used = Clips(joints), {}, set()
    for kind in kinds:
        duel = SCENES[kind]()
        variants = []
        for side, other in (('white', 'black'), ('black', 'white')):
            attacker = f'{side}-{kind}'
            for vk in VICTIMS:
                victim = f'{other}-{vk}'
                path = os.path.join('final', f'{attacker}__{victim}.npz')
                if not os.path.exists(path):
                    print('missing', os.path.basename(path))
                    continue
                z = np.load(path)
                own = SHARED[kind] if kind in SHARED and vk != 'pawn' else vk
                a = f'a-{side}-{kind}-{own}'
                v = f'v-{kind}-{other}-{vk}'
                za = z if own == vk else np.load(os.path.join('final', f'{attacker}__{other}-{own}.npz'))
                if a not in clips.info:
                    w = len(za['wq']) > 1
                    clips.add(a, attacker, za['a_quat'], za['a_hips'], za['wq'] if w else None, za['wp'] if w else None)
                clips.add(v, victim, z['v_quat'], z['v_hips'])
                variants.append(dict(attackers=[attacker], victims=[victim], attacker=a, victim=v, travel=travel(za)))
        base = variants[0]
        duel.update(attacker=base['attacker'], victim=base['victim'], travel=base['travel'])
        for one in variants:
            if one['travel'] == duel['travel']:
                del one['travel']
        duel['variants'] = variants
        duel['events'].sort(key=lambda e: e['t'])
        for e in duel['events']:
            e['t'] = round(e['t'], 3)
        for e in duel['events']:
            if e['type'] == 'sound':
                for name in (e['kind'], e.get('armor')):
                    if name:
                        used.update({name + '-f', name + '-m'} if e.get('voice') else {name})
        duels[kind] = duel
    used |= {'duel-shatter', 'duel-slam'}
    sounds, gain = {}, {}
    for name in sorted(used):
        short = name[5:]
        takes = [t for t in sorted(glob.glob(os.path.join(SFX, name + '-[0-9].ogg'))) if os.path.basename(t)[5:-4] not in SKIP]
        assert takes, 'no take of ' + name
        sounds[name] = ['sounds/' + os.path.basename(t) for t in takes]
        gain[name] = GAIN[short]
        for t in takes:
            shutil.copyfile(t, os.path.join(out, 'sounds', os.path.basename(t)))
    keep = {os.path.basename(f) for l in sounds.values() for f in l}
    for f in os.listdir(os.path.join(out, 'sounds')):
        if f not in keep:
            os.remove(os.path.join(out, 'sounds', f))
    figures = [f'{c}-{k}' for c in ('white', 'black') for k in SCENES]
    manifest = dict(
        units='metres', fps=60, clips_file='clips.bin', weapons_file='weapons.glb', joints=joints, accent=ACCENT,
        palms={f: PALM.get(f.split('-')[1], [0, .056, .005]) for f in figures},
        sounds=sounds, sound_gain=gain, clips=clips.info, duels=duels)
    open(os.path.join(out, 'clips.bin'), 'wb').write(bytes(clips.data))
    json.dump(manifest, open(os.path.join(out, 'manifest.json'), 'w', encoding='utf-8', newline='\n'), separators=(',', ':'))
    shutil.copyfile(os.path.join('weapons', 'weapons.glb'), os.path.join(out, 'weapons.glb'))
    shutil.copyfile(os.path.join(HERE, 'NOTICE.txt'), os.path.join(out, 'NOTICE.txt'))
    size = {f: os.path.getsize(os.path.join(out, f)) for f in ('clips.bin', 'manifest.json', 'weapons.glb')}
    size['sounds'] = sum(os.path.getsize(os.path.join(out, 'sounds', f)) for f in keep)
    print('clips', len(clips.info), 'keys', sum(c['keys'] for c in clips.info.values()), {k: f'{v / 1024:.0f} KB' for k, v in size.items()}, f'total {sum(size.values()) / 1048576:.2f} MB')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2].split(',') if len(sys.argv) > 2 else list(SCENES))
