"""Original faceted foliage shared by the land and maritime Blender kits."""
from math import sin, cos, tau, pi
from random import Random
from mathutils import Vector
from forms import vane, cord
from geometry import Mesh

FOREST = ['#245342','#37704c','#588843','#83aa4e','#a9be59']
TROPIC = ['#11605b','#14855d','#4b9d44','#91c43f','#bfd555']
VIOLET = ['#473671','#5651a3','#8472bd','#56c3b0','#83f4db']


def ray(a, r=1, y=0):
    return Vector((r*cos(a),y,r*sin(a)))


def flower(g,p,r,petals):
    for j in range(5):
        a=j*tau/5
        vane(g,[p,p+ray(a,r*.62,r*.21),p+ray(a,r,r*.18)],ray(a+pi/2),
             [.05*r,.413*r,.155*r],petals)
    g.ellipsoid(p,(r*.34,r*.3,r*.34),'yellow',6,3)


def cluster(g,p,r,palette,rng):
    # Interlocking asymmetric leaf masses with darker undersides.
    sides=8
    stem=Vector(p)
    ring=[Vector((r[0]*cos(a),0,r[2]*sin(a)))*rng.uniform(.8,1.14) for a in [tau*i/sides for i in range(sides)]]
    layers=[[stem+v*scale+Vector((0,r[1]*(h+rng.uniform(-.135,.135)),0)) for v in ring]
            for scale,h in ((.455,-.74),(.975,-.28),(.81,.37),(.39,.8))]
    for j in range(sides):
        k=(j+1)%sides
        for i in range(3):
            a,b=layers[i:i+2]
            g.add([a[j],a[k],b[k],b[j]],[(0,1,2),(0,2,3)],palette[i+rng.randrange(2)])
    for i,c in [(0,palette[0]),(3,palette[-1])]:
        g.add(layers[i],[tuple(range(sides))],c)


def broadleaf(g,d,h,r,rng):
    palette=VIOLET if d=='alien-tree' else TROPIC if d in ('banyan','breadfruit','mangrove') else FOREST
    wood={'birch':'ivory','alien-tree':'purple','baobab':'wood'}.get(d,'bark')
    top=Vector((.12,h*.72,-.06))
    g.cylinder((0,0,0),(.04,h*.31,0),r*1.48,wood,r,9)
    g.cylinder((.04,h*.29,0),top,r,wood,r*.48,8)
    for i in range(6):
        a=i*tau/6
        if d=='mangrove':
            p=ray(a,1.21,.68)
            g.cylinder((0,1.97,0),p,.17,wood,.097,6)
            g.cylinder(p,ray(a+.12,1.72,.02),.115,'hair',.035,6)
        else:
            g.cylinder((0,r*2,0),ray(a,r*2.7,.06),r*.57,wood,.064,6)
    if d=='birch':
        for j in range(16):
            p=ray(j*2.4,r*.89,.41+j*.219)
            g.cylinder(p+ray(j*2.4+pi/2,.095),p-ray(j*2.4+pi/2,.095),.037,'ink',.016,5)
    spread={'acacia':2.48,'birch':1.04,'baobab':2.1,'oak':1.91}.get(d,1.4)
    for j in range(11):
        a=2.4*j
        u=(j+.5)/11
        flat=d in ('acacia','baobab')
        p=ray(a,spread*(1-.82*u)*rng.uniform(.87,1.15),h*((.82+.13*u) if flat else .55+.405*u))
        root=Vector((0,h*(.42+.26*u),0))
        mid=root.lerp(p,.58)+Vector((0,-.32,0))
        g.cylinder(root,mid,r*.55,wood,r*.34,7)
        g.cylinder(mid,p,r*.39,wood,r*.12,6)
        size=(1.34 if flat else 1.12 if d=='oak' else .87)*rng.uniform(.85,1.19)
        cluster(g,p,(size,.53 if flat else .97,size*.9),palette,rng)
        if d=='banyan' and j<6:
            g.cylinder(p,(p.x*.76,.015,p.z*.76),.046,'bark',.093,6)
        if d in ('alien-tree','breadfruit'):
            g.ellipsoid(p+ray(a,.415,-.52),(.143,.24,.14),'pink' if d=='alien-tree' else 'yellow',7,4,3 if d=='alien-tree' else 0)


