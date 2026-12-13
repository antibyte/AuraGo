"""Authored vehicle families, articulated parts and attachment points (MIT)."""
from math import pi, sin, cos, tau
from mathutils import Matrix, Vector
import random
from geometry import Mesh


def wheels(g, width, axles, radius=.35, dual=False):
    for axle, z in enumerate(axles):
        for side in (-1, 1):
            x = side*(width/2+.035)
            steer = 'steer_'+str(axle)+('_l' if side < 0 else '_r')
            # A tiny axle mesh keeps the pivot as a real exported node.
            g.moving_part(steer, (x, radius, z), 'steer' if axle == 0 else 'axle')
            g.box((x, radius, z), (.12, .12, .12), 'steel')
            g.moving_part('wheel_'+steer, (x, radius, z), 'wheel', (1, 0, 0), steer)
            g.cylinder((x-.15, radius, z), (x+.15, radius, z), radius, 'rubber', sides=20)
            for outer in (-1, 1):
                g.cylinder((x+outer*.151, radius, z), (x+outer*.168, radius, z), radius*.57, 'silver', sides=12, material=1)
                g.cylinder((x+outer*.17, radius, z), (x+outer*.18, radius, z), radius*.22, 'ink', sides=8)
                for j in range(5):
                    a = tau*j/5
                    g.box((x+outer*.185, radius+sin(a)*radius*.35, z+cos(a)*radius*.35), (.012, .035, .035), 'steel', .005, material=1)
    g.part = 'body'


