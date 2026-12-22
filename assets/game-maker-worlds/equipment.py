"""Ship and dive equipment, cargo and machinery (MIT)."""
from math import sin, cos, pi, tau
from mathutils import Matrix, Vector
from geometry import Mesh


def equipment(entry):
    g=Mesh(entry['id']);d=entry['design']
    if d in ('barrel','crate','treasure-chest'):
        from props import props
        g=props(dict(entry,design={'barrel':'barrel-wood','crate':'crate-wood','treasure-chest':'chest'}[d]));return g,None,None
    if d in ('cannon','swivel-gun','harpoon'):
        if d=='swivel-gun':
            g.cylinder((0,0,0),(0,.5,0),.13,'steel');g.box((0,.03,0),(.55,.06,.55),'steel')
        else:
            g.box((0,.3,0),(.65,.45,1),'bark')
            for s in (-1,1):
                g.box((s*.276,.504,0),(.142,.201,1.016),'wood')
                for z in (-.32,.32):
                    g.cylinder((s*.462,.221,z),(s*.514,.221,z),.119,'ink',sides=9)
                    g.cylinder((s*.509,.221,z),(s*.53,.221,z),.061,'yellow',sides=7)
            for s in (-1,1):
                for z in (-.32,.32):g.cylinder((s*.3,.22,z),(s*.48,.22,z),.22,'wood')
        g.moving_part('barrel',(0,.65,0),'recoil',(0,0,1))
        g.cylinder((0,.65,-.4),(0,.65,.8),.18 if d=='cannon' else .1,'ink',.13,material=1)
        for z in (-.349,.211,.751):
            g.ring((0,.65,z),.159-.041*z if d=='cannon' else .122,.024,'yellow' if d!='harpoon' else 'teal','Z',10)
        g.socket('muzzle',(0,.65,.82),g.part)
        if d=='harpoon':
            g.beam((0,.65,.3),(0,.65,1.5),.035,'steel');g.prism([(.65,1.5),(.8,1.1),(.5,1.1)],.08,'steel')
            g.cylinder((-.4,.4,-.1),(.4,.4,-.1),.26,'cream',sides=12)
    elif d=='cannonballs':
        for x,z in ((-.2,-.2),(.2,-.2),(0,.15)):g.ellipsoid((x,.17,z),(.17,)*3,'ink',10,6,1)
        g.ellipsoid((0,.44,0),(.17,)*3,'ink',10,6,1)
    elif d in ('torpedo','depth-charge'):
        if d=='torpedo':
            from forms import loft
            loft(g,[(z,r,r,0) for z,r in ((-1,.086),(-.56,.171),(-.48,.183),(.52,.187),(.65,.181),(.74,.172),(.92,.115),(1,.043))],
                 ['ink','yellow','steel','orange','cream','orange','orange'],12,'Z',1)
        else:
            g.cylinder((0,0,-.262),(0,0,.262),.215,'navy',sides=12)
            for s in (-1,1):
                g.ring((0,0,s*.199),.218,.026,'orange','Z',12)
                g.cylinder((0,0,s*.263),(0,0,s*.308),.145,'steel',sides=8)
        if d=='torpedo':
            for a in (0,pi/2):g.box((0,0,-.7),(.6,.04,.35),'ink',rotation=Matrix.Rotation(a,3,'Z'))
    elif d in ('anchor','capstan','ship-wheel','gear-mechanism'):
        if d=='anchor':
            g.cylinder((0,.043,0),(0,1.495,0),.088,'ink',.062,8)
            g.beam((-.53,1.103,0),(.53,1.103,0),.117,'wood')
            g.ring((0,1.603,0),.14,.04,'steel','Z',14)
            for y in (.986,1.226,1.409):g.ring((0,y,0),.069,.023,'yellow',segments=8)
            for s in (-1,1):
                g.box((s*.451,1.103,0),(.087,.137,.137),'ink',.013)
                points=[(s*.69*sin(a),.089+.64*(1-cos(a)),0) for a in (0,.29,.58,.87,1.16)]
                for p,q in zip(points,points[1:]):g.cylinder(p,q,.076,'ink',sides=8)
                g.add([(s*.409,.498,0),(s*.733,.72,0),(s*.803,.334,0),(s*.616,.453,.115),(s*.616,.453,-.115)],
                      [(0,1,3),(1,2,3),(2,0,3),(0,4,1),(1,4,2),(2,4,0)],'steel')
        else:
            g.cylinder((0,0,0),(0,.8,0),.17,'wood' if d=='capstan' else 'steel')
            g.cylinder((0,0,0),(0,.132,0),.348,'ink',.246,10)
            if d=='capstan':
                for y in (.212,.626):g.cylinder((0,y,0),(0,y+.105,0),.356,'bark',sides=12)
                for j in range(6):g.ring((0,.326+j*.054,0),.202,.034,'cream',segments=12)
            if d=='ship-wheel':
                g.moving_part('wheel',(0,.8,0),'rotate',(0,0,1));g.ring((0,.8,0),.55,.06,'wood','Z')
                for i in range(8):
                    a=i*tau/8;g.beam((0,.8,0),(cos(a)*.7,.8+sin(a)*.7,0),.055,'wood')
                    g.ellipsoid((cos(a)*.695,.8+sin(a)*.695,0),(.051,)*3,'bark',6,3)
                g.cylinder((0,.8,-.157),(0,.8,.149),.133,'yellow',sides=10)
                g.cylinder((0,.8,.147),(0,.8,.181),.091,'bark',sides=10)
                return g,None,None
            g.moving_part('wheel',(0,.8,0),'rotate',(0,1,0));g.ring((0,.8,0),.55,.06,'wood' if d=='ship-wheel' else 'yellow')
            for i in range(8):
                a=i*tau/8;g.beam((0,.8,0),(cos(a)*.7,.8,sin(a)*.7),.055,'wood' if d!='gear-mechanism' else 'yellow')
                if d=='gear-mechanism':g.box((cos(a)*.57,.8,sin(a)*.57),(.15,.15,.15),'yellow')
    elif d in ('compass','spyglass'):
        if d=='compass':
            g.cylinder((0,0,0),(0,.06,0),.18,'yellow',sides=24,material=1)
            g.cylinder((0,.059,0),(0,.065,0),.16,'cream',sides=24)
            g.ring((0,.064,0),.172,.014,'bark',segments=24)
            for i in range(16):
                a=i*pi/8
                g.box((.13*cos(a),.068,.13*sin(a)),(.052 if i%4==0 else .022,.005,.011),'ink',0,Matrix.Rotation(-a,3,'Y'))
            for s in (-1,1):g.add([(-.028,.072,0),(.028,.072,0),(0,.079,s*.147)],[(0,1,2)],'red' if s>0 else 'navy')
            g.cylinder((0,.071,0),(0,.094,0),.016,'yellow',sides=8)
            g.ring((0,.032,-.211),.049,.011,'yellow',segments=12)
        else:
            for j in range(3):
                z=-.3+.2*j;r=.047+.021*j
                g.cylinder((0,0,z),(0,0,z+.2),r,'yellow' if j!=1 else 'bark',sides=12,material=1)
                g.ring((0,0,z),r,.011,'ink','Z',12)
            g.cylinder((0,0,.3),(0,0,.31),.075,'window',material=2)
            g.ring((0,0,.307),.089,.013,'yellow','Z',12)
    elif d in ('rope-coil','net'):
        if d=='rope-coil':
            strand=[]
            for j in range(101):
                a=j*tau/20;r=.057+.00285*j
                strand.append((r*cos(a),.03,r*sin(a)))
            strand.extend([(.34,.03,.13),(.295,.03,.279),(.216,.03,.375),(.145,.03,.403)])
            rings=[]
            for j,p in enumerate(strand):
                tangent=Vector(strand[min(j+1,len(strand)-1)])-Vector(strand[max(j-1,0)])
                up=Vector((0,.029,0));side=tangent.cross(up).normalized()*.029
                ring=[Vector(p)+cos(a)*up+sin(a)*side for a in (k*tau/6 for k in range(6))]
                if rings:
                    g.add(rings[-1]+ring,[(k,(k+1)%6,(k+1)%6+6,k+6) for k in range(6)],
                          '#d7aa69' if j%3 else '#edc386')
                rings.append(ring)
            for ring in (rings[0],rings[-1]):g.add(ring,[tuple(range(6))],'wood')
            for x in (-.184,.184):g.box((x,.048,0),(.341,.058,.056),'bark',.014)
        else:
            for i in range(8):
                g.beam((-1,.1,-1+i*.28),(1,.1,-1+i*.28),.017,'cream');g.beam((-1+i*.28,.1,-1),(-1+i*.28,.1,1),.017,'cream')
    elif d=='lantern':
        for y in (.12,.64):g.box((0,y,0),(.35,.07,.35),'ink')
        for x in (-.15,.15):
            for z in (-.15,.15):g.beam((x,.12,z),(x,.64,z),.025,'yellow')
        g.cylinder((0,.136,0),(0,.224,0),.109,'yellow',.083,10)
        g.ellipsoid((0,.387,0),(.134,.204,.134),'#ffb648',10,6,3)
        g.cylinder((0,.671,0),(0,.796,0),.214,'bark',.094,8)
        g.ring((0,.915,0),.131,.024,'yellow','Z',12)
        for z in (-.15,.15):g.ring((0,.39,z),.149,.013,'yellow','Z',12)
    elif d in ('buoy','ship-bell','diving-bell'):
        scale=3 if d=='diving-bell' else 1
        from forms import loft
        if d=='buoy':
            loft(g,[(y,r,r,0) for y,r in ((0,.19),(.17,.296),(.321,.31),(.451,.28),(.651,.118))],['red','ivory','red','red'],12)
            g.ring((0,.202,0),.299,.025,'ink',segments=12)
        else:
            loft(g,[(y*scale,r*scale,r*scale,0) for y,r in ((.043,.324),(.11,.324),(.176,.251),(.523,.18),(.623,.122),(.663,.048))],
                 ['bark','yellow','#d59337','yellow','wood'],14,material=1)
            g.ring((0,.137*scale,0),.286*scale,.019*scale,'yellow',segments=14)
            if d=='ship-bell':g.ellipsoid((0,.035,0),(.08,)*3,'bark',8,5)
        g.ring((0,.772*scale,0),.12*scale,.025*scale,'steel','Z')
        if d=='diving-bell':
            g.cylinder((0,1.2,.463),(0,1.2,.8),.259,'ink',material=1)
            g.cylinder((0,1.2,.79),(0,1.2,.819),.206,'glass',material=2)
            g.ring((0,1.2,.79),.245,.046,'yellow','Z',14)
    elif d=='flag':
        g.cylinder((0,0,0),(0,3,0),.045,'wood');g.moving_part('flag',(0,2.8,0),'sway')
        for i in range(12):
            for j in range(3):
                def cloth(k,u):return (k/10,2.8-.219*u-.125*sin(k*.21),.151*sin(k*.754))
                g.add([cloth(i,j),cloth(i+1,j),cloth(i+1,j+1),cloth(i,j+1)],[(0,1,2,3)],['navy','ivory','red'][j])
    elif d in ('boiler','pump'):
        g.cylinder((0,.2,0),(0,1.7,0),.55,'ink' if d=='boiler' else 'teal',material=1)
        for y in (.35,1.5):g.ring((0,y,0),.56,.055,'yellow')
        g.cylinder((0,1.7,0),(0,2.2,0),.12,'steel');g.socket('steam',(0,2.2,0))
        g.moving_part('valve',(0,1,.6),'rotate',(0,0,1));g.ring((0,1,.6),.25,.03,'red','Z')
        for j in range(6):g.beam((0,1,.6),(.25*cos(j*tau/6),1+.25*sin(j*tau/6),.6),.027,'red',bevel=0)
        g.cylinder((0,1,.442),(0,1,.657),.061,'yellow',sides=8)
        g.part='body'
        g.cylinder((0,.032,0),(0,.223,0),.64,'steel',.568,12)
        g.cylinder((0,1.689,0),(0,1.89,0),.568,'steel',.279,12)
        for j in range(12):
            a=tau*j/12
            g.ellipsoid((.554*cos(a),1.389,.554*sin(a)),(.032,)*3,'yellow',6,3)
        g.cylinder((.51,.85,0),(.79,.85,0),.139,'yellow')
        g.cylinder((.79,.851,0),(.79,1.87,0),.128,'yellow')
        if d=='pump':
            g.part='body';g.cylinder((-.65,.2,0),(-.65,1.2,0),.15,'steel')
            g.beam((-.65,1.2,0),(0,1.2,0),.16,'yellow')
            g.moving_part('handle',(-.65,1.2,0),'hinge',(0,0,1));g.beam((-.65,1.2,0),(-1.1,1.6,0),.05,'steel');g.part='body'
    return g,None,None
