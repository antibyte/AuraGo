"""Voxel Territory figure studio. Run with Blender 5.3 in background mode."""
import bpy
import json
import math
import sys
import hashlib
from pathlib import Path
from collections import defaultdict

root = Path(__file__).resolve().parents[2]
output = root / 'ui/3d/voxel-territory'
output.mkdir(exist_ok=True, parents=True)
parts = {}
# Local coordinates in centimetres: +Y up, -Z forward. Compile exposed
# patches, greedily joining adjacent cells of the same cloth or metal.
def begin(res=2):
    global vox, size
    vox, size = {}, res

def shape(c, extent, mat, roundness=0, cap=None):
    ranges = [range(math.floor((p-e)/size), math.ceil((p+e)/size)) for p,e in zip(c,extent)]
    for x in ranges[0]:
        for y in ranges[1]:
            if cap and not cap[0] <= (y+.5)*size < cap[1]:
                continue
            for z in ranges[2]:
                pt=(x,y,z)
                if roundness and sum(abs(((v+.5)*size-p)/e)**roundness for v,p,e in zip(pt,c,extent))>1:
                    continue
                vox[pt]=mat

def bake(name):
    planes=defaultdict(set)
    for pt,material in vox.items():
        for axis in range(3):
            for sign in (-1,1):
                adj=list(pt)
                adj[axis]+=sign
                if tuple(adj) in vox:
                    continue
                key=(axis,sign,pt[axis]+int(sign>0),material)
                planes[key].add((pt[(axis+1)%3],pt[(axis+2)%3]))
    quads=[]
    for (axis,sign,l,material),tiles in sorted(planes.items()):
        while tiles:
            a,b=min(tiles)
            w=h=1
            while (a+w,b) in tiles:
                w+=1
            while all((a+i,b+h) in tiles for i in range(w)):
                h+=1
            for i in range(w):
                for j in range(h):
                    tiles.remove((a+i,b+j))
            quads.extend([axis,sign,l*size,a*size,b*size,w*size,h*size,material])
    parts[name]=quads

# Materials: jacket, trousers, shadow cloth, strap, brass, leather, skin, hair,
# eyes, helmet, scarf, canvas, pale trim, class colour, blackened metal, timber.
for variation in range(3):
    begin(1)
    shape((0,6,0),(6,8,6),6,3)
    shape((0,15,0),(9,12,10),6,2.7)
    shape((0,11,-4),(7,7,6),6,3)
    shape((0,19,4),(9,8,7),7,3)
    for s in (-1,1):
        shape((9*s,13,0),(1.6,3,2),6,2.5)
        shape((4*s,16,-9),(2.6,.8,1.3),7)
        shape((4*s,14.5,-9.6),(1,.65,1),8)
        shape((8*s,11,-4),(1,6,1.5),3)
    shape((0,12,-10),(1.5,2.5,1.8),6,3)
    shape((0,8,-10),(3,.7,.6),5)
    if variation!=1:
        shape((0,9,-10),(4,1,1),7,4)
    if variation==2:
        shape((0,6,-6),(7,3.8,5),7,3)
    bake('face'+str(variation))
for team in range(2):
    begin(1)
    shape((0,19,0),(12,11 if team else 12,13),9,2.25 if team else 2, (18,36))
    shape((0,19,0),(13,1.35,15),9,3)
    shape((0,21,0),(12,1,13),2,3)
    if team:
        shape((0,18,6),(13,3,9),9,3)
    else:
        for i in range(-9,10,3):
            shape((i,25,0),(.5,1,11-abs(i)*.45),2)
    shape((0,21,-13),(2,2,.75),13)
    bake('helmet'+str(team))
begin()
shape((0,26,0),(20,28,12),0,3.8)
shape((0,45,0),(24,10,12),0,3)
shape((0,9,0),(19,10,12),0,4)
shape((0,53,0),(12,4,11),10,3)
shape((0,15,0),(21,4,13),5,6)
shape((0,15,-13),(4,3,2),4)
for s in (-1,1):
    for i in range(10):
        shape((s*(9+i*.65),20+i*3.5,-11),(2.1,2.3,1.6),3)
    shape((s*9,35,-12),(6,5,2),2)
    shape((s*9,38,-14),(6,1,1),0)
    shape((s*13,18,-13),(6,6,3),11,6)
    shape((s*13,19,-16),(1,3,1),5)
for y in range(24,49,6):
    shape((0,y,-12),(1,1,1),4)
bake('torso')
for role in range(5):
    begin()
    width=[19,14,16,15,12][role]
    shape((0,31,14),(width,17,7),11,5)
    shape((0,42,19),(width,5,4),2,4)
    for x in (-7,7):
        shape((x,30,21),(2,15,1.5),5)
    if role==1:
        shape((0,31,22),(8,8,1),12)
        shape((0,31,23),(2,6,1),13)
        shape((0,31,23),(6,2,1),13)
    elif role==3:
        shape((0,30,23),(10,12,4),14)
        shape((8,54,24),(1,19,1),14)
        for i in range(4):
            shape((0,24+i*3,27),(6,1,1),2)
    elif role==2:
        shape((0,45,21),(20,5,5),15,4)
        shape((-16,25,19),(3,16,4),14)
    elif role==4:
        shape((0,26,20),(16,4,4),10,3)
        shape((0,51,3),(15,5,10),10,2)
    else:
        shape((0,45,20),(22,6,6),1,3)
        for s in (-1,1):
            shape((s*11,45,21),(2,7,7),5)
    bake('pack'+str(role))
