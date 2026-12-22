"""Puts changed direction (scenes.py) into an already built pack without touching the clips: python redirect.py <pack dir>"""
import json
import os
import sys

from scenes import GAIN, SCENES

p = os.path.join(sys.argv[1], 'manifest.json')
m = json.load(open(p, encoding='utf-8'))
for kind, duel in m['duels'].items():
    new = SCENES[kind]()
    new['events'].sort(key=lambda e: e['t'])
    for e in new['events']:
        e['t'] = round(e['t'], 3)
        for k in ([e['kind'], e.get('armor')] if e['type'] == 'sound' and not e.get('voice') else []):
            assert not k or k in m['sounds'], 'pack has no sound ' + k
    duel.update(new)
m['sound_gain'] = {k: GAIN[k[5:]] for k in m['sounds']}
json.dump(m, open(p, 'w', encoding='utf-8', newline='\n'), separators=(',', ':'))
