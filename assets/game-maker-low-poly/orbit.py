"""Stitched icospheres, crater depressions and coloured orbital bands."""
import bmesh
from math import sin, cos, pi, tau
from mathutils import Vector
from geometry import color


def world(g, design, rng, radius):
    d=design
    rock=d.startswith('asteroid-')
    bm=bmesh.new()
    bmesh.ops.create_icosphere(bm,subdivisions=3 if rock else 4,radius=1)
    bm.verts.index_update()
    points=[v.co.copy() for v in bm.verts]
    faces=[tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    def wave(p):
        x,y,z=p
        return sin(x*5+y*3)+cos(z*5.8-x*3.1)+.67*sin(y*8-z*2)+.32*sin(x*17+y*12-z*6)
    craters=[(Vector((rng.uniform(-1,1),rng.uniform(-1,1),rng.uniform(-1,1))).normalized(),
              rng.uniform(.14,.343)) for j in range(17)]
    def distance(p):
        return min((p-c).length/r for c,r in craters)
    def height(p):
        w=wave(p)
        if rock:return 1+.079*w+rng.uniform(-.082,.082)
        if d=='planet-earth':return 1.016 if w>.19 else 1
        if d=='planet-gas':return 1
        if d=='moon':
            t=distance(p)
            return 1+.039*max(0,1-abs(t-1)*3)-.095*max(0,1-t*t)
        if d=='planet-ice':return 1+.021*w
        return 1+.007*w
    verts=[]
    for p in points:
        q=p*radius*height(p)
        if rock:
            q.y*=.79;q.z*=.87
            if d=='asteroid-spire':q.y*=1+1.23*abs(p.y);q.x*=1-.43*abs(p.y)
            if d=='asteroid-split':q.x*=1.33;q.y*=.48+.92*abs(p.x);q.z*=.56+.6*abs(p.x)
            if d=='asteroid-ice':q.y*=1.41
        verts.append(q)
    g.add(verts,faces,'stone')
    body=g.parts['body']
    for i,f in enumerate(faces):
        p=sum((points[k] for k in f),Vector()).normalized()
        x,y,z=p;w=wave(p);t=distance(p)
        if d=='moon':c='#565363' if t<.69 else '#c3c4bf' if t<1.17 else '#91939e'
        elif d=='planet-earth':
            c=('#3d935c' if w<1.24 else '#8bae54') if w>.18 else '#42c3be' if w>-.103 else '#2564a3'
            if abs(y)>.841+w*.028:c='#e7ffff'
        elif d=='planet-desert':
            c=['#843f36','#b95d3d','#de8054','#e6ac66','#f0c684'][max(0,min(4,int(2.9+w*.87+sin(y*11)*.47)))]
        elif d=='planet-gas':
            c=['#ecd29c','#c87256','#eda66d','#ffdc99','#ffeac7','#b56a52','#e8bf84'][int((y+1)*9+.31*sin(x*7+z*4))%7]
        elif d=='planet-ice':c='#317da0' if w<-.86 else '#88ced8' if w<.21 else '#e6f7fa'
        elif d=='planet-lava':
            c='#ff6225' if abs(w)<.182 else '#ad3923' if abs(w)<.33 else '#443443' if w<0 else '#212333'
        elif d=='asteroid-ice':c='#9eebf6' if w>0 else '#65a3c4'
        elif d=='asteroid-metal':c='yellow' if w>1.31 else 'steel' if w>-.65 else 'ink'
        else:c=['#464552','#675c5b','#917a69','#746969'][int(1.38*w)%4]
        # glTF vertex colour components must stay in [0, 1] even on ice caps.
        body['colors'][i]=tuple(min(1.0,v) for v in color(c,rng.uniform(.867,1.083)))
        if c=='#ff6225':body['materials'][i]=3
        if d=='asteroid-metal':body['materials'][i]=1
    if d=='planet-gas':
        for j,c in enumerate(('cream','orange','ivory','wood','cream')):
            r=2.61+.181*j
            for i in range(48):
                g.add([(cos(a)*v,.22*sin(a)*v,-sin(a)*v) for a,v in
                       [(i*tau/48,r),(i*tau/48,r+.136),((i+1)*tau/48,r+.136),((i+1)*tau/48,r)]],[(0,1,2,3)],c)
    if d=='asteroid-ice':
        for j in range(8):
            p=points[j*8]*radius
            g.cylinder(p*.733,p*1.35,.17,'cyan' if j%2 else 'snow',.006,5,2)
    return g


def orbital_module(g,d):
    if d=='station-hub':
        for y,r,h,c in [(-.71,2.4,.15,'steel'),(-.33,2.356,.66,'navy'),(.35,2.356,.088,'teal'),(.81,2.44,.138,'ink'),
                        (.91,1.23,.58,'steel'),(1.38,1.08,.14,'orange')]:
            g.cylinder((0,y,0),(0,y+h,0),r,c,sides=8)
        g.ellipsoid((0,1.48,0),(.93,.53,.93),'glass',12,6,2)
        for i in range(8):
            a=pi*.25*i
            g.box((1.502*cos(a),1.03,1.502*sin(a)),(.35,.38,.35),'orange')
            if i%2:continue
            u=Vector((cos(a),0,sin(a)))
            g.cylinder(u*2.35,u*2.97,.78,'navy',sides=8)
            g.cylinder(u*2.92,u*3,.712,'yellow',sides=8)
            g.cylinder(u*2.98,u*3.01,.57,'ink',sides=8)
    elif d=='station-habitat':
        for z in (-2.32,-1.47,-.61,.61,1.47,2.32):
            g.cylinder((0,0,z-.21),(0,0,z+.21),1.325,'navy',sides=12)
            g.box((0,1.302,z),(.23,.061,.14),'cyan',0,material=3)
        for s in (-1,1):
            g.cylinder((0,0,s*2.95),(0,0,s*3.14),.92,'ink',sides=8)
            g.cylinder((0,0,s*3.1),(0,0,s*3.16),.68,'window',sides=8,material=2)
            for x in range(6):g.box((s*(1.46+.53*x),.055,0),(.028,.022,4.217),'ivory',0)
            for z in range(-3,4):g.box((s*2.78,.055,z*.604),(2.87,.023,.021),'silver',0)
    else:
        for i in range(5):
            z=-2.78+1.32*i
            g.box((0,1.86,z),(6.28,.25,.34),'navy')
            for s in (-1,1):
                g.box((s*3.079,.4,z),(.306,2.89,.34),'steel')
                g.box((s*3.24,.39,z),(.033,.86,.24),'orange',0)
        for s in (-1,1):
            g.box((s*2.875,.33,3.126),(.134,2.37,.11),'cyan',.01,material=3)
            g.box((s*1.47,1.65,3.112),(2.41,.125,.05),'orange')
        g.part='hangar_door'
        for i in range(7):g.box((0,-.753+.318*i,3.089),(5.21,.051,.035),'steel',0)
        for x in (-1.9,1.9):g.box((x,.26,3.087),(.41,2.43,.061),'yellow',0)
        g.part='body'
    return g
