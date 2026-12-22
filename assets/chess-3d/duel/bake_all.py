"""Solves many duels in one process.

Run it in the work directory that holds rest.json (rest_dump.py).

python bake_all.py draft queen,bishop [victim]     stick sheets at 30 fps
python bake_all.py final pawn,knight               every figure pair at 60 fps -> final/<attacker>__<victim>.npz + report
"""
import importlib
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
mode, kinds = sys.argv[1], sys.argv[2].split(',')
os.environ['DUEL_FPS'] = '60' if mode == 'final' else '30'
import bake                                                     # noqa: E402

WEAPON = {'pawn': 'spear', 'knight': 'longsword', 'rook': 'warhammer', 'bishop': 'crozier', 'queen': '', 'king': 'greatsword'}
GRIP = {'bishop': 'Right', 'queen': ''}
VICTIMS = ('pawn', 'knight', 'bishop', 'rook', 'queen')
LOOK = {
    'pawn': (dict(), [0, .3, .6, .8, .92, .98, 1.06, 1.2, 1.4, 1.62, 1.9, 2.1, 2.2, 2.3, 2.5, 2.8, 3.1, 3.4, 3.7, 3.9, 4.1, 4.3], (.021, .058)),
    'knight': (dict(centre=(0, .05, -.035), zoom=1350), [0, .18, .34, .46, .6, .74, .88, .94, .98, 1.03, 1.11, 1.3, 1.5, 1.64, 1.71, 1.75, 1.8, 1.92, 2.1, 2.3, 2.56, 2.8, 3.02, 3.4], (.0135, .0676)),
    'rook': (dict(centre=(0, .045, .005), zoom=1250), [0, .3, .6, .9, 1.05, 1.11, 1.14, 1.16, 1.19, 1.24, 1.32, 1.45, 1.58, 1.66, 1.70, 1.76, 1.84, 1.92, 2.02, 2.2, 2.6, 3.0, 3.3, 3.8], (.033, .046)),
    'bishop': (dict(centre=(0, .055, -.03), zoom=1200), [0, .3, .6, .9, 1.06, 1.13, 1.2, 1.26, 1.36, 1.46, 1.56, 1.66, 1.74, 1.86, 1.96, 2.06, 2.2, 2.34, 2.54, 2.72, 2.88, 3.2, 3.6, 4.4], (.0505, .0525)),
    'queen': (dict(centre=(0, .06, -.034), zoom=1200), [0, .3, .5, .62, .7, .9, 1.1, 1.3, 1.5, 1.75, 1.93, 1.98, 2.03, 2.1, 2.25, 2.48, 2.56, 2.62, 2.74, 2.9, 3.2, 3.45, 3.8, 4.3], (.02, .02)),
    'king': (dict(centre=(0, .055, -.022), zoom=1300), [0, .2, .38, .47, .52, .57, .68, .85, 1.03, 1.25, 1.52, 1.76, 1.92, 2.03, 2.1, 2.14, 2.24, 2.6, 2.86, 3.02, 3.2, 3.55, 3.88, 4.3], (.0165, .0802)),
}


def one(kind, attacker, victim, path):
    m = importlib.import_module('duel_' + kind)
    a, v = m.build(attacker, victim)
    bake.save(path, a, v, WEAPON[kind], grip_a=GRIP.get(kind, 'Left,Right'), stand=m.STAND)
    return a, v


t0 = time.time()
if mode == 'draft':
    from stick import sheet
    vic = sys.argv[3] if len(sys.argv) > 3 else 'black-pawn'
    side = 'black' if vic.startswith('white') else 'white'
    os.makedirs('baked', exist_ok=True)
    for kind in kinds:
        a, v = one(kind, f'{side}-{kind}', vic, f'baked/{kind}-{vic}.npz')
        opt, times, length = LOOK[kind]
        sheet([(a, (120, 170, 235)), (v, (215, 120, 95))], times, f'stick-{kind}-{vic}.png', length, **opt)
        print(f'{kind} {time.time() - t0:.0f}s\n  A {a.report()}\n  V {v.report()}', flush=True)
else:
    os.makedirs('final', exist_ok=True)
    newest = max(os.path.getmtime(f) for f in (os.path.join(HERE, 'duelrig.py'), os.path.join(HERE, 'bake.py')))
    for kind in kinds:
        src = max(newest, os.path.getmtime(os.path.join(HERE, f'duel_{kind}.py')))
        for side, other in (('white', 'black'), ('black', 'white')):
            for vk in VICTIMS:
                p = f'final/{side}-{kind}__{other}-{vk}.npz'
                if os.path.exists(p) and os.path.getmtime(p) > src:
                    continue
                a, v = one(kind, f'{side}-{kind}', f'{other}-{vk}', p)
                print(f'{side}-{kind} x {other}-{vk} {time.time() - t0:.0f}s\n  A {a.report()}\n  V {v.report()}', flush=True)
print('done', round(time.time() - t0))
