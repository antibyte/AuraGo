"""Reproducible Blender authoring/export. Run with --background --python ... --.

--only accepts comma-separated catalog IDs for a focused production iteration.
--out <dir> writes a draft (models/, previews/, animations/, manifest.json and
source/) and leaves the repository untouched.
Full builds write ten retained .blend scenes and the complete runtime catalog.
Without --out, --only must select whole categories, because each category
shares one retained .blend.
"""
from pathlib import Path
import argparse
import hashlib
import json
import shutil
import struct
import sys
sys.dont_write_bytecode=True
from math import pi
import bpy
import numpy as np
from mathutils import Vector, Matrix

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
from catalog import entries, VERSION, PACK_ID, HUMAN_ACTIONS, CATEGORY_NAMES
from geometry import Mesh, xyz
import lod
from road import vehicle
from aircraft import aircraft
from spacecraft import space
from characters import humanoid, armature, animate, human_pose

ROOT=HERE.parents[1]
OUT=ROOT/'internal/gamemaker/asset_packs'/PACK_ID
SOURCE=HERE/'production'
PACK=OUT


def draft(path,libraries=('humanoid-v1',)):
    """Redirect every output to ``path``; return (out, source).

    The shared animation library is copied from the committed pack so that a
    draft never rebuilds it.
    """
    out=Path(path).resolve()
    assert not out.is_relative_to(ROOT/'internal'),'--out must not point into the runtime packs'
    (out/'animations').mkdir(parents=True,exist_ok=True)
    for name in libraries:
        for suffix in ('.glb','.json'):
            shutil.copyfile(PACK/'animations'/(name+suffix),out/'animations'/(name+suffix))
    return out,out/'source'


def check_selection(only):
    """A partial category would replace its retained .blend with a partial scene."""
    partial=sorted({e['category'] for e in entries() if e['id'] in only}
                   &{e['category'] for e in entries() if e['id'] not in only})
    if partial:
        sys.exit('Refusing --only without --out: it would overwrite production/<category>.blend with a '
                 'partial scene ('+', '.join(partial)+'). Use --out <dir> or select whole categories.')


