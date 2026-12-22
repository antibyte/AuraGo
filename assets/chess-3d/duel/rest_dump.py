"""Reads the rest pose of the twelve figures from the shipped GLBs: python <this dir>/rest_dump.py -> rest.json (current directory)"""
import json
import os
import struct

HERE = os.path.dirname(os.path.abspath(__file__))
FIGURES = os.path.join(HERE, '..', '..', '..', 'ui', '3d', 'chess', 'figures-v1')
out = {}
for f in sorted(os.listdir(FIGURES)):
    if not f.endswith('.glb'):
        continue
    with open(os.path.join(FIGURES, f), 'rb') as h:
        h.read(12)
        n, _ = struct.unpack('<II', h.read(8))
        doc = json.loads(h.read(n))
    nodes = doc['nodes']
    parent = {c: i for i, node in enumerate(nodes) for c in node.get('children', [])}
    skin = doc['skins'][0]
    joints = {}
    for i in skin['joints']:
        node, p = nodes[i], parent.get(i)
        joints[node['name']] = dict(parent=nodes[p]['name'] if p is not None else None, t=node.get('translation', [0, 0, 0]),
                                    r=node.get('rotation', [0, 0, 0, 1]), s=node.get('scale', [1, 1, 1]))
    above, p = [], parent.get(next(i for i in skin['joints'] if nodes[i]['name'] == 'Root'))
    while p is not None:
        node = nodes[p]
        above.append([node.get('name'), node.get('translation'), node.get('rotation'), node.get('scale')])
        p = parent.get(p)
    out[f[:-4]] = dict(joints=joints, above=above, clips=[a['name'] for a in doc.get('animations', [])])
json.dump(out, open('rest.json', 'w'))
print(len(out), 'figures')
