"""Faceted shorelines, ground tiles and continuous transport surfaces."""
from math import cos, sin, tau, pi, hypot
from random import Random
from mathutils import Vector
from architecture import connection, railing
from geometry import Mesh

ROCK=['#4b5360','#59616a','#727878','#999789','#ada896']
SAND=['#ad774d','#cd935d','#e4b574','#f3ce91','#f1d59d']
MEADOW=['#516f43','#5c8043','#78984a','#86a357','#95ad5b']


def strip(g,a,b,c,d,paint,material=0):
    g.add([a,b,c,d],[(0,1,2),(0,2,3)],paint,material=material)


def boulder(g,point,size,rng,rock=ROCK):
    a0=rng.random()*tau
    rings=[]
    for y,r in ((-.48,.84),(.16,1),(.41,.72)):
        ring=[]
        for i in range(7):
            a=a0+tau*i/7
            t=r*rng.uniform(.85,1.08)
            ring.append((point[0]+size[0]*t*cos(a),point[1]+size[1]*(y+rng.uniform(-.067,.067)),point[2]+size[2]*t*sin(a)))
        rings.append(ring)
    for i in range(7):
        for j in (0,1):
            a,b=rings[j:j+2]
            strip(g,a[i-1],a[i],b[i],b[i-1],rock[j*2+rng.randrange(2)])
    g.add(rings[0],[tuple(range(7))],rock[0])
    g.add(rings[-1],[tuple(range(7))],rock[4])


def arch(g,d,rng):
    for s in (-1,1):
        for j in range(3):
            boulder(g,(s*(2.2-.17*j),.81+1.18*j,0),(1.2-.14*j,1.91,1.46),rng)
        boulder(g,(s*1.05,3.54,.02),(.99,1.41,1.39),rng)
        for j in range(5):
            boulder(g,(s*rng.uniform(1.72,2.44),.23,rng.uniform(1,1.58)),(.41,.62,.45),rng)
        if d!='rock-arch':
            boulder(g,(s*2.35,1.45,-1.7),(1.38,3.3,1.81),rng)
    boulder(g,(0,3.97,0),(.84,1.46,1.56),rng)
    if d!='rock-arch':
        boulder(g,(0,1.91,-2.61),(2.81,4.52,1.47),rng)
        g.ellipsoid((0,1.47,-1.35),(1.78,1.87,.74),'#1c2633',9,5)


def field(g,d,rng):
    n=14
    def vertex(i,j):
        x,z=8*i/n-4,8*j/n-4
        edge=i in (0,n) or j in (0,n)
        if not edge:x+=rng.uniform(-.139,.139);z+=rng.uniform(-.139,.139)
        r=hypot(x,z)
        base=max(0,1-r/4)
        scale=0 if edge else rng.uniform(-1,1)
        if d.startswith('cliff'):
            y=3 if z<-.05 and (d=='cliff' or x<-.05) else .14
            y+=.103*scale
        elif d=='slope':y=(z+4)*.4
        elif d=='dune':y=base*(1.9+.57*sin(x*1.8+z*.41))+.047*scale
        elif d=='mountain':y=max(0,6*base**1.25+.8*scale*base**.48,3.64-1.6*hypot(x-1.57,z+.91))
        elif d=='crag':y=base*(3.25+1.35*scale+.54*cos(4*x))
        else:y=base**1.13*{'hill':2.84,'island':1.76,'ground':0}[d]+.098*scale
        return (x,max(.02,y)+.12,z)
    rows=[[vertex(i,j) for i in range(n+1)] for j in range(n+1)]
    for j in range(n):
        for i in range(n):
            p,q=rows[j:j+2]
            for f in [(p[i],q[i],p[i+1]),(p[i+1],q[i],q[i+1])]:
                y=sum(v[1] for v in f)/3
                index=max(0,min(4,round(2+.73*sin(i*.88+j*.7)+rng.uniform(-.87,.87))))
                c=MEADOW[index]
                if d=='mountain' and y>3.32+sin(i)*.53:c='snow' if index<3 else 'white'
                elif d.startswith('cliff') and y>2.87:c=MEADOW[index]
                elif d in ('mountain','crag') or d.startswith('cliff'):c=ROCK[index]
                elif d=='dune' or d=='island' and y<.62:c=SAND[index]
                g.add(f,[(0,1,2)],c)
    for boundary in (rows[0],rows[-1],[row[0] for row in rows],[row[-1] for row in rows]):
        for a,b in zip(boundary,boundary[1:]):
            strip(g,a,b,(b[0],0,b[2]),(a[0],0,a[2]),'soil' if d in ('ground','hill','slope') else ROCK[1] if max(a[1],b[1])>1 else SAND[2])
    if d in ('cliff','cliff-corner','crag'):
        for i in range(6):
            x=-3.37+i*(.51 if d=='cliff-corner' else 1.27)
            boulder(g,(x,.439,.51 if d!='crag' else 2.45),(.62,rng.uniform(.87,1.29),.72),rng)