def vehicle(entry):
    g = Mesh(entry['id']); n = entry['design']; index = entry['index']
    paint = ['blue', 'teal', 'red', 'yellow', 'ivory', 'orange'][index % 6]
    truck = n in ('box-truck','tractor-truck','tanker','tipper','fire-engine','trailer')
    long = n in ('bus','minibus','van','ambulance')
    w = 2.4 if truck or n == 'bus' else 1.8
    length = {'compact':3.5, 'sports':4.5, 'rally':3.9, 'suv':4.5, 'pickup':5.1,
              'van':5.2, 'minibus':6.2, 'bus':9.2, 'trailer':8, 'tractor-truck':5.6,
              'tanker':8, 'tipper':6.5, 'box-truck':7.3, 'fire-engine':7,
              'ambulance':5.4, 'forklift':2.7}.get(n, 4.4)
    if n == 'police': paint = 'white'
    if n == 'ambulance': paint = 'ivory'
    if n == 'fire-engine': paint = 'red'
    if n == 'forklift': paint = 'yellow'
    radius = .48 if truck or n == 'bus' else .34
    from forms import loft
    accent={'police':'navy','rally':'ink','sports':'ivory','ambulance':'red','fire-engine':'ivory',
            'bus':'cream','minibus':'ivory','van':'navy','tanker':'orange','suv':'ink','pickup':'ink',
            'forklift':'ink','box-truck':'navy'}.get(n,'steel')
    if long or truck or n=='forklift':
        g.box((0,.661,0),(w,.507,length),paint,.094)
    else:
        z=length/2
        loft(g,[(-z,w*.421,.195,.64),(-z+.33,w*.505,.271,.663),(-z*.47,w*.489,.289,.677),
                (.73,w*.49,.298,.69),(z*.774,w*.506,.244,.683),(z,w*.436,.19,.639)],
             [paint,paint,paint,paint,paint],12,'Z',flat=.43)
    g.box((0,.4,0),(w*.77,.2,length*.91),'ink',.03)
    for side in (-1,1):
        g.box((side*(w/2+.015),.59,0),(.025,.1,length*.85),'steel',.008,material=1)
    cabin_z = length/2-1.4 if truck else -.05
    cabin_h = 2.25 if truck or long else (1.29 if n == 'sports' else 1.55)
    cabin_l = length-.55 if long else (2.1 if truck else 2.35)
    if n != 'trailer':
        if truck or long:
            g.box((0,(cabin_h+.86)/2,cabin_z),(w*.95,cabin_h-.86,cabin_l),paint,.09)
            front=cabin_z+cabin_l*.5
            g.box((0,cabin_h+.021,cabin_z),(w*.884,.099,cabin_l*.938),accent,.052)
            g.box((0,cabin_h-.827,front+.026),(w*.754,.232,.061),'ink',.026)
            for x in (-.272,0,.272):
                g.box((x*w,cabin_h-.83,front+.071),(w*.21,.04,.019),'silver',0)
            for s in (-1,1):
                g.box((s*w*.481,1.135,cabin_z),(.044,.183,cabin_l*.963),accent,.014)
                g.beam((s*w*.431,1.941,front-.106),(s*w*.587,1.901,front+.103),.052,'ink',bevel=0)
                g.box((s*w*.584,1.767,front+.094),(.132,.297,.186),'ink',.021)
                g.box((s*w*.503,1.381,front-.933),(.061,.039,.239),'silver',0)
                if n in ('bus','minibus','van'):
                    for z in (front-1.144,cabin_z-cabin_l*.363):
                        g.box((s*w*.487,1.452,z),(.028,1.353,.046),'ink',0)
                if n in ('tractor-truck','tanker'):
                    g.cylinder((s*w*.407,.84,cabin_z-1.128),(s*w*.407,2.733,cabin_z-1.128),.086,'steel',sides=9,material=1)
            if n=='bus':
                for z in (-2.72,.4,2.023):
                    g.box((0,2.353,z),(1.54,.18,1.079),'silver')
                    for j in range(5):g.box((0,2.455,z-.36+.18*j),(1.14,.033,.074),'ink',0)
            g.box((0,cabin_h-.36,cabin_z+cabin_l/2+.01),(w*.82,.6,.035),'glass',.04,material=2)
            if long:
                count = max(2, int(cabin_l/1.15))
                for side in (-1,1):
                    for j in range(count):
                        z = cabin_z+cabin_l/2-.5-j*(cabin_l-.5)/count
                        if n=='ambulance' and z<.53:continue
                        g.box((side*w*.479,cabin_h-.38,z),(.025,.56,.85),'glass',.035,material=2)
            else:
                for side in (-1,1):
                    g.box((side*w*.48,cabin_h-.36,cabin_z+.14),(.035,.55,1.35),'glass',.04,material=2)
        else:
            # Tapered greenhouse, low bonnet and rear deck distinguish the silhouette.
            roof_front = .28 if n != 'sports' else .05
            rear={'suv':-1.635,'compact':-1.317,'pickup':-.245,'sports':-1.791}.get(n,-1.337)
            end={'suv':-1.41,'compact':-.93,'pickup':-.154}.get(n,-.693)
            if n=='suv':cabin_h=1.727
            g.prism([(.797,rear),(.827,1.116),(cabin_h,roof_front),(cabin_h,end)],w*.88,paint)
            g.box((0,cabin_h,(roof_front+end)/2),(w*.874,.065,roof_front-end+.045),paint,.032)
            def window(a,b):
                u=Vector((0,.849,a));v=Vector((0,cabin_h,b))
                p=u.lerp(v,.224);q=u.lerp(v,.867)
                shift=.034 if a>0 else -.035
                g.add([(s*w*.39,k.y,k.z+shift) for s,k in ((-1,p),(1,p),(1,q),(-1,q))],[(0,1,2,3)],'glass',material=2)
            window(1.116,roof_front);window(rear,end)
            for side in (-1,1):
                g.moving_part('door_'+str(side), (side*w*.455,.93,.78), 'hinge', (0,1,0))
                g.box((side*w*.461,.82,-.02),(.055,.37,1.51),paint,.025)
                g.add([(side*w*.447,1.02,.746),(side*w*.447,cabin_h-.087,roof_front+.046),
                       (side*w*.447,cabin_h-.087,end+.045),(side*w*.447,1.02,rear+.164)],
                      [(0,1,2,3) if side<0 else (3,2,1,0)],'glass',material=2)
                if n!='pickup':g.beam((side*w*.451,1.02,-.25),(side*w*.451,cabin_h-.092,-.25),.049,paint)
                g.box((side*w*.48,.823,0),(.059,.131,1.52),accent,.009)
                if n=='police':
                    g.cylinder((side*w*.478,.783,.237),(side*w*.51,.783,.237),.162,'navy',sides=7)
                    g.cylinder((side*w*.51,.783,.237),(side*w*.519,.783,.237),.096,'yellow',sides=6)
                g.box((side*w*.493,.96,-.52),(.03,.035,.16),'silver',.009,material=1)
                g.part='body'
                g.box((side*(w/2+.11),1.08,.64),(.22,.13,.22),paint,.035)
        g.box((0,.71,length/2+.025),(w*.86,.18,.11),'ink',.025)
        g.box((0,.551,length/2+.065),(w*.899,.091,.143),'silver',.015)
        g.box((0,.496,-length/2-.041),(w*.92,.096,.138),'ink',.02)
        for j in range(3):g.box((0,.646+j*.064,length/2+.094),(w*.37,.017,.024),'silver',0)
        if not (truck or long or n=='forklift'):
            g.prism([(.712,.755),(.725,length/2),(.887,length/2-.105),(1.032,.839)],1.49,paint)
            if n in ('rally','sports'):
                for x in (-.14,.14):
                    g.add([(x+s*.083,y,z) for s in (-1,1) for y,z in ((.895,length/2-.117),(1.043,.851))],[(0,1,3,2)],accent)
            if n=='suv':
                g.cylinder((0,1.045,-length/2+.043),(0,1.045,-length/2-.159),.31,'rubber',sides=14)
        for side in (-1,1):
            g.box((side*w*.32,.86,length/2+.016),(.34,.15,.035),'cream',.025,material=3)
            g.box((side*w*.36,.83,-length/2-.014),(.21,.17,.035),'red',.025,material=3)
        g.socket('driver',(-.42,.94,cabin_z+.05))
        g.socket('passenger',(.42,.94,cabin_z+.05))
        g.socket('exhaust',(-.62,.36,-length/2))
    if n in ('box-truck','ambulance'):
        cargo_l = length-2.45 if truck else 2.45
        cargo_z = -length/2+cargo_l/2+.1
        g.box((0,1.67,cargo_z),(w*.97,1.85,cargo_l),'ivory',.06)
        for side in (-1,1):
            g.box((side*w*.49,1.263,cargo_z),(.018,.21,cargo_l*.985),accent,.005)
            if n=='ambulance':
                for y,z in ((.757,.213),(.213,.757)):
                    g.box((side*w*.498,1.981,cargo_z),(.025 if y>z else .031,y,z),'red',0)
            else:
                for j in range(6):g.box((side*w*.49,1.795,cargo_z-2.224+j*.886),(.039,1.506,.065),'steel',0)
        g.moving_part('cargo_door',(w/2,1.0,-length/2+.07),'hinge')
        g.box((0,1.65,-length/2+.055),(w*.9,1.7,.08),'white',.025)
        g.box((.65,1.5,-length/2),(.045,.45,.03),'steel',.01,material=1)
        g.part='body'
    if n == 'tanker':
        g.cylinder((0,1.65,-length/2+.25),(0,1.65,.7),1.0,'silver',sides=16,material=1)
        for z in (-2.8,-1.3,.2):
            g.ring((0,1.65,z),1.01,.035,'ink',axis='Z',segments=16)
        g.box((0,2.68,-1.4),(.5,.12,2.8),'steel',.015,material=1)
    if n in ('pickup','tipper','trailer'):
        bed_l = 2.3 if n == 'pickup' else length-(2.65 if n == 'tipper' else .2)
        bed_z = -length/2+bed_l/2+.05
        bed_y = .95 if n == 'pickup' else 1.15
        g.moving_part('bed',(0,.83,-length/2+.1),'tip',(1,0,0))
        g.box((0,bed_y,bed_z),(w*.98,.18,bed_l),'ink',.035)
        for side in (-1,1):
            g.box((side*w*.46,bed_y+.3,bed_z),(.15,.6,bed_l),paint,.035)
        g.box((0,bed_y+.3,bed_z+bed_l/2-.1),(w*.95,.6,.16),paint,.04)
        g.moving_part('tailgate',(0,bed_y,-length/2+.05),'hinge',(1,0,0),'bed')
        g.box((0,bed_y+.3,-length/2+.05),(w*.94,.55,.1),paint,.03)
        g.part='body'
    if n == 'tractor-truck':
        g.cylinder((0,.85,-1.5),(0,1.05,-1.5),.7,'steel',sides=12,material=1)
        g.socket('hitch',(0,1.05,-1.5))
    if n == 'trailer': g.socket('hitch',(0,.6,length/2-.6))
    if n in ('police','ambulance','fire-engine'):
        light_z=cabin_z if n!='ambulance' else 1.28
        g.box((0,cabin_h+.082,light_z),(1.156,.116,.27),'ink',.025,material=1)
        for side in (-1,1):
            g.box((side*.36,cabin_h+.156,light_z),(.381,.162,.26),'#1669eb' if side<0 else '#e11b2e',.035)
    if n == 'fire-engine':
        g.box((0,1.55,-1.2),(w*.98,1.65,3.8),'red',.06)
        for side in (-1,1):
            for z in (-2.5,-1.3,-.1):
                g.box((side*w*.5,1.45,z),(.05,1.0,1.0),'steel',.02,material=1)
        for x in (-.35,.35): g.beam((x,2.53,-3),(x,2.53,.55),.08,'silver')
        for z in range(12): g.beam((-.35,2.53,-3+z*.3),(.35,2.53,-3+z*.3),.045,'silver')
    if n == 'rally':
        for x in (-.5,-.18,.18,.5): g.cylinder((x,.98,length/2+.04),(x,.98,length/2+.12),.13,'white',sides=12,material=3)
    if n in ('sports','rally'):
        g.box((0,1.22,-length/2+.15),(w*1.02,.08,.32),'ink',.02)
        for x in (-.58,.58): g.box((x,1.02,-length/2+.16),(.08,.38,.1),'steel',.01)
    if n == 'suv':
        for x in (-.6,.6): g.beam((x,cabin_h+.08,-.7),(x,cabin_h+.08,.25),.065,'ink')
    if n == 'forklift':
        g.box((0,1.12,-.6),(1.45,1.05,1.0),'yellow',.08)
        for x in (-.68,.68):
            g.beam((x,.7,-.25),(x,2.3,-.25),.1,'ink')
            g.beam((x,.7,.85),(x,2.3,.85),.1,'ink')
        g.box((0,2.34,.25),(1.6,.14,1.5),'ink',.03)
        g.box((0,1.21,-.2),(.65,.2,.6),'rubber',.05)
        for x in (-.45,.45): g.beam((x,.22,1.2),(x,2.7,1.2),.14,'steel')
        g.moving_part('forks',(0,.2,1.2),'lift')
        for x in (-.48,.48): g.box((x,.16,1.9),(.18,.12,1.5),'steel',.015,material=1)
        g.part='body'
    axles = [length*.32,-length*.31]
    if truck and n not in ('tractor-truck',): axles += [-length*.31+.95]
    for s in (-1,1):
        for z in axles:
            for i in range(8):
                a=i*pi/8;b=(i+1)*pi/8
                pts=[(s*(w*.5+.031+(k*.21)),radius+(radius+.071)*sin(t),z+(radius+.071)*cos(t))
                     for t,k in ((a,0),(b,0),(b,1),(a,1))]
                g.add(pts,[(0,1,2,3)],'ink' if n not in ('compact','sports') else paint)
        if n in ('tipper','trailer','pickup'):
            g.part='bed'
            for i in range(5):g.box((s*(w*.46+.079),bed_y+.28,bed_z+bed_l*(i-2)*.21),(.059,.644,.078),accent,0)
            g.part='body'
    wheels(g,w,axles,radius)
    return g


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
