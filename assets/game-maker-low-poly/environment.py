"""Original landscape and vegetation. Deterministic facets, metric connectors."""
from math import sin, cos, tau
from mathutils import Vector
from geometry import Mesh
from architecture import architecture
from terrain import landscape


def vegetation(entry):
    from flora import greenery, flower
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


def environment(entry):
    if entry['category']=='props':
        from props import props
        return props(entry)
    return {'architecture':architecture,'landscape':landscape,'vegetation':vegetation}[entry['category']](entry)