def palm(g,d,h,rng):
    lean=.97 if d=='bent-palm' else .13
    end=Vector((0,0,0))
    for j in range(1,13):
        t=j/12
        p=Vector((lean*t*t,h*t,.18*sin(t*pi)))
        r=.194-.083*t
        g.cylinder(end,p,r*1.12,'wood' if j%3 else 'bark',r,8)
        g.cylinder(p,p.lerp(end,.13),r*1.19,'bark',r*1.21,8)
        end=p
    g.ellipsoid(end,(.238,.336,.238),TROPIC[1],8,5)
    for i in range(13):
        a=i*2.4
        side=ray(a+pi/2)
        r=(2.25 if d in ('palm','royal-palm') else 1.78)*rng.uniform(.84,1.13)
        def mid(t):
            return end+ray(a,r*t,r*(1.09*t-(1.63-.073*i)*t*t))
        c=TROPIC[1+i%3]
        if d=='fan-palm':
            g.cylinder(end,mid(.44),.035,'green',.021,5)
            for j in range(-4,5):
                p=mid(1-abs(j)*.04)+side*.155*j
                vane(g,[mid(.44),mid(.7)+side*.085*j,p],side,[.01,.102,.008],c)
        elif d=='banana':
            vane(g,[mid(j/6) for j in range(7)],side,[.02,.16,.29,.35,.32,.21,.012],c,.32)
        else:
            vane(g,[mid(j/7) for j in range(8)],side,[.037]*8,TROPIC[1])
            for j in range(1,10):
                t=j*.09
                for s in (-1,1):
                    edge=side*s*(.17+.28*sin(t*pi))
                    vane(g,[mid(t),mid(t+.08)+edge*.66,mid(t+.14)+edge+Vector((0,-.195,0))],
                         ray(a),[.044,.107,.008],c)
    if d in ('coconut-palm','bent-palm','palm','banana'):
        for i in range(6):
            p=end+ray(i*2.4,.221,-.205-i*.045)
            g.ellipsoid(p,(.125,.169,.125),'yellow' if d=='banana' else 'bark',7,4)


def blades(g,d,rng):
    if d=='fern':
        for i in range(10):
            a=2.4*i
            def vein(t):
                return ray(a,t*(.997-.045*i),t*(1.52-t*(1.32-.065*i)))
            cord(g,[vein(j/6) for j in range(7)],.012,'leaf_dark',4)
            for j in range(7):
                t=.15+j*.113
                for s in (-1,1):
                    edge=ray(a+s*pi/2,.2*(1-t*.58))
                    vane(g,[vein(t),vein(t+.06)+edge*.59,vein(t+.125)+edge],ray(a),
                         [.022,.05,.004],FOREST[1+(i+j)%3])
        return
    for j in range(12):
        base=ray(j*2.4,.51*(j/12)**.5)
        height={'grass-short':.23,'grass-tall':.66,'flowers':.475,'reeds':1.13,'kelp':1.65}.get(d,.55)*rng.uniform(.65,1.27)
        if d in ('flowers','reeds'):
            tip=base+ray(j*2.4,.096,height)
            g.cylinder(base,tip,.012,'leaf_dark',sides=5)
            if d=='reeds':g.cylinder(tip,tip+Vector((0,.214,0)),.037,'bark',sides=7)
            else:flower(g,tip,.127,['pink','white','orange'][j%3])
        for i in range(3 if d=='kelp' else 6):
            a=i*2.4+j;h=height*rng.uniform(.55,.95)
            r=h*rng.uniform(.21,.54)
            c=('#24756c','#2b9273','#47ac86')[i%3] if d in ('kelp','sea-grass') else FOREST[rng.randrange(1,5)]
            w=.067 if d=='kelp' else .018 if d=='grass-short' else .041
            points=[base,base+ray(a,r*.165,h*.38),base+ray(a,r*.55,h*.82),base+ray(a,r,h)]
            if d=='kelp':points[1].x+=.18;points[2].x-=.13
            vane(g,points,ray(a+pi/2),[w*.54,w,w*.69,.002],c)


