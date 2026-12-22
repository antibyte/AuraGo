"""Aircraft with control surfaces, rotors and landing gear (MIT)."""
from math import pi
from mathutils import Matrix, Vector
from geometry import Mesh


def aircraft(entry):
    g=Mesh(entry['id']); n=entry['design']; paint=['ivory','red','yellow','navy','white','green','orange','teal'][entry['index']]
    length={'airliner':20,'cargo-plane':16,'fighter-jet':10,'helicopter':7,'quadcopter':1.6}.get(n,7)
    radius = .9 if n in ('airliner','cargo-plane') else .55
    if n == 'quadcopter':
        g.box((0,0,0),(.8,.3,.75),'ivory',.12)
        for x in (-.8,.8):
            for z in (-.8,.8):
                g.beam((0,0,0),(x,0,z),.13,'ink')
                key='rotor_'+str(x)+'_'+str(z)
                g.moving_part(key,(x,.18,z),'rotor')
                g.box((x,.2,z),(.9,.04,.09),'rubber',.02)
                g.cylinder((x,0,z),(x,.23,z),.12,'steel')
                g.part='body'
        g.ellipsoid((0,-.2,.34),(.15,.15,.15),'glass',material=2)
        g.cylinder((0,-.2,.439),(0,-.2,.506),.096,'ink',sides=10)
        g.cylinder((0,-.2,.504),(0,-.2,.512),.077,'window',sides=10,material=2)
        g.box((0,.166,0),(.49,.067,.623),'teal')
        for x in (-.8,.8):
            for z in (-.8,.8):
                g.cylinder((x,-.114,z),(x,.048,z),.151,'orange' if z>0 else 'teal',sides=10)
                g.ring((x,.2,z),.488,.021,'ink',segments=14)
    else:
        from forms import loft
        accent={'airliner':'#276aa5','cargo-plane':'yellow','biplane':'cream','seaplane':'red',
                'prop-plane':'red','helicopter':'navy','fighter-jet':'steel'}[n]
        if n!='helicopter':
            tip=.41 if n in ('airliner','fighter-jet') else .851
            loft(g,[(length*z,radius*x,radius*y,radius*o) for z,x,y,o in [
                (-.49,.12,.19,.29),(-.389,.42,.46,.15),(-.235,.89,.86,.06),(.273,1,1,0),
                (.38,.926,.879,0),(.464,tip,tip,-.06),(.495,.127,.102,-.038)]],
                [accent,paint,paint,paint,accent,paint],16,'Z')
            z=.382 if n in ('airliner','cargo-plane') else .183
            g.ellipsoid((0,radius*.592,length*z),(radius*.861,radius*.624,length*.088),'glass',14,7,2)
            for s in (-1,1):
                for j in range(3):
                    g.box((s*radius*.982,-.013,(j-1)*length*.155),(.049,.135,length*.155),accent,0)
        if n == 'helicopter':
            loft(g,[(-2,.17,.22,.33),(-.77,.57,.55,.09),(.22,.919,.824,0),
                    (1.66,.936,.84,-.03),(2.681,.63,.54,-.185),(2.94,.165,.161,-.24)],
                 [accent,paint,paint,paint,accent],12,'Z',flat=.8)
            g.ellipsoid((0,.106,2.035),(.907,.754,.889),'glass',16,9,2)
            g.cylinder((0,.2,-1),(0,.65,-length*.62),.45,paint,.121,sides=10)
            g.box((0,.716,.22),(1.256,.687,1.606),paint,.16)
            g.prism([(.54,-3.87),(1.507,-4.41),(1.63,-3.92),(.5,-3.06)],.11,accent)
            for s in (-1,1):
                g.box((s*.919,.153,.776),(.067,.761,1.135),'glass',.14,material=2)
                g.box((s*.862,-.296,.869),(.091,.088,1.342),accent,.012)
                g.cylinder((s*.465,.801,.246),(s*.465,.797,-.973),.212,'steel',.143,9)
                g.cylinder((s*.463,.797,-.974),(s*.463,.797,-1.02),.113,'ink',sides=8)
                g.beam((s*.069,.77,2.15),(s*.05,-.136,2.935),.069,accent,bevel=0)
            g.moving_part('main_rotor',(0,1.2,.55),'rotor')
            for angle in (0,pi/2):
                rot=Matrix.Rotation(angle,3,'Y')
                g.box((0,1.22,.55),(8,.07,.22),'ink',.02,rot)
                for s in (-1,1):
                    g.box(Vector((0,1.22,.55))+rot@Vector((s*3.727,0,0)),(.37,.081,.235),'yellow',0,rot)
            g.cylinder((0,.6,.55),(0,1.25,.55),.1,'steel')
            g.part='body'
            g.moving_part('tail_rotor',(.16,.8,-length*.55),'rotor',(1,0,0))
            g.box((.18,.8,-length*.55),(.055,1.8,.14),'ink',.025)
            g.part='body'
            for x in (-.95,.95):
                g.beam((x,-1.1,-1.5),(x,-1.1,2.4),.09,'steel')
                for z in (-.8,1.3):g.beam((x*.65,-.5,z),(x,-1.1,z),.075,'steel')
        else:
            span=length*(.95 if n not in ('fighter-jet','biplane') else .75)
            swept=n in ('fighter-jet','airliner','cargo-plane')
            for side in (-1,1):
                end=-1.42 if swept else .28
                verts=[(side*.237,.067,length*.142),(side*span/2,.319,end),
                       (side*span/2,.289,end-length*.091),(side*.237,.04,-length*.149)]
                bottom=[(x,y-.147,z) for x,y,z in verts]
                g.add(verts+bottom,[(0,1,2,3),(7,6,5,4),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],paint)
                for t in (.76,.907):
                    pts=[Vector(verts[a]).lerp(Vector(verts[b]),v)+Vector((0,.011,0)) for a,b,v in
                         ((0,1,t),(0,1,t+.064),(3,2,t+.064),(3,2,t))]
                    g.add(pts,[(0,1,2,3)],accent)
                if swept:
                    g.add([verts[1],verts[2],(side*span*.515,.83,end-length*.103)],[(0,1,2)],accent)
                g.moving_part('aileron_'+str(side),(side*span*.3,-.03,-1.0),'control',(1,0,0))
                a,b=[Vector(verts[3]).lerp(Vector(verts[2]),t) for t in (.362,.915)]
                g.beam(a,b,.154,accent,.325,.01)
                g.part='body'
                g.box((side*1.15,.35,-length*.37),(2.3,.1,.9),paint,.03)
            height=max(1.38,length*.165)
            g.prism([(.181,-length*.281),(height,-length*.426),(height,-length*.485),(.176,-length*.476)],.113,accent)
            for s in (-1,1):
                g.beam((s*.057,height*.62,-length*.383),(s*.057,height*.81,-length*.477),.086,'ivory',bevel=0)
            if n=='biplane':
                g.box((0,1.35,.05),(span,.12,1.05),paint,.025)
                for x in (-span*.34,span*.34):
                    for z in (-.35,.35):g.beam((x,0,z),(x,1.35,z),.055,'steel')
            if n in ('prop-plane','biplane','seaplane','cargo-plane'):
                locations=[(0,0,length/2)] if n!='cargo-plane' else [(-2.8,0,0),(2.8,0,0)]
                for i,(x,y,z) in enumerate(locations):
                    if n=='cargo-plane':
                        g.cylinder((x,0,-1.51),(x,0,0),.361,'ink',.397,10)
                    else:g.cylinder((x,0,z-.48),(x,0,z-.059),.463,accent,.31,12)
                    g.moving_part('propeller_'+str(i),(x,y,z),'propeller',(0,0,1))
                    for angle in (0,pi/2):g.box((x,y,z),(2.6,.12,.08),'ink',.02,Matrix.Rotation(angle,3,'Z'))
                    g.ellipsoid((x,y,z+.12),(.17,.17,.3),'silver',segments=10,rings=6)
                    g.part='body'
            if n in ('airliner','fighter-jet'):
                for x in (-1.7,1.7) if n=='airliner' else (-.4,.4):
                    if n=='airliner':
                        g.box((x,-.185,.127),(.13,.592,1.236),paint,.021)
                    g.cylinder((x,-.7,-.5),(x,-.7,1.6),.48,'steel',.35,material=1)
                    g.cylinder((x,-.7,-.49),(x,-.7,-.55),.34,'ink')
                    g.cylinder((x,-.7,1.592),(x,-.7,1.639),.325,'ink',sides=12)
                    g.cylinder((x,-.7,1.624),(x,-.7,1.734),.142,'silver',.063,8)
                    g.socket('engine_'+str(x),(x,-.7,-.6))
            if n=='airliner':
                for side in (-1,1):
                    for j in range(17):g.box((side*.837,.26,5.69-j*.615),(.123,.233,.245),'glass',.04,material=2)
            if n=='seaplane':
                for x in (-1.1,1.1):
                    g.ellipsoid((x,-1.25,.25),(.28,.3,2.2),'silver')
                    for z in (-.7,.8):g.beam((x*.5,-.4,z),(x,-1.15,z),.07,'steel')
            else:
                for x,z in ((0,length*.23),(-.85,-length*.2),(.85,-length*.2)):
                    if x:
                        g.beam((x*.28,-.189,z),(x,-.35,z),.147,paint,bevel=.014)
                    g.moving_part('gear_'+str(x),(x,-.35,z),'landing_gear',(1,0,0))
                    g.beam((x,-.332,z),(x,-1.2,z),.096,'steel',bevel=.008)
                    if x:g.beam((x*.422,-.266,z),(x,-1.013,z),.061,'ink',bevel=.006)
                    g.cylinder((x-.12,-1.2,z),(x+.12,-1.2,z),.28,'rubber')
                    g.cylinder((x-.129,-1.2,z),(x+.129,-1.2,z),.15,'silver',sides=10)
                    g.part='body'
        g.socket('pilot',(0,.25,length*.23))
    return g