def road(g,d):
    if d in ('road-curve','road-roundabout'):
        loop=d=='road-roundabout'
        count=48 if loop else 16
        cx=0 if loop else -8
        r=9 if loop else 8
        def v(i,offset,y=.12):
            a=i*(tau if loop else pi/2)/count
            return (cx+(r+offset)*cos(a),y,cx+(r+offset)*sin(a))
        for i in range(count):
            for x1,x2,c in [(-4,-3.78,'ink'),(-3.78,-3.67,'ivory'),(-3.67,3.67,'road'),(3.67,3.78,'ivory'),(3.78,4,'ink')]:
                strip(g,v(i,x1),v(i+1,x1),v(i+1,x2),v(i,x2),c)
            for x in (-4,4):
                strip(g,v(i,x),v(i+1,x),v(i+1,x,0),v(i,x,0),'ink')
            if i%2:strip(g,v(i,-.071,.133),v(i+1,-.071,.133),v(i+1,.071,.133),v(i,.071,.133),'white')
        if loop:
            g.cylinder((0,0,0),(0,.24,0),5,'ivory',sides=48)
            g.cylinder((0,.229,0),(0,.325,0),4.78,'leaf',sides=48)
            for j in range(4):
                a=j*pi/2;connection(g,'lane-'+str(j),(13*cos(a),.12,13*sin(a)),(cos(a),0,sin(a)),8)
            for j in range(13):
                a=j*2.4
                g.ellipsoid((2.3*cos(a),.44,2.3*sin(a)),(.86,.61,.89),'leaf_dark' if j%2 else 'green',7,4)
        else:
            for i in (0,count):
                strip(g,v(i,-4),v(i,4),v(i,4,0),v(i,-4,0),'ink')
            connection(g,'entry',(0,.12,-8),(0,0,-1),8);connection(g,'exit',(-8,.12,0),(-1,0,0),8)
        return
    ramp=d=='road-ramp';bridge=d=='road-bridge'
    def h(z):return 3 if bridge else (z+4)*.375 if ramp else .12
    strip(g,(-4,h(-4),-4),(4,h(-4),-4),(4,h(4),4),(-4,h(4),4),'road')
    def mark(x,z,w,l,paint):
        a,b=z-l/2,z+l/2
        strip(g,(x-w/2,h(a)+.008,a),(x+w/2,h(a)+.008,a),(x+w/2,h(b)+.008,b),(x-w/2,h(b)+.008,b),paint)
    for s in (-1,1):
        x=s*4
        if ramp:g.add([(x,0,-4),(x,0,4),(x,3,4)],[(0,1,2)],'stone')
    if ramp:
        strip(g,(-4,0,4),(-4,3,4),(4,3,4),(4,0,4),'stone')
    else:
        depth=.49 if bridge else .12
        for s in (-1,1):
            x=s*4;y=h(0)
            strip(g,(x,y,-4),(x,y,4),(x,y-depth,4),(x,y-depth,-4),'ink')
            strip(g,(-4,y,x),(4,y,x),(4,y-depth,x),(-4,y-depth,x),'ink')
        strip(g,(-4,y-depth,-4),(4,y-depth,-4),(4,y-depth,4),(-4,y-depth,4),'ink')
    if d in ('road-tee','road-cross'):
        for x in (-4,4):connection(g,'side-'+str(x),(x,.12,0),(x/4,0,0),8)
        for s in (-1,1):
            for i in range(6):
                mark(s*3.25,i*.51-1.29,.89,.26,'ivory')
            if d=='road-cross' or s==-1:
                for i in range(6):mark(i*.51-1.29,s*3.25,.26,.89,'ivory')
        if d=='road-tee':mark(0,3.8,8,.13,'white')
    else:
        for i in (-3,-1,1,3):mark(0,i,.125,1.04,'ivory')
        for s in (-1,1):
            mark(s*3.73,0,.117,8,'ivory');mark(s*3.928,0,.143,8,'ink')
    if bridge:
        for x in (-4.15,4.15):
            railing(g,(x,3,-4),(x,3,4),1.2)
            g.box((x,2.81,0),(.4,.42,8),'stone')
            for z in (-3.5,3.5):
                g.box((x,1.5,z),(.64,3,.8),'stone')
                g.beam((x,1.25,z),(x,2.7,z*.33),.35,'steel')
    if d=='road-end':
        for x in (-3,-1,1,3):
            g.box((x,.68,3.8),(1.96,.4,.21),'yellow')
            for s in (-1,1):
                g.box((x+s*.65,.396,3.8),(.126,.6,.18),'ink')
                g.box((x+s*.4,.68,3.914),(.39,.398,.024),'ink',0)
    connection(g,'entry',(0,h(-4),-4),(0,0,-1),8)
    if d not in ('road-end','road-tee'):connection(g,'exit',(0,h(4),4),(0,0,1),8)
    g.colliders.append(dict(type='ramp' if ramp else 'box',center=[0,(h(4)+h(-4))/2-.1,0],size=[8,3 if ramp else .2,8]))