def greenery(entry,marine=False):
    d=entry['design'];g=Mesh(entry['id']);rng=Random(d)
    heights={'oak':5,'birch':6,'pine':7,'spruce':6,'palm':6,'acacia':4.5,'baobab':6,'alien-tree':5}
    if marine and entry['index']<8:heights[d]=3.5+entry['index']%4*.8
    if d in heights:
        h=heights[d];r={'baobab':.65,'birch':.18}.get(d,.3)
        if d in ('pine','spruce'):
            g.cylinder((0,0,0),(0,h,0),.24,'bark',.045,9)
            for j in range(7):
                y=h*(.12+.114*j);size=(h-y)*(.32 if d=='pine' else .246)
                for k in range(9):
                    a=tau*k/9+j
                    p=ray(a,size*rng.uniform(.81,1.04),y+.08*rng.random())
                    edge=ray(a+pi/2,size*.436)
                    g.add([(0,y+h*.251,0),p+edge,p+ray(a,.08,-.14),p-edge,(0,y+.04,0)],
                          [(0,1,2),(0,2,3),(4,1,2),(4,2,3)],FOREST[min(4,(j//3)+rng.randint(0,1))])
        elif 'palm' in d or d=='banana':palm(g,d,h,rng)
        else:broadleaf(g,d,h,r,rng)
        if not marine:g.colliders.append(dict(type='capsule',center=[0,h/2,0],size=[r*2,h,r*2]))
    elif d.startswith('bush') or d in ('hedge','alien-bush','hibiscus','sea-grape'):
        palette=VIOLET if d=='alien-bush' else TROPIC if marine else FOREST
        for j in range(11):
            a=2.4*j
            p=ray(a,rng.uniform(.13,.41),.383+.73*(j%3)/2 if d=='bush-tall' else .395+.155*sin(j))
            if d=='hedge':p.x=(j-5)*.167;p.y=.475
            g.cylinder((p.x*.73,0,p.z*.73),p,.039,'bark',sides=5)
            cluster(g,p,(.398,.55 if d=='bush-tall' else .429,.353),palette,rng)
            q=p+ray(a,.275,.205)
            if d=='hibiscus':flower(g,q,.167,'#ed4952')
            elif d not in ('hedge','bush-tall'):
                for k in range(3):
                    g.ellipsoid(q+ray(k*2,.047,.05*k),(.052,)*3,'cyan' if d=='alien-bush' else 'purple' if marine else 'red',6,3)
    else:
        if marine:g.moving_part('fronds',(0,0,0),'sway',(0,0,1))
        blades(g,d,rng)
    return g


def vegetation(entry):
    g=Mesh(entry['id']);n=entry['design']
    if n not in ('stump','log') and not n.startswith('cactus'):
        return greenery(entry)
    elif n.startswith('cactus'):
        if n=='cactus-paddle':
            for i in range(6):
                x=.32*sin(i*2);y=.3+i*.28
                g.ellipsoid((x,y,0),(.32,.48,.12),'green',8,6)
                for j in range(5):
                    u=x+.15*sin(j*2);v=y+.2*cos(j*2)
                    for side in (-1,1):
                        g.cylinder((u,v,side*.078),(u,v+.031,side*.144),.012,'ivory',.003,5)
        else:
            g.cylinder((0,.15,0),(0,2.3,0),.25,'green',.2,10)
            g.ellipsoid((0,2.3,0),(.2,.22,.2),'leaf',10,5)
            if n=='cactus-branch':
                for s,y in [(-1,1.1),(1,.8)]:
                    g.cylinder((0,y,0),(s*.65,y,0),.15,'green',sides=8)
                    g.cylinder((s*.65,y,0),(s*.65,y+.9,0),.15,'green',.12,8)
                    g.ellipsoid((s*.65,y+.9,0),(.12,.14,.12),'leaf',8,5)
            for i in range(8):
                a=i*tau/8
                for j in range(6):
                    r=.242-j*.007
                    g.beam((r*cos(a),.3+j*.3,r*sin(a)),((r+.045)*cos(a),.34+j*.3,(r+.045)*sin(a)),.013,'ivory',bevel=.001)
        if n=='cactus-paddle':
            for j in (4,5):flower(g,Vector((.32*sin(j*2),.72+j*.28,0)),.154,'red')
        else:
            for j in range(10):
                a=tau*j/10
                g.cylinder((.237*cos(a),.16,.237*sin(a)),(.194*cos(a),2.27,.194*sin(a)),.03,'leaf',.022,5)
            flower(g,Vector((0,2.489,0)),.213,'pink')
    elif n in ('stump','log'):
        a,b=((0,.05,0),(0,.75,0)) if n=='stump' else ((-1.4,.3,0),(1.4,.3,0))
        g.cylinder(a,b,.35,'bark',.29,10)
        direction=(Vector(b)-Vector(a)).normalized()
        g.cylinder(Vector(b),Vector(b)+direction*.015,.255,'wood',sides=10)
        for r in (.08,.16,.23):g.ring(Vector(b)+direction*.02,r,.007,'bark','Y' if n=='stump' else 'X',12)
        if n=='stump':
            for i in range(5):g.cylinder((0,.25,0),(.7*cos(i*tau/5),.02,.7*sin(i*tau/5)),.16,'bark',.035,6)
        else:
            for j in range(9):
                a=j*tau/9
                g.cylinder((-1.37,.3+.334*sin(a),.334*cos(a)),(1.37,.3+.281*sin(a),.281*cos(a)),.027,'hair',.026,5)
            g.cylinder((-.43,.49,0),(-.21,.87,.17),.106,'bark',.075,7)
            g.cylinder((-.21,.87,.17),(-.203,.887,.176),.061,'wood',sides=7)
    return g
