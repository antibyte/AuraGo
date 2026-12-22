"""Space ships, satellites and stations; planets and station detail live in orbit.py (MIT)."""
from math import pi, sin, cos
from mathutils import Matrix, Vector
import random
from geometry import Mesh


def space(entry):
    g=Mesh(entry['id']); n=entry['design']; rng=random.Random(301+entry['index'])
    if n.startswith('planet-') or n=='moon' or n.startswith('asteroid-'):
        planet=n.startswith('planet-') or n=='moon'
        radius=2 if planet else .7+entry['index']*.025
        from orbit import world
        return world(g,n,rng,radius)
    if n.startswith('station-'):
        if n=='station-hub':
            g.cylinder((0,-.8,0),(0,.8,0),2.3,'ivory',sides=8)
            g.ring((0,.85,0),1.75,.07,'cyan',segments=32,material=3)
            for a in range(4):
                x,z=cos(a*pi/2)*3,sin(a*pi/2)*3
                g.beam((0,0,0),(x,0,z),.9,'steel',depth=1)
                g.socket('port_'+str(a),(x,0,z))
        elif n=='station-habitat':
            g.cylinder((0,0,-3),(0,0,3),1.3,'ivory',sides=12)
            for z in (-2.8,0,2.8):g.ring((0,0,z),1.32,.075,'steel','Z')
            for side in (-1,1):g.box((side*2.7,0,0),(3,.08,4.2),'blue',.035,material=1)
        else:
            g.box((0,-1,0),(6,.25,6),'steel')
            for side in (-1,1):g.box((side*2.9,.4,0),(.25,2.8,6),'ivory')
            g.box((0,1.7,0),(6,.25,6),'ivory')
            g.moving_part('hangar_door',(0,1.6,3),'slide')
            g.box((0,.25,3),(5.5,2.55,.15),'navy');g.part='body'
        from orbit import orbital_module
        g.socket('dock',(0,0,3))
        return orbital_module(g,n)
    if n.startswith('satellite-'):
        g.box((0,0,0),(1.2,1.6,1.2),'cream',.12,material=1)
        for side in (-1,1):
            g.beam((0,0,0),(side*3.3,0,0),.1,'steel')
            g.moving_part('solar_'+str(side),(side*.8,0,0),'solar',(1,0,0))
            g.box((side*2.1,0,0),(2.4,.06,2.1),'navy',.03,material=1)
            for j in range(5):g.box((side*2.1, .038,-.84+j*.42),(2.3,.012,.015),'window',.001)
            g.part='body'
        if n=='satellite-comms':
            g.cylinder((0,.75,0),(0,1.3,0),.2,'silver',.75,sides=16,material=1)
            g.beam((0,1.2,0),(0,1.9,0),.04,'steel')
            g.ring((0,1.32,0),.75,.043,'orange')
            g.ellipsoid((0,1.88,0),(.114,.1,.115),'yellow')
        else:
            g.cylinder((0,0,.5),(0,0,2.2),.42,'ink',.65,sides=12)
            g.cylinder((0,0,2.206),(0,0,2.23),.53,'window',sides=12,material=2)
            g.ring((0,0,2.2),.612,.056,'yellow','Z')
        for s in (-1,1):
            g.box((s*.44,.2,.618),(.15,.83,.135),'orange')
            g.cylinder((s*.43,.7,0),(s*.61,1.866,-.45),.039,'steel',sides=6)
        return g
    dimensions={'scout':(1.2,.55,3.6),'interceptor':(1.5,.5,4.4),'heavy-fighter':(2.4,.8,5),
                'shuttle':(2.1,1.2,5),'freighter':(3.2,1.1,7),'lander':(2.4,1.3,3.3)}
    w,h,l=dimensions[n]; paint=['teal','ivory','red','orange','navy','cream'][entry['index']%6]
    from forms import loft
    trim={'scout':'yellow','interceptor':'red','heavy-fighter':'ink','shuttle':'ivory','freighter':'steel','lander':'orange'}[n]
    loft(g,[(-.5*l,.48*w,.27*h,0),(-.39*l,.55*w,.41*h,0),(-.14*l,.53*w,.56*h,0),
            (.12*l,.44*w,.471*h,.02*h),(.36*l,.33*w,.34*h,-.07*h),(.478*l,.08*w,.09*h,-.076*h)],
         ['ink',paint,trim,paint,'steel'],12,'Z',flat=.63)
    g.ellipsoid((0,h*.45,l*.17),(w*.304,h*.49,l*.156),'glass',12,6,2)
    for s in (-1,1):
        g.beam((s*w*.216,h*.527,l*.036),(s*w*.33,h*.325,l*.279),.049,trim,bevel=0)
        g.cylinder((s*w*.328,.024,-l*.444),(s*w*.368,.052,-l*.071),w*.188,'steel',w*.124,10)
        for j in range(3):g.box((s*w*.288,.419*h,-l*(.186+.053*j)),(w*.22,.071,.089),'ink',.01)
        if n in ('interceptor','heavy-fighter','shuttle'):
            rise=h*(1.63 if n=='shuttle' else 1.17)
            g.add([(s*x*w,y*rise,z*l) for x,y,z in ((.28,.22,-.414),(.49,1,-.507),(.57,1,-.423),(.32,.288,-.129))],[(0,1,2,3)],trim)
        if n=='lander':
            g.cylinder((s*w*.47,-.32,-.32),(s*w*.47,.88,-.32),.326,'orange',.29,8)
            g.ellipsoid((s*w*.47,.855,-.32),(.28,.296,.28),'ivory',8,4)
        if n=='freighter':
            for z in (-1.4,.4,2.2):
                for x in (1.72,2.11):g.box((s*x,.833,z),(.085,.044,1.51),'ink',0)
    for side in (-1,1):
        span=w*(1.1 if n!='freighter' else .75)
        g.add([(side*w*.35,0,l*.25),(side*span,-.15,-l*.15),(side*span,.04,-l*.39),(side*w*.35,.25,-l*.4)],[(0,1,2,3)],paint)
        g.beam((side*w*.4,-.06,l*.2),(side*span,-.1,-l*.2),.127,trim)
        g.cylinder((side*span,0,-l*.39),(side*span,0,-l*.098),.126,paint,.105,8)
        g.cylinder((side*span,0,-l*.4),(side*span,0,-l*.389),.119,'cyan',sides=8,material=3)
        g.add([(side*w*.446,.102,l*.02),(side*span,-.051,-l*.211),(side*span,-.018,-l*.289),
               (side*w*.445,.161,-l*.108)],[(0,1,2,3)],trim)
        g.cylinder((side*w*.34,0,-l*.25),(side*w*.34,0,-l*.54),w*.16,'ink',w*.21,sides=12)
        g.cylinder((side*w*.34,0,-l*.545),(side*w*.34,0,-l*.56),w*.15,'cyan',sides=12,material=3)
        g.socket('engine_'+str(side),(side*w*.34,0,-l*.57))
        if n in ('interceptor','heavy-fighter'):
            g.cylinder((side*span,-.05,-.3),(side*span,-.05,l*.45),.085,'steel',.055,material=1)
            g.socket('muzzle_'+str(side),(side*span,-.05,l*.45))
    if n=='freighter':
        for x in (-1.9,1.9):
            for z in (-1.4,.4,2.2):g.box((x,.2,z),(1.0,1.25,1.5),'orange',.12)
    if n=='lander':
        for x in (-1.7,1.7):
            for z in (-1.3,1.3):
                g.moving_part('leg_'+str(x)+'_'+str(z),(x*.6,0,z*.6),'landing_gear',(1,0,0))
                g.beam((x*.6,0,z*.6),(x,-1.6,z),.14,'steel')
                g.box((x,-1.65,z),(.8,.12,.7),'ink',.05)
                g.part='body'
    g.socket('pilot',(0,h*.25,l*.14))
    return g