def waterway(g,d,rng):
    lake=d=='lake'; river=d.startswith('river')
    curved=d.endswith(('curve','corner'));paved=d.startswith('sidewalk')
    count=32 if lake else 12 if curved or river else 8
    width=1.5 if river else 1
    def v(i,x,y):
        if lake:
            a=tau*i/count;r=1+.088*sin(3*a)+.06*cos(5*a)
            return ((5*r+x)*cos(a),y,(4*r+x)*sin(a))
        if curved:
            a=i*pi/2/count
            return ((3+x)*cos(a)-3,y,(3+x)*sin(a)-1.5)
        return (x,y,(i/count-.5)*(6 if river else 4))
    for j in range(count):
        if lake:g.add([(0,.1,0),v(j,0,.1),v(j+1,0,.1)],[(0,1,2)],'#298ea1',material=2)
        elif river:
            for a,b,c in [(-1.5,-1.11,'#57bbbc'),(-1.11,1.11,'#298ea1'),(1.11,1.5,'#57bbbc')]:
                if d=='river-tee' and a>0 and 3<=j<9:c='#298ea1'
                strip(g,v(j,a,.1),v(j,b,.1),v(j+1,b,.1),v(j+1,a,.1),c,2)
            if j%3!=1:
                x=rng.uniform(-.88,.8)
                strip(g,v(j,x,.112),v(j+.75,x+.03,.112),v(j+.82,x+.08,.112),v(j+.21,x+.075,.112),'snow')
        else:
            c=['stone','silver'][j%2] if paved else ['wood','#936847','#bc8851'][j%3]
            for side in (-1,1):
                x=side*width
                strip(g,v(j,x,0),v(j,x,.173),v(j+1,x,.173),v(j+1,x,0),'steel' if paved else 'bark')
                if not paved:
                    pt=v(j+.5,x*.76,.174)
                    g.cylinder(pt,Vector(pt)+Vector((0,.009,0)),.033,'ink',sides=6)
            strip(g,v(j,-1,.173),v(j,1,.173),v(j+1,1,.173),v(j+1,-1,.173),c)
            if j in (0,count-1):
                i=0 if j==0 else count
                strip(g,v(i,-1,0),v(i,1,0),v(i,1,.173),v(i,-1,.173),'stone' if paved else 'bark')
            strip(g,v(j,-1,.175),v(j,1,.175),v(j+.036,1,.175),v(j+.036,-1,.175),'ink' if paved else 'hair')
            if paved:strip(g,v(j,-1,.18),v(j,-.81,.18),v(j+1,-.81,.18),v(j+1,-1,.18),'ivory')
            continue
        for s in ((1,) if lake else (-1,1)):
            if s==1 and d=='river-tee' and 3<=j<9:continue
            x=0 if lake else s*width
            strip(g,v(j,x-s*.07,.078),v(j,x+s*.37,.03),v(j+1,x+s*.37,.03),v(j+1,x-s*.07,.078),'sand')
            g.ellipsoid(v(j+.5,x+.12*s,.13),(.36,rng.uniform(.141,.293),.38),rng.choice(ROCK[2:]+SAND[2:]),7,4)
    if d=='river-tee':
        for a,b,c in [(-1.5,-1.11,'#57bbbc'),(-1.11,1.11,'#298ea1'),(1.11,1.5,'#57bbbc')]:
            strip(g,(1.5,.1,a),(1.5,.1,b),(4,.1,b),(4,.1,a),c,2)
        for i,z in enumerate((-.56,.247,.628)):
            x=1.6+i*.64
            strip(g,(x,.112,z),(x+.54,.112,z-.023),(x+.443,.112,z+.036),(x+.09,.112,z+.052),'snow')
        for s in (-1,1):
            for i in range(5):g.ellipsoid((1.725+.5*i,.13,s*1.64),(.32,.23,.33),rng.choice(ROCK[2:]),7,4)


def landscape(entry):
    d=entry['design'];g=Mesh(entry['id']);rng=Random(d)
    if d.startswith('road'):road(g,d)
    elif d.startswith(('path','river','sidewalk')) or d=='lake':
        waterway(g,d,rng)
        return g
    elif d in ('rock-arch','cave'):arch(g,d,rng)
    elif d=='landing-pad':
        g.cylinder((0,0,0),(0,.25,0),5,'navy',sides=12)
        for x in (-1,1):g.box((x,.26,0),(.28,.02,2.8),'white',.002)
        g.box((0,.26,0),(2.2,.02,.28),'white',.002)
        g.ring((0,.26,0),3.12,.066,'yellow',segments=32)
        for i in range(12):
            a=i*pi/6;g.box((4.36*cos(a),.3,4.36*sin(a)),(.24,.13,.24),'cyan',.02,material=3)
        return g
    else:field(g,d,rng)
    if not g.colliders:g.colliders.append(dict(type='mesh',node=g.id+'__body'))
    return g
