"""Score the foley takes with earshot (one process, models load once).  <earshot python> evaluate.py <dir> [kind...]"""
import glob
import json
import os
import sys

from earshot import api

D = sys.argv[1]
REPO = 'C:/Users/Andi/Documents/repo/AuraGo/internal/gamemaker/asset_packs/aurago-sounds/sounds/'
Q = {
    'step-boots': ('a footstep of a leather boot on a wooden floor',
                   ['a knock on a wooden door', 'a hand slapping a table', 'a book dropped on a table', 'a kick drum']),
    'step-soft': ('a soft footstep on a wooden floor with fabric rustling',
                  ['a knock on a wooden door', 'paper rustling', 'a kick drum', 'wind blowing']),
    'step-armor': ('a footstep of a knight in metal plate armour, metal clanking',
                   ['a footstep on a wooden floor', 'keys jingling', 'a metal pot dropped', 'a bell ringing']),
    'swing': ('a sword swung fast through the air', ['a gust of wind', 'a car passing by', 'a whip crack']),
    'hit-armor': ('a sword striking metal plate armour',
                  ['a metal pot dropped', 'a bell ringing', 'a hammer on an anvil', 'a door slam']),
    'hit-cloth': ('a punch hitting a body', ['a kick drum', 'a knock on a door', 'a pillow being hit']),
    'fall-armor': ('a person in metal armour falling onto the floor, metal clattering',
                   ['metal pans dropped on the floor', 'a door slam', 'footsteps', 'a car crash']),
    'fall-cloth': ('a body falling onto a wooden floor',
                   ['a door slam', 'a heavy box dropped', 'footsteps', 'a kick drum']),
}
REFS = {'step-boots': ['step-wood.wav', 'step-stone.wav'], 'step-armor': ['step-wood.wav', 'step-metal.wav'],
        'hit-armor': ['impact-metal.wav'], 'hit-cloth': ['impact-flesh.wav'], 'fall-cloth': ['impact-flesh.wav']}

kinds = sys.argv[2:] or list(Q)
rows = []
for kind in kinds:
    query, alts = Q[kind.replace('-cc0', '')]
    files = sorted(glob.glob(os.path.join(D, f'{kind}-*.wav'))) + ([REPO + f for f in REFS.get(kind, [])] if '-cc0' not in kind else [])
    for path in files:
        m = api.match(path, query, alts=alts)
        rl = api.realness(path)
        de = api.describe(path, top=3)
        mz = m.get('z') if isinstance(m, dict) else getattr(m, 'z', None)

        def g(obj, *keys):
            for k in keys:
                if isinstance(obj, dict) and k in obj:
                    return obj[k]
            return None
        row = {'kind': kind, 'file': os.path.basename(path), 'z': round(g(m, 'z') or 0, 2), 'verdict': g(m, 'verdict'),
               'p_vs_alts': g(m, 'p_vs_alts'), 'p_real': g(rl, 'p_real'), 'real': g(rl, 'verdict'),
               'audioset': [(a.get('label'), round(a.get('p', a.get('prob', 0)), 2)) for a in (g(de, 'audioset', 'audioset_top') or [])[:3]] if isinstance(g(de, 'audioset', 'audioset_top'), list) else g(de, 'audioset', 'audioset_top'),
               'summary': (g(de, 'summary') or '')[:220]}
        rows.append(row)
        print(json.dumps(row, default=str), flush=True)
json.dump(rows, open(os.path.join(D, 'scores.json'), 'w'), indent=1, default=str)
