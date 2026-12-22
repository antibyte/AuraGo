"""Reef life and maritime vegetation (MIT)."""
from math import sin, cos, tau
from mathutils import Vector
from geometry import Mesh
import random


def nature(entry):
    g=Mesh(entry['id']);d=entry['design'];seed=random.Random(entry['index']+70)
    if d not in ('sea-fan','brain-coral','branching-coral','anemone'):
        from flora import greenery
        return greenery(entry,True),None,None
    from flora import ray
    if d=='brain-coral':
        g.ellipsoid((0,.202,0),(.491,.391,.491),'#d97368',18,10)
        for i in range(17):
            a=i*tau/17
            points=[ray(a+.096*sin(2.65*j),.49*sin(.125*j),.2+.394*cos(.125*j)) for j in range(2,16)]
            for p,q in zip(points,points[1:]):g.cylinder(p,q,.021,'cream',sides=5)
    elif d=='anemone':
        g.cylinder((0,0,0),(0,.247,0),.237,'purple',.34,13)
        for i in range(34):
            a=i*2.4;r=.32*(i/34)**.5
            p=ray(a,r,.207);q=ray(a+.34,r*1.14,.462);v=ray(a-.13,r*1.45,.64+.107*sin(3.21*i))
            g.cylinder(p,q,.045,'#c34373',.036,6)
            g.cylinder(q,v,.036,'pink',.024,6)
            g.ellipsoid(v,(.039,)*3,'cream',6,4)
    else:
        fan=d=='sea-fan'
        if fan:g.moving_part('fronds',(0,0,0),'sway',(0,0,1))
        def branch(p,a,span,depth):
            q=p+Vector((sin(a)*span,cos(a)*span,seed.uniform(-.031,.031) if fan else seed.uniform(-.152,.152)))
            g.cylinder(p,q,span*.133,'#c04551' if depth else '#ff976e',span*.087,6)
            if depth:
                for s in (-1,1):branch(q,a+s*seed.uniform(.28,.65),span*.69,depth-1)
            else:g.ellipsoid(q,(.025,)*3,'cream',6,3)
        for j in (-1,0,1):branch(Vector((0,0,0)),j*.67,.338,4 if fan else 3)
    return g,None,None
