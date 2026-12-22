"""Islands, rocks and coastal scenery (MIT)."""
from math import sin, cos, pi, tau
from mathutils import Vector
from geometry import Mesh
import random


def coast(entry):
    g=Mesh(entry['id']);d=entry['design'];rng=random.Random(120+entry['index'])
    from terrain import strip,boulder,arch,ROCK,MEADOW,SAND
    from flora import palm,ray
    if d in ('island','atoll','rocky-island','volcano'):
        lava=d=='volcano'
        # Irregular high-water mark with a flat playable crown, a genuinely
        # open lagoon, or a terraced volcanic rim and recessed magma.
        levels=[(7,-.68,SAND),(6.1,.07,SAND),(5.09,.24,SAND)]
        if d=='atoll':levels.extend([(4.2,.36,MEADOW),(3.36,.18,SAND),(2.92,-.52,SAND)])
        elif lava:levels.extend([(4.08,.61,ROCK),(2.92,1.31,ROCK),(1.72,3.8,ROCK),(1.23,4.02,ROCK),(.96,3.44,ROCK)])
        elif d=='rocky-island':levels.extend([(4.23,.57,ROCK),(3.56,1.63,ROCK),(1.54,1.81,MEADOW)])
        else:levels.extend([(4,.36,MEADOW),(3.24,.47,MEADOW)])
        rings=[]
        for j,(r,h,paints) in enumerate(levels):
            ring=[]
            for k in range(32):
                a=k*tau/32
                point=ray(a,r*(1+.075*sin(a*5)+.055*cos(a*3)+.038*sin(a*8)),h)
                if j>=2 and j<len(levels)-1:point.y+=rng.uniform(-.041,.041)*max(h,1)
                ring.append(point)
            if rings:
                for i in range(32):
                    p=rings[-1]
                    strip(g,p[i-1],p[i],ring[i],ring[i-1],rng.choice(paints[1:]))
            rings.append(ring)
        if d!='atoll':
            g.add(ring,[tuple(range(32))],'#ff5816' if lava else MEADOW[2],material=3 if lava else 0)
        if lava:
            for i in (0,7,18,24,29):
                for k in range(3,6):
                    a,b=rings[k][i],rings[k+1][i]
                    v=ray(tau*i/32,.063,.071)
                    g.cylinder(a+v,b+v,.082,'#ff5425',.043,5,3)
        else:
            for i in range(14):
                a=i*2.4
                p=ray(a,4.72+rng.uniform(-.22,.398),.313)
                boulder(g,p,(.64,.77 if d!='rocky-island' else 1.65,.73),rng)
            if d in ('island','atoll'):
                for j,i in enumerate((16,18,21)):
                    first=len(g.parts['body']['vertices'])
                    palm(g,'bent-palm',2.45+.53*j,rng)
                    verts=g.parts['body']['vertices']
                    for k in range(first,len(verts)):verts[k]=tuple(Vector(verts[k])+rings[3][i])
    elif d=='sea-cave':arch(g,d,rng)
    elif d=='reef':
        for i in range(12):
            p=ray(i*2.4,.15*i,.01)
            boulder(g,p,(.85,.85,.77),rng)
            for k in range(6):
                a=k*tau/6;q=p+ray(a,.27,rng.uniform(.59,1.05))
                g.cylinder(p,q,.089,['teal','pink','red'][i%3],.038,6)
                g.cylinder(q.lerp(p,.38),q+ray(a+1.5,.145),.043,'cream',.027,6)
    else:
        cliff=d.startswith('cliff')
        h=3 if cliff else .35
        palette=ROCK if cliff else SAND
        if d=='coast-inlet':
            g.box((0,.12,-1.5),(4,.25,1),'sand',0)
            for x in (-1.5,1.5):g.box((x,.12,.5),(1,.25,3),'sand',0)
        else:g.box((0,h/2,0),(4,h,4),palette[2],0)
        if cliff:
            for j in range(9):
                a=j*pi/16
                x=-1.81+j*.451 if d.endswith('straight') else 2.92*cos(a)
                z=1.76 if d.endswith('straight') else 2.92*sin(a)
                for k in range(3):boulder(g,(x,.51+1.008*k,z),(.531,1.31,.69),rng)
            g.box((0,3.016,0),(4,.065,4),'leaf',0)
        elif d!='coast-inlet':
            for j in range(14):
                a=j*pi/26
                x=-1.864+.282*j if d!='beach-corner' else cos(a)*2.65
                z=1.943 if d!='beach-corner' else sin(a)*2.65
                if d!='seabed':boulder(g,(x,.119,z),(.416,.444,.564),rng,SAND)
        for i in range(22):
            p=Vector((rng.uniform(-1.85,1.85),h if d!='coast-inlet' else .25,rng.uniform(-1.78,1.7)))
            if d=='coast-inlet' and abs(p.x)<1.07 and p.z>-.95:continue
            if i%4==0:boulder(g,p,(.27,.328,.246),rng)
            elif i%3==0:
                for j in range(6):g.cylinder(p,p+ray(j*2.4,.123,rng.uniform(.133,.41)),.035,'teal' if d=='seabed' else 'leaf_dark',.004,5)
            else:g.ellipsoid(p,(.075,.042,.063),'white' if i%2 else 'orange',6,3)
    return g,None,None
