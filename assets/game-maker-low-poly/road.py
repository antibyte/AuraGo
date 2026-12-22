"""Road vehicles, their articulated parts and wheels (MIT)."""
from math import pi, sin, cos, tau
from mathutils import Vector
from geometry import Mesh
from cars import sedan

# Designs with their own generator; the shared template below serves the rest.
DESIGNS = {'sedan': sedan}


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
    if entry['design'] in DESIGNS:
        return DESIGNS[entry['design']](entry)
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