def json_write(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n',encoding='utf-8',newline='\n')


def glb_document(path):
    data=path.read_bytes(); length=struct.unpack_from('<I',data,12)[0]
    return data,json.loads(data[20:20+length]),length


def compact(doc,blob):
    """Store vertex colours and skin weights as normalized bytes instead of floats.

    Both are core glTF, need no extension and save about a quarter of a file.
    Weights keep an exact sum of one (largest remainder). Returns the new buffer.
    """
    kinds={};joints={}
    for mesh in doc.get('meshes',[]):
        for primitive in mesh['primitives']:
            for name in ('COLOR_0','WEIGHTS_0'):
                if name in primitive['attributes']:kinds[primitive['attributes'][name]]=name
            if 'WEIGHTS_0' in primitive['attributes']:
                joints[primitive['attributes']['WEIGHTS_0']]=primitive['attributes']['JOINTS_0']
    packed={}
    for index,name in kinds.items():
        accessor=doc['accessors'][index];view=doc['bufferViews'][accessor['bufferView']]
        if accessor['componentType']!=5126:continue
        width=int(accessor['type'][-1]);count=accessor['count']
        assert view['byteLength']==count*width*4 and accessor['bufferView'] not in packed,'shared buffer view'
        values=np.frombuffer(blob,'<f4',count*width,view.get('byteOffset',0)).reshape(count,width).astype(float)
        if name=='COLOR_0':
            data=np.full((count,4),255,np.uint8);data[:,:width]=np.rint(np.clip(values,0,1)*255)
        else:
            scaled=values/values.sum(1,keepdims=True)*255;low=np.floor(scaled+1e-9)
            missing=(255-low.sum(1)).astype(int)
            rank=np.argsort(np.argsort(low-scaled,axis=1,kind='stable'),axis=1,kind='stable')
            data=(low+(rank<missing[:,None])).astype(np.uint8)
            assert (data.sum(1,dtype=int)==255).all()
            # A weight that rounds to nothing must not keep pointing at a bone.
            other=doc['accessors'][joints[index]];source=doc['bufferViews'][other['bufferView']]
            kind={5121:'<u1',5123:'<u2'}[other['componentType']]
            bones=np.frombuffer(blob,kind,count*4,source.get('byteOffset',0)).reshape(count,4).copy()
            bones[data==0]=0;packed[other['bufferView']]=bones.tobytes()
        packed[accessor['bufferView']]=data.tobytes()
        accessor.update(componentType=5121,type='VEC4',normalized=True)
        accessor.pop('min',None);accessor.pop('max',None)
    result=bytearray()
    for index,view in enumerate(doc.get('bufferViews',[])):
        start=view.get('byteOffset',0);data=packed.get(index,blob[start:start+view['byteLength']])
        view.update(byteOffset=len(result),byteLength=len(data))
        result+=data+bytes(-len(data)%4)
    if doc.get('buffers'):doc['buffers'][0]['byteLength']=len(result)
    return bytes(result)


def share_points(doc,blob):
    """Let neighbouring triangles use one point where all its data is equal.

    Blender splits a flat face whose triangles differ in the last digits of
    their normal. Normals count as equal below 0.03 degrees; the first is kept.
    Equal parts such as wheels share one index list, so they are welded together.
    """
    views=doc.get('bufferViews',[]);kinds={5121:'<u1',5123:'<u2',5125:'<u4',5126:'<f4'};packed={};lists={}
    def table(index):
        accessor=doc['accessors'][index];view=views[accessor['bufferView']]
        assert index not in packed and 'byteStride' not in view and not accessor.get('byteOffset'),'shared accessor'
        width=1 if accessor['type']=='SCALAR' else int(accessor['type'][-1])
        return np.frombuffer(blob,kinds[accessor['componentType']],accessor['count']*width,view.get('byteOffset',0)).reshape(-1,width)
    for mesh in doc.get('meshes',[]):
        for primitive in mesh['primitives']:
            lists.setdefault(primitive['indices'],{}).update({index:name for name,index in primitive['attributes'].items()})
    for indices,fields in lists.items():
        rows={index:table(index) for index in fields}
        keys=[np.rint(data*2000).astype('<i4') if fields[index]=='NORMAL' else data+0 for index,data in rows.items()]
        key=np.concatenate([np.ascontiguousarray(data).view('<u1').reshape(len(data),-1) for data in keys],1)
        _,first,group=np.unique(key,axis=0,return_index=True,return_inverse=True)
        order=np.argsort(first);place=np.empty(len(order),int);place[order]=np.arange(len(order))
        corners=table(indices);packed[indices]=place[group.reshape(-1)[corners]].astype(corners.dtype)
        packed.update({index:data[first[order]] for index,data in rows.items()})
    result=bytearray();owner={accessor['bufferView']:index for index,accessor in enumerate(doc.get('accessors',[])) if index in packed}
    for index,view in enumerate(views):
        start=view.get('byteOffset',0);data=blob[start:start+view['byteLength']]
        if index in owner:
            data=packed[owner[index]].tobytes();doc['accessors'][owner[index]]['count']=len(packed[owner[index]])
        view.update(byteOffset=len(result),byteLength=len(data))
        result+=data+bytes(-len(data)%4)
    if doc.get('buffers'):doc['buffers'][0]['byteLength']=len(result)
    return bytes(result)


def shortest(value):
    """Write every number with the fewest digits that give the same 32-bit float."""
    if isinstance(value,dict):return {key:shortest(item) for key,item in value.items()}
    if isinstance(value,list):return [shortest(item) for item in value]
    if not isinstance(value,float):return value
    text=next(text for text in (f'{value:.{digits}g}' for digits in range(1,18)) if np.float32(text)==np.float32(value))
    return int(float(text)) if float(text).is_integer() else float(text)


def canonicalize(path):
    data,doc,length=glb_document(path)
    for i,mesh in enumerate(doc.get('meshes',[])):mesh['name']='mesh'+str(i)
    for scene in doc.get('scenes',[]):scene['name']='AuraGoLowPoly'
    for animation in doc.get('animations',[]):animation['name']=animation.get('name','').split('__')[-1]
    blob=share_points(doc,compact(doc,data[28+length:]));doc=shortest(doc)
    payload=json.dumps(doc,separators=(',',':'),sort_keys=True).encode()
    payload+=b' '*(-len(payload)%4)
    tail=struct.pack('<II',len(blob),0x004E4942)+blob
    data=struct.pack('<III',0x46546C67,2,20+len(payload)+len(tail))+struct.pack('<II',len(payload),0x4E4F534A)+payload+tail
    path.write_bytes(data)
    return doc


def export(objects,path,animations=False):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects.values():obj.select_set(True)
    bpy.context.view_layer.objects.active=objects['root']
    bpy.context.view_layer.update()
    path.parent.mkdir(parents=True,exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,
        use_active_scene=True,export_animations=animations,export_animation_mode='NLA_TRACKS',
        export_frame_range=False,export_cameras=False,export_lights=False,export_extras=True,
        export_texcoords=False,export_normals=True,export_tangents=False,export_yup=True,
        export_apply=False,export_optimize_animation_size=True,export_anim_slide_to_zero=True)
    doc=canonicalize(path)
    triangles=sum(doc['accessors'][p['indices']]['count']//3 for m in doc.get('meshes',[]) for p in m['primitives'] if 'indices' in p)
    return dict(file=path.relative_to(OUT).as_posix(),bytes=path.stat().st_size,
                sha256=hashlib.sha256(path.read_bytes()).hexdigest(),triangles=triangles),doc


def export_levels(objects,g,triangles,size,limits=lod.LIMIT):
    """Export LOD1 and LOD2 of a model whose LOD0 has ``triangles`` triangles.

    A level that would hardly differ from the one before is left out. The runtime
    plays the clips of LOD0 on every level, so the others carry none.
    """
    meshes=[obj for obj in objects.values() if obj.type=='MESH'];original={obj:obj.data for obj in meshes}
    records=[];asset=g.id;movers={part['node'] for part in g.moving}
    for level,reduced in lod.levels(meshes,((1,triangles*3//8),(2,triangles//6)),max(size),movers,limits):
        path=OUT/'models'/f'{asset}.lod{level}.glb';path.unlink(missing_ok=True)
        count=sum(len(mesh.polygons) for mesh in reduced.values())
        if len(records)==level-1 and count<=lod.WORTH*triangles:
            for obj in meshes:obj.data=reduced[obj]
            record,_=export(objects,path)
            record['level']=level;records.append(record);triangles=record['triangles']
        for obj in meshes:
            obj.data=original[obj];bpy.data.meshes.remove(reduced[obj])
    return records


def build_asset(entry,scene):
    category=entry['category'];bones=None;actions=[];pose_fn=None
    if category=='road':g=vehicle(entry)
    elif category=='aircraft':g=aircraft(entry)
    elif category=='space':g=space(entry)
    elif category=='humans':g,bones=humanoid(entry)
    elif category=='animals':
        from animals import animal
        g,bones,actions,pose_fn=animal(entry)
    elif category=='fps':
        from fps import fps
        g,bones,actions,pose_fn=fps(entry)
    else:
        from environment import environment
        g=environment(entry)
    collection=bpy.data.collections.new(entry['id']);scene.collection.children.link(collection)
    rig=armature(entry['id']+'__rig',bones,collection) if bones else None
    root,objects=g.objects(collection,rig)
    root['asset_id']=entry['id'];root['license']='MIT'
    objects['root']=root
    pts=[Vector(v) for part in g.parts.values() for v in part['vertices']]
    low=[min(v[i] for v in pts) for i in range(3)];high=[max(v[i] for v in pts) for i in range(3)]
    centered=category in ('aircraft','space','fps')
    # Generated geometry already uses the ground plane; trim tiny numerical drift.
    if not centered and abs(low[1])>.00001:
        root.location.z=-low[1];high[1]-=low[1];low[1]=0
    desc={k:entry[k] for k in ('id','name','category','description','tags')}
    desc.update(kind='model3d',view='3d',entity=entry['id'],forward='+Z',up='+Y',units='metres',
                bounds=dict(min=[round(x,5) for x in low],max=[round(x,5) for x in high]),
                origin=('camera' if entry['design'].startswith('arms-') else 'grip') if category=='fps' else 'center' if centered else 'base',
                collider=dict(type='compound',shapes=g.colliders) if g.colliders else dict(type='capsule' if category in ('humans','animals') else 'box',center=[round((a+b)/2,5) for a,b in zip(low,high)],size=[round(b-a,5) for a,b in zip(low,high)]),
                sockets=[dict(id=n,node=objects['socket_'+n].name) for n in g.sockets],
                connections=g.connections,moving_parts=g.moving,
                rig=('humanoid-v1' if category=='humans' else 'fps-arms-v1' if entry['design'].startswith('arms-') else entry['id']+'-v1') if bones else '',animations=[],lods=[])
    if actions:
        desc['animations']=animate(rig,bones,actions,pose_fn,entry['id'])
    elif g.moving:
        desc['animations']=animate_parts(g,objects)
    if category=='fps':
        desc['views']=['first-person'] if entry['design'].startswith('arms-') else ['world','first-person']
        if entry['design'].startswith('arms-') or entry['design'] in ('pistol','smg','rifle','shotgun','sniper','energy-pistol','plasma-rifle','heavy-blaster'):
            desc['fps_binding']=dict(rig='fps-arms-v1',parent='shared-view',weapon_translation=[.12,.01,.145],
                arm_action_prefix='pistol_' if entry['design'] in ('pistol','energy-pistol') else '',
                timing='Start matching weapon and arm actions together; update with the same delta. Recoil is already baked.')
    result,doc=export(objects,OUT/'models'/f"{entry['id']}.lod0.glb",bool(desc['animations']))
    result['level']=0;desc['lods'].append(result)
    assert {a['name'] for a in doc.get('animations',[])}=={a['id'] for a in desc['animations']},entry['id']
    if result['triangles']>=1000:
        desc['lods']+=export_levels(objects,g,result['triangles'],[b-a for a,b in zip(low,high)])
    if category=='humans':
        library=OUT/'animations/humanoid-v1.glb'
        # A geometry revision must not replace the shared, pinned animation
        # dependency of characters already imported into a project.
        if not library.exists():
            clips=animate(rig,bones,HUMAN_ACTIONS,human_pose,'humanoid')
            result,doc=export(objects,library,True)
            exported={a['name'] for a in doc.get('animations',[])}
            assert exported==set(HUMAN_ACTIONS),(entry['id'],exported)
            json_write(OUT/'animations/humanoid-v1.json',dict(file=result,clips=clips))
        shared=json.loads((OUT/'animations/humanoid-v1.json').read_text())
        desc['animation_library']=shared['file']
        desc['animations']=shared['clips']
    desc['preview']='previews/'+entry['id']+'.webp'
    preview=OUT/desc['preview']
    if preview.exists():
        data=preview.read_bytes()
        desc['preview_file']=dict(file=desc['preview'],bytes=len(data),sha256=hashlib.sha256(data).hexdigest())
    return desc,root


def animate_parts(g,objects):
    """Bake open/close once; continuous wheels and propellers stay game-driven."""
    parts=[m for m in g.moving if m['kind'] in ('hinge','slide','lift')]
    if not parts:return []
    for m in parts:
        obj=next(o for o in objects.values() if o.name==m['node'])
        rest=obj.location.copy();obj.rotation_mode='AXIS_ANGLE'
        for action in ('open','close'):
            obj.animation_data_create();clip=bpy.data.actions.new(g.id+'__'+action)
            obj.animation_data.action=clip
            for frame,fraction in ((1,0),(10,.25),(20,.75),(31,1)):
                if action=='close':fraction=1-fraction
                if m['kind']=='hinge':
                    key=next(k for k,v in objects.items() if v==obj)
                    sign=-1 if g.pivots[key][0][0]>0 else 1
                    if key in getattr(g,'outward',()):sign=-sign
                    axis=xyz(m['axis']);obj.rotation_axis_angle=(sign*fraction*pi*.52,*axis)
                    obj.keyframe_insert('rotation_axis_angle',frame=frame)
                else:
                    obj.location=rest+xyz(m['axis'])*fraction*(2.4 if m['kind']=='lift' else 1.25)
                    obj.keyframe_insert('location',frame=frame)
            track=obj.animation_data.nla_tracks.new();track.name=action
            strip=track.strips.new(action,1,clip);track.mute=True
        obj.animation_data.action=None;obj.location=rest;obj.rotation_axis_angle=(0,0,0,1)
    return [dict(id=n,duration=1,loop=False,speed=0) for n in ('open','close')]


def build(only=None):
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
    SOURCE.mkdir(parents=True,exist_ok=True);OUT.mkdir(parents=True,exist_ok=True)
    selected=[e for e in entries() if not only or e['id'] in only]
    assert selected,'No matching catalog IDs'
    all_metadata=[]
    for category in dict.fromkeys(e['category'] for e in selected):
        scene=bpy.data.scenes.new('AuraGo '+CATEGORY_NAMES[category])
        bpy.context.window.scene=scene;scene.render.fps=30
        roots=[]
        for entry in (e for e in selected if e['category']==category):
            meta,root=build_asset(entry,scene)
            all_metadata.append(meta);roots.append(root)
            print('POLY_EXPORTED',entry['id'],sum(l['bytes'] for l in meta['lods']),flush=True)
        for i,root in enumerate(roots):root.location.x+=(i%6)*24;root.location.y+=(i//6)*24
        bpy.data.libraries.write(str(SOURCE/(category+'.blend')),{scene},compress=True)
        # Release production meshes before the next category; .blend retains editable sources.
        for obj in list(scene.objects):bpy.data.objects.remove(obj,do_unlink=True)
        bpy.data.scenes.remove(scene)
        bpy.ops.outliner.orphans_purge(do_recursive=True)
    metadata_path=OUT/'manifest.json'
    if only and metadata_path.exists():
        current=json.loads(metadata_path.read_text())['assets']
        all_metadata=sorted([e for e in current if e['id'] not in only]+all_metadata,key=lambda e:e['id'])
    manifest=dict(id=PACK_ID,version=VERSION,schema_version=1,kind='model3d',name='AuraGo Low Poly',
        description='220 original low-poly models: vehicles, worlds, modular interiors, animated people, animals and FPS equipment.',
        tags=['3d','low-poly','vehicles','space','buildings','nature','characters','fps'],
        license='MIT',generator='Blender '+bpy.app.version_string+' / assets/game-maker-low-poly/build.py',
        units='metres',up='+Y',forward='+Z',budget_bytes=100*1024*1024,
        categories=[dict(id=k,name=v) for k,v in CATEGORY_NAMES.items()],assets=sorted(all_metadata,key=lambda a:a['id']))
    json_write(metadata_path,manifest)
    (OUT/'LICENSE.txt').write_text((ROOT/'LICENSE').read_text(encoding='utf-8'),encoding='utf-8',newline='\n')
    total=sum(p.stat().st_size for p in OUT.rglob('*') if p.is_file() and SOURCE not in p.parents)
    assert total<=manifest['budget_bytes'],total
    print('POLY_COMPLETE',len(all_metadata),'models',total,'bytes',flush=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--only');parser.add_argument('--out')
    options=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    selected=set(options.only.split(',')) if options.only else None
    if options.out:OUT,SOURCE=draft(options.out)
    elif selected:check_selection(selected)
    build(selected)
