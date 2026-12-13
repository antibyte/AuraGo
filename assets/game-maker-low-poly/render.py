"""Render the exported GLBs, not the authoring meshes. Blender CLI, MIT."""
from pathlib import Path
import argparse
import json
import sys
import bpy
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'internal/gamemaker/asset_packs/aurago-low-poly'


def look(obj,target):
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()


def render(asset,size=384):
    # Hidden custom bone shapes are not selected by select_all and otherwise
    # contaminate every later model's bounds. This process owns the whole scene.
    for obj in list(bpy.data.objects):bpy.data.objects.remove(obj,do_unlink=True)
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    scene=bpy.context.scene
    scene.render.engine='CYCLES';scene.cycles.samples=12;scene.cycles.use_denoising=True
    scene.cycles.max_bounces=3
    # Small thumbnails spend more time compiling GPU kernels than tracing.
    scene.cycles.device='CPU'
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast';scene.view_settings.exposure=-.5
    scene.render.resolution_x=scene.render.resolution_y=size
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='WEBP';scene.render.image_settings.quality=86
    scene.render.film_transparent=False
    if not scene.world:scene.world=bpy.data.worlds.new('Studio')
    scene.world.use_nodes=True
    bg=scene.world.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value=(.19,.23,.26,1);bg.inputs['Strength'].default_value=.55
    bpy.ops.import_scene.gltf(filepath=str(OUT/asset['lods'][0]['file']))
    bpy.context.view_layer.update()
    # Blender's glTF importer creates a hidden Icosphere as a bone display shape.
    # Frame the actual silhouette. Box corners include unused space around sails,
    # tails and wings, and bind-pose bounds miss animated limbs.
    depsgraph=bpy.context.evaluated_depsgraph_get()
    coordinates=[]
    for obj in scene.objects:
        if obj.type!='MESH' or not obj.name.startswith(asset['id']+'__'):
            continue
        evaluated=obj.evaluated_get(depsgraph)
        coordinates.extend(evaluated.matrix_world @ v.co for v in evaluated.data.vertices)
    low=Vector(tuple(min(v[i] for v in coordinates) for i in range(3)))
    high=Vector(tuple(max(v[i] for v in coordinates) for i in range(3)))
    center=(low+high)/2;extent=max(high-low)
    bpy.ops.mesh.primitive_plane_add(size=200*extent,location=(0,0,low.z-.0005*extent))
    ground=bpy.context.object;mat=bpy.data.materials.new('Backdrop')
    mat.use_nodes=True
    mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.048,.074,.102,1)
    ground.data.materials.append(mat)
    for name,offset,power,color in [('Key',(-3,-4,6),550,(1,.87,.69)),('Fill',(4,-1,3),280,(.67,.83,1)),('Rim',(0,4,4),650,(1,.92,.74))]:
        light=bpy.data.lights.new(name,'AREA');light.energy=power*extent**2;light.color=color;light.shape='DISK';light.size=extent*3
        obj=bpy.data.objects.new(name,light);scene.collection.objects.link(obj);obj.location=center+Vector(offset)*extent;look(obj,center)
    camera=bpy.data.cameras.new('Camera');camera.type='ORTHO';camera.ortho_scale=extent*1.55
    obj=bpy.data.objects.new('Camera',camera);scene.collection.objects.link(obj)
    direction={
        'ships': (2.6,-1.55,1.22), 'animals': (2.35,-1.85,.94),
        'aircraft': (2.25,-2,1.6), 'submarines': (2.3,-1.7,1),
        'fps': (2.4,-1.5,1.25), 'road': (2,-2.4,1.26),
        'people': (1,-2.8,.74), 'humans': (1,-2.8,.74),
        'landscape': (1.45,-2,2.1),
    }.get(asset['category'],(1.45,-2.3,1.25))
    if asset['id'] in ('architecture-stairs','architecture-ramp','harbor-stairs','harbor-ramp','architecture-room','architecture-roof-slope','landscape-road-ramp'):
        direction=(1.75,2.4,1.6)
    obj.location=center+Vector(direction)*extent;look(obj,center)
    rotation=obj.rotation_euler.to_matrix()
    span=[]
    for axis in (rotation.col[0],rotation.col[1]):
        values=[axis.dot(v-center) for v in coordinates]
        obj.location+=axis*((max(values)+min(values))*.5)
        span.append(max(values)-min(values))
    camera.ortho_scale=max(span)*1.17
    scene.camera=obj
    target=OUT/asset['preview'];target.parent.mkdir(parents=True,exist_ok=True)
    scene.render.filepath=str(target)
    bpy.ops.render.render(write_still=True)
    print('POLY_PREVIEW',asset['id'],target.stat().st_size,flush=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--only');parser.add_argument('--size',type=int,default=384)
    options=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    selected=set(options.only.split(',')) if options.only else None
    manifest=json.loads((OUT/'manifest.json').read_text())
    for asset in manifest['assets']:
        if not selected or asset['id'] in selected:
            render(asset,options.size)
            import hashlib
            data=(OUT/asset['preview']).read_bytes()
            asset['preview_file']=dict(file=asset['preview'],bytes=len(data),sha256=hashlib.sha256(data).hexdigest())
    (OUT/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf-8')
