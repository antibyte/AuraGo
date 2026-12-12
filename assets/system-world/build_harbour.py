"""Blender 5.2.2 LTS. Build the v4 architecture and four hash-pinned Tripo derivatives."""
import argparse
import hashlib
import json
from math import pi
from pathlib import Path
import shutil
import struct
import subprocess
import sys

import bpy
import bmesh
from mathutils import Matrix

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import kit3
import harbour_architecture as art
from harbour_skyline import estuary, strait

SOURCES = ['kit3.py', 'harbour_architecture.py', 'harbour_skyline.py', 'harbour-tripo.json', 'build_harbour.py']
BUILDINGS = dict(agent=art.spire, memory=art.archive, graph=art.garden, integrations=art.exchange,
                 missions=art.terminal, infra=art.works, operations=art.beacon,
                 pavilions=art.pavilions, studio=art.studio, estuary=estuary, strait=strait)
TRIPO = json.loads((HERE/'harbour-tripo.json').read_text(encoding='utf8'))['models']
TARGET = kit3.ROOT/'ui/3d/system-world/v4'
SCRATCH = kit3.ROOT/'disposable/system-world/renovation'


def checksum(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def architecture(name, lod, collection, materials):
    root, _ = kit3.create_asset(name, BUILDINGS[name], lod, collection, materials)
    for child in root.children:
        # Keep each building to one draw. UV.x selects its surface treatment.
        mesh = child.data
        colors = mesh.color_attributes.active_color
        uv = mesh.uv_layers.new(name='finish')
        for face in mesh.polygons:
            key = mesh.materials[face.material_index].name.removeprefix('city.')
            base, mode = art.FINISH[key]
            for i in face.loop_indices:
                light = colors.data[i].color[0] if mode != 1 else 1
                colors.data[i].color = (*(v*light for v in base), 1)
                uv.data[i].uv = (mode, 0)
            face.material_index = 0
        mesh.materials.clear()
        mesh.materials.append(materials['porcelain'])
    return root


def mark_joints(mesh, name):
    """Classify connected hard-shell pieces before decimation. RGB = head, right arm, left arm."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=.0001)
    color = bm.loops.layers.color.new('Joints')
    pending = set(bm.verts)
    while pending:
        stack, piece = [pending.pop()], []
        while stack:
            v = stack.pop()
            piece.append(v)
            for edge in v.link_edges:
                w = edge.other_vert(v)
                if w in pending:
                    stack.append(w)
                    pending.remove(w)
        y = sum(v.co.y for v in piece)/len(piece)
        head = min(v.co.z for v in piece) > (.517 if name == 'engineer' else .53)
        arm = not head and abs(y) > .143 and max(v.co.z for v in piece) > .20
        for v in piece:
            # The archivist has a continuous neck. Its top ring turns with the helmet.
            helmet = v.co.z > .614 if name == 'archivist' else head
            for loop in v.link_loops:
                loop[color] = (float(helmet), float(arm and y > 0), float(arm and y < 0), 1)
    bm.to_mesh(mesh)
    bm.free()
    mesh.color_attributes.active_color = mesh.color_attributes['Joints']
    mesh.color_attributes.render_color_index = 0


def derivative(name, lod, collection, raw):
    source = raw/(name+'.glb')
    if checksum(source) != TRIPO[name]['sha256']:
        raise ValueError(f'Unexpected Tripo source for {name}')
    bpy.ops.import_scene.gltf(filepath=str(source), import_pack_images=True)
    obj = bpy.context.object
    bot = name != 'meridian'
    if bot:
        mark_joints(obj.data, name)
        obj.data.transform(Matrix.Rotation(-pi/2, 4, 'Z'))
    obj.data.update()
    # Decimation follows marked islands. Preserve UV seams and the original embedded colour image.
    if lod:
        modifier = obj.modifiers.new('Reduction', 'DECIMATE')
        modifier.ratio = ([1, .5, .27] if bot else [1, .38, .14])[lod]
        if bot:
            # Keep the curved visor and its UVs intact. Collapsing even a
            # single long triangle across the lens can cut through an eye.
            outside = obj.vertex_groups.new(name='Outside visor')
            outside.add([v.index for v in obj.data.vertices
                         if not (v.co.y < -.088 and v.co.z > .57 and abs(v.co.x) < .202)], 1, 'REPLACE')
            modifier.vertex_group = outside.name
            modifier.vertex_group_factor = 100
        modifier.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    obj.name = name
    obj['component'] = name
    mat = obj.data.materials[0]
    mat.name = 'studio.'+name
    mat.use_backface_culling = True
    for node in list(mat.node_tree.nodes):
        if node.type == 'TEX_IMAGE':
            # The always-loaded coarse robot supplies the enamel for every LOD.
            # gltfpack -kv retains the UVs on the two geometry-only refinements.
            if bot and lod != 2:
                mat.node_tree.nodes.remove(node)
            else:
                node.image.name = name+'-enamel'
    root = bpy.data.objects.new(name+'-origin', None)
    collection.objects.link(root)
    root['asset_id'] = name+'-origin'
    obj.parent = root
    return root


def pack(packer, raw, target):
    command = [shutil.which('node'), str(packer)] if packer else [shutil.which('npx'), '--yes', 'gltfpack@1.3.0']
    proc = subprocess.run(command+['-i', str(raw), '-o', str(target), '-cc', '-kn', '-km', '-kv', '-vtf'],
                          capture_output=True, text=True)
    if proc.returncode and 'UV_HANDLE_CLOSING' not in proc.stderr:
        raise RuntimeError(proc.stderr or proc.stdout)
    data = target.read_bytes()
    doc = json.loads(data[20:20+struct.unpack_from('<I', data, 12)[0]])
    assert 'EXT_meshopt_compression' in doc['extensionsRequired']
    faces = sum(doc['accessors'][p['indices']]['count']//3 for m in doc['meshes'] for p in m['primitives'])
    return {'file': target.name, 'bytes': len(data), 'sha256': checksum(target), 'triangles': faces}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--packer', type=Path, help='Path to gltfpack@1.3.0/cli.js')
    parser.add_argument('--raw', type=Path, default=SCRATCH)
    parser.add_argument('--out', type=Path, default=TARGET)
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    args.out.mkdir(exist_ok=True, parents=True)
    SCRATCH.mkdir(exist_ok=True, parents=True)
    if args.packer and json.loads(args.packer.with_name('package.json').read_text())['version'] != '1.3.0':
        raise ValueError('Expected gltfpack 1.3.0')
    records = []
    for name in [*BUILDINGS, *TRIPO]:
        for lod in range(3):
            bpy.ops.wm.read_factory_settings(use_empty=True)
            collection = bpy.context.scene.collection
            if name in TRIPO:
                root = derivative(name, lod, collection, args.raw)
            else:
                kit3.PALETTE.update({k: ((*v, 1), .2, .4, 0, 1) for k, (v, _) in art.FINISH.items()})
                root = architecture(name, lod, collection, kit3.materials())
            dest = args.out/f'{name}.lod{lod}.glb'
            meta = kit3.export_asset(root, SCRATCH/'unpacked.glb')
            record = pack(args.packer, SCRATCH/'unpacked.glb', dest)
            record.update(bounds=meta['bounds'], origin='Tripo Studio' if name in TRIPO else 'MIT')
            records.append(record)
            print('PACKED', record['file'], record['triangles'], record['bytes'], flush=True)
    manifest = {'schema': 1, 'blender': bpy.app.version_string, 'packer': 'gltfpack@1.3.0',
                'sources': {name: kit3.source_hash(HERE/name) for name in SOURCES}, 'files': records}
    (args.out/'manifest.json').write_text(json.dumps(manifest, indent=2)+'\n', encoding='utf8', newline='\n')


if __name__ == '__main__':
    main()