begin()
shape((0,-14,0),(8,17,9),0,3.5)
shape((0,-9,0),(8.2,3,9.3),2,4)
shape((0,-10,-8),(4,3,1.5),13)
bake('upper')
begin()
shape((0,-13,0),(7,15,7),0,3.5)
shape((0,-23,0),(7,4,7),3,3.8)
bake('arm')
begin(1)
shape((0,-5,0),(4,7,5),5,3.5)
shape((-3,-4,-4),(2,3,3),5,3.2)
bake('hand')
begin()
shape((0,-19,0),(10,23,11),1,3.4)
shape((0,-32,-6),(10,7,6),2,3)
bake('thigh')
begin()
shape((0,-13,0),(9,17,9),1,3)
shape((0,-28,0),(8,14,8),5,3)
for y in range(-32,-17,4):
    shape((0,y,-7),(5,1,2),3)
bake('leg')
begin()
shape((0,4,-4),(8,7,14),5,3.5)
shape((0,0,-5),(8,2,15),8,5)
bake('boot')

# The stolen uniform leaves a shirtless figure in period cotton boxers.
# Keep the original joint pivots and face. The alternate palette uses
# slots 10-12 for the woven hem, waist stripe and undyed cotton.
begin()
shape((0,27,0),(16,25,10),6,3)
shape((0,40,0),(19,14,11),6,3.5)
shape((0,46,0),(22,7,9),6,3)
shape((0,53,-2),(7,8,7),6,3)
for s in (-1,1):
    shape((s*9,38,-8),(9,7,4),6,3)
shape((0,2,0),(20,10,12),12,4)
shape((0,9,0),(19,3,12),10,5)
shape((0,9,0),(19,1,12),11,5)
shape((0,2,-11),(2,5,2),10)
bake('bare-torso')
begin()
shape((0,-20,0),(9,23,9),6,3)
shape((0,-7,0),(10,13,11),12,4)
shape((0,-17,0),(10,2,11),10,4)
bake('bare-thigh')
begin()
shape((0,-19,0),(6,23,6),6,3.5)
shape((0,-15,2),(7,14,6),6,3)
shape((0,-2,-3),(7,6,5),6,3)
bake('bare-leg')
begin()
shape((0,3,-4),(6,6,10),6,3)
shape((0,1,-11),(6,4,7),6,3)
bake('bare-boot')
begin()
shape((0,-13,0),(7,17,7),6,3)
shape((0,-3,0),(8,9,8),6,2.4)
bake('bare-upper')
begin()
shape((0,-12,0),(5,15,5),6,3)
shape((0,-8,0),(6,10,6),6,2.5)
bake('bare-arm')

# Fictional, exaggerated silhouettes for the first-person view.
for role in range(5):
    begin(1)
    shape((0,-2,-3),(4,6,18),15,4)
    shape((0,1,-17),(4,4,19),14,4)
    shape((0,2,-40),(2.3,2.3,12+role*2),8,3)
    shape((0,-1,-30),(4,3,10),15,4)
    for i in range(7):
        shape((0,2,-30-i*2),(3,3,.6),14)
    shape((0,5,-12),(3,1,7),2)
    shape((0,2,-5),(4.5,2,1),4)
    shape((0,-5,-16),(4,1,3),13)
    if role==4:
        # Hollow optic. Keep a 4 cm aperture for the two transparent
        # lenses in rifle-optics.js. Only the rings catch a brighter edge.
        for z in range(-28, -10):
            for x in range(-3, 3):
                for y in range(5, 11):
                    dx, dy = abs(x + 0.5), abs(y - 7.5)
                    if max(dx, dy) < 2 or dx + dy > 4:
                        continue
                    vox[x, y, z] = 2 if z in (-28, -27, -12, -11) else 14
    if role==0:
        shape((0,-6,-16),(6,7,7),14,2.5)
    bake('prop'+str(role))

data=json.dumps({'version':1,'parts':parts},separators=(',',':')).encode()
out=output/'kit.json'
if '--check' in sys.argv:
    if data!=out.read_bytes():
        raise RuntimeError('Stale figure kit')
else:
    out.write_bytes(data)
print('Figure kit:',len(parts),'parts',len(data),'bytes',hashlib.sha256(data).hexdigest())
# Optionally materialize the patches as editable Blender objects for silhouette review.
if '--review' in sys.argv:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for n,(name,values) in enumerate(parts.items()):
        vertices=[]
        faces=[]
        for i in range(0,len(values),8):
            axis,sign,plane,x,y,w,h,mat=values[i:i+8]
            face=[]
            for u,v in [(0,0),(w,0),(w,h),(0,h)]:
                p=[0,0,0]
                p[axis]=plane
                p[(axis+1)%3]=x+u
                p[(axis+2)%3]=y+v
                face.append(len(vertices))
                vertices.append((p[0]/100,-p[2]/100,p[1]/100))
            faces.append(face[::sign])
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(vertices,[],faces)
        obj=bpy.data.objects.new(name,mesh)
        bpy.context.collection.objects.link(obj)
        obj.location=(n%6,n//6,0)
    bpy.ops.wm.save_as_mainfile(filepath=str(root/'disposable/_vt/figure-review.blend'))
