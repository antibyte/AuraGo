"""Original maritime scenery, port architecture and machinery (MIT)."""
from math import sin, cos, pi, tau
from mathutils import Matrix,Vector
from geometry import Mesh
import random

def submarine(entry):
    g=Mesh(entry['id']);i=entry['index'];d=entry['design']
    length=[2.4,5.6,4.2,13,10,15][i];width=[1.5,2.8,2.2,3.2,5,5.5][i]
    hull=['orange','yellow','teal','navy','steel','#815135'][i]
    trim=['cream','navy','ivory','orange','yellow','#ecae3d'][i]
    g.ellipsoid((0,0,0),(width/2,width*.43,length/2),hull,20,10,1)
    for z in (-.28,0,.28):
        x=width*(.49 if z==0 else .412)
        vertices=g.parts['body']['vertices']
        start=len(vertices)
        g.ring((0,0,z*length),x,.067,trim,'Z',18)
        # Match the elliptical hull cross-section along each brass band.
        vertices[start:]=[(u,v*.86,w) for u,v,w in vertices[start:]]
    g.cylinder((0,0,-.52*length),(0,0,-.38*length),width*.108,trim,width*.208,12)
    for s in (-1,1):
        g.beam((s*width*.322,-width*.323,-length*.234),(s*width*.34,-width*.315,length*.272),width*.073,trim)
        if i==0:
            g.cylinder((s*width*.41,.18,-.43),(s*width*.41,.18,.427),.144,'ivory',sides=9)
        if i==1:
            g.cylinder((s*.842,-.524,.86),(s*1.16,-.544,2.184),.126,'ink',sides=8)
            g.cylinder((s*1.16,-.544,2.18),(s*1.16,-.544,2.257),.134,'cream',sides=9,material=3)
            g.cylinder((s*1.227,0,-1.37),(s*1.227,0,.26),.226,'navy',sides=12)
        if i==2:
            g.ellipsoid((s*.167,.718,-.757),(.561,.553,.717),'glass',12,6,2)
        if i>=3:
            g.box((s*width*.274,width*.662,-length*.1),(.14,.357,length*.208),'glass',.038,material=2)
            for j in range(3):g.box((s*width*.29,width*.667,-length*(.174-.078*j)),(.13,.41,.133),trim,.01)
            g.box((s*width*.26,width*.807,-length*.1),(.423,.311,length*.251),trim,.064)
    for side in (-1,1):
        for z in (-.2,.08,.3):
            g.cylinder((side*width*.344,.08,z*length),(side*width*.51,.08,z*length),.19,'yellow',material=1)
            g.cylinder((side*width*.51,.08,z*length),(side*width*.525,.08,z*length),.15,'glass',material=2)
    if i<3:
        g.ellipsoid((0,.14,length*.34),(width*.41,width*.32,length*.17),'glass',16,8,2)
        for side in (-1,1):
            g.beam((side*width*.4,-width*.4,-length*.35),(side*width*.4,-width*.4,length*.35),.1,'steel')
            for z in (-.215,.214):
                g.beam((side*width*.26,-width*.23,z*length),(side*width*.4,-width*.4,z*length),.093,trim,bevel=.012)
    else:
        g.box((0,width*.51,-length*.1),(width*.55,width*.7,length*.25),'steel',.12)
        g.cylinder((0,width*.8,-length*.07),(0,width*1.15,-length*.07),.09,'yellow')
        g.cylinder((0,width*1.15,-length*.07),(0,width*1.15,length*.02),.1,'steel')
        for side in (-1,1):g.box((side*width*.68,-.05,-length*.35),(width*.55,.1,length*.12),'steel')
    if i==4:
        for side in (-1,1):
            for z in (-.15,.15):g.box((side*width*.55,-.2,z*length),(1.2,1.2,1.8),'teal',.1)
    if i==5:
        for side in (-1,1):
            g.cylinder((side*width*.6,.2,-length*.3),(side*width*.6,.2,length*.23),.65,'yellow',material=1)
            for z in (-.25,0,.2):g.ring((side*width*.6,.2,z*length),.66,.05,'ink','Z')
    if i>=3:
        g.box((0,width*.68,length*.03),(width*.422,.347,.127),'window',.02,material=2)
        g.cylinder((0,width*.866,0),(0,width*1.23,0),.052,'ink',sides=8)
        g.ellipsoid((0,width*1.23,0),(.154,)*3,'orange',8,5)
    g.moving_part('propeller',(0,0,-length*.52),'rotate',(0,0,1))
    for i in range(4):
        a=i*pi/2;g.box((sin(a)*width*.19,cos(a)*width*.19,-length*.52),(width*.13,width*.4,.12),'yellow',rotation=Matrix.Rotation(-a,3,'Z'),material=1)
    g.part='body'
    top=width*(.862 if d in ('cargo-sub','torpedo-sub','steampunk-sub') else .42)
    g.moving_part('hatch',(0,top,0),'hinge',(1,0,0))
    g.cylinder((0,top,0),(0,top+.087,0),width*.203,'steel')
    g.ring((0,top+.098,0),width*.151,.034,trim,segments=12)
    g.part='body'
    g.socket('bow',(0,0,length*.5));g.socket('stern',(0,0,-length*.5));g.socket('bubbles',(0,0,-length*.55));g.socket('pilot',(0,.15,length*.1))
    for side in (-1,1):g.socket('torpedo-'+str(side),(side*width*.25,-.3,length*.4))
    return g,None,None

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

def harbor(entry):
    g=Mesh(entry['id']);d=entry['design'];buildings=['beach-hut','stilt-house','warehouse','tavern','shipyard','watchtower','lighthouse','naval-quarters']
    def roof(w,depth,y,paint='red'):
        g.part='roof';g.prism([(y,-depth/2),(y+1.5,0),(y,depth/2)],w,paint);g.part='body'
    if d in buildings:
        w,depth=(8,10) if d in ('warehouse','shipyard','naval-quarters') else (4,5)
        base=1.8 if d=='stilt-house' else 0
        if base:
            for x in (-w/2+.2,w/2-.2):
                for z in (-depth/2+.2,depth/2-.2):g.box((x,base/2,z),(.25,base,.25),'bark')
        if d in ('watchtower','lighthouse'):
            h=9 if d=='lighthouse' else 6
            # Hollow tower with a real entrance; the lower front opening is not
            # a painted rectangle on a solid cylinder.
            paint='ivory' if d=='lighthouse' else 'bark'
            for i in range(12):
                a=(i+.5)*tau/12
                if sin(a)>.8:continue
                g.box((cos(a)*1.45,h/2,sin(a)*1.45),(.22,h,.8),paint,rotation=Matrix.Rotation(-a,3,'Y'))
            g.part='front-wall';g.box((0,h/2+1.1,1.35),(1.8,h-2.2,.2),paint);g.part='body'
            g.box((0,.1,0),(2.4,.2,2.4),'wood')
            lighthouse=d=='lighthouse'
            for j in range(12):
                a=(j+.5)*tau/12;rot=Matrix.Rotation(-a,3,'Y')
                if lighthouse:
                    for y in (3.4,6.6):
                        g.box((cos(a)*1.501,y,sin(a)*1.501),(.236,1.43,.852),'red',.016,rot)
                elif sin(a)<.8:
                    g.box((cos(a)*1.57,h/2,sin(a)*1.57),(.14,h,.11),'wood',0,rot)
                g.cylinder((cos(a)*1.971,h,sin(a)*1.971),(cos(a)*1.971,h+.79,sin(a)*1.971),.039,'ink',sides=6)
                g.cylinder((cos(a)*1.225,h,sin(a)*1.225),(cos(a)*1.225,h+.9,sin(a)*1.225),.06,'ink',sides=6)
            g.cylinder((0,h-.245,0),(0,h,0),1.58,'navy' if lighthouse else 'wood',2.073,12)
            g.ring((0,h+.78,0),1.969,.052,'ink',segments=12)
            if lighthouse:
                g.cylinder((0,h,0),(0,h+.917,0),1.162,'#ffb647',sides=12,material=3)
                for y in (2.68,5.08,8.0):g.box((1.562,y,0),(.125,.773,.446),'navy')
            else:
                g.cylinder((0,h,0),(0,h+1.91,0),.064,'wood',sides=8)
                g.add([(0,h+1.91,0),(1.2,h+1.76,0),(0,h+1.39,0)],[(0,1,2)],'red')
            g.part='roof'
            g.cylinder((0,h+.9,0),(0,h+1.8,0),1.6,'red' if lighthouse else 'teal',.068,sides=12)
            g.cylinder((0,h+1.769,0),(0,h+2.28,0),.049,'yellow',.024,7)
            g.part='body';g.socket('entrance',(0,0,1.75));g.socket('interior',(0,.2,0))
            g.socket('light',(0,h+.4,0))
        else:
            g.box((0,base+.1,0),(w,.2,depth),'wood');g.box((-w/2,base+1.5,0),(.2,3,depth),'bark');g.box((w/2,base+1.5,0),(.2,3,depth),'bark');g.box((0,base+1.5,-depth/2),(w,3,.2),'bark')
            # Two front panels and a lintel leave a genuinely accessible doorway.
            g.part='front-wall'
            for side in (-1,1):g.box((side*(w/4+.35),base+1.5,depth/2),(w/2-.7,3,.2),'wood')
            g.box((0,base+2.7,depth/2),(1.4,.6,.2),'wood');roof(w+.5,depth+.5,base+3,'cream' if d=='beach-hut' else 'red')
            style={'tavern':'#a83f33','beach-hut':'#c5964c','naval-quarters':'navy',
                   'shipyard':'#43586b','warehouse':'#427376','stilt-house':'#438078'}[d]
            g.part='roof'
            for s in (-1,1):
                for i in range(9):
                    t=(i+.52)/9
                    g.box((0,base+4.512-1.5*t,s*(depth+.5)*t/2),(w+.61,.073,.105),style,0)
                for j in range(int(w)+1):
                    x=-w/2+j
                    g.beam((x,base+4.51,0),(x,base+3.01,s*(depth+.5)/2),.057,style,bevel=0)
            g.box((0,base+4.52,0),(w+.72,.143,.174),style)
            g.part='front-wall'
            for s in (-1,1):
                for x in (.732,w*.5):
                    g.box((s*x,base+1.5,depth*.5+.116),(.148,3,.131),'hair',.012)
                for y in (.22,2.48,2.904):
                    g.box((s*(w*.25+.35),base+y,depth*.5+.13),(w*.5-.71,.117,.127),style,.012)
                if w==4:
                    g.box((s*1.35,base+1.684,depth*.5+.124),(.731,.96,.092),'window',.02,material=2)
                    for x in (-.37,0,.37):
                        g.box((s*1.35+x,base+1.684,depth*.5+.18),(.058,.988,.069),'cream',0)
                    for y in (1.188,1.691,2.193):
                        g.box((s*1.35,base+y,depth*.5+.163),(.89,.076,.186),'ivory',0)
            g.box((0,base+2.571,depth*.5+.136),(1.71,.228,.186),style)
            g.part='body'
            for s in (-1,1):
                for j in range(int(depth)):
                    z=-depth*.5+j+.5
                    g.box((s*(w/2+.117),base+1.5,z),(.041,2.876,.955),'wood' if j%2 else '#98704a',0)
                for y in (.276,2.84):
                    g.box((s*(w/2+.131),base+y,0),(.12,.14,depth),style,.014)
                for j in range(2 if w==4 else 4):
                    z=depth*.5-1.29-2.423*j
                    g.box((s*(w/2+.185),base+1.78,z),(.088,1.24,1.32),'cream',.016)
                    for dz in (-.28,.28):
                        g.box((s*(w/2+.24),base+1.784,z+dz),(.063,1.057,.503),'glass',0,material=2)
                    g.box((s*(w/2+.254),base+2.42,z),(.5,.112,1.58),style,.012)
                for z in (-depth*.5,depth*.5):
                    g.box((s*(w/2+.11),base+1.5,z),(.18,3,.172),'hair',.017)
            if d in ('tavern','stilt-house'):
                for x in (-1.88,1.88):
                    g.cylinder((x,0,depth/2+.818),(x,base+2.71,depth/2+.818),.103,'hair',sides=8)
                g.part='front-wall'
                g.box((0,base+2.719,depth/2+.641),(4.357,.118,1.228),style)
                g.part='body'
            if d=='tavern':
                g.part='roof';g.box((-.89,4.389,-.86),(.686,1.824,.692),'stone')
                g.box((-.89,5.252,-.86),(.84,.186,.87),'ink')
                g.part='body'
            if d=='tavern':g.beam((w/2,2.8,2),(w/2+1,2.8,2),.08,'ink');g.box((w/2+.7,2.3,2),(.6,.6,.07),'cream')
            if d=='warehouse':
                for x in (-w*.38,w*.38):g.box((x,1.4,depth*.5+.14),(.14,2.8,.14),'ink')
                g.beam((-w*.4,2.9,depth*.5+.2),(w*.4,2.9,depth*.5+.2),.12,'steel')
                g.box((0,2.5,depth*.5+.25),(2,.35,.15),'cream')
            if d=='shipyard':
                g.beam((-w*.45,3.5,depth*.2),(-w*.45,5.5,depth*.2),.18,'bark')
                g.beam((-w*.45,5.5,depth*.2),(-w*.45,5.5,depth*.7),.16,'bark')
                g.beam((-w*.45,5.5,depth*.7),(-w*.45,2.7,depth*.7),.025,'steel')
                for z in (-3,-1,1,3):g.box((w*.5+.7,.6,z),(1.3,1.2,.15),'bark')
            if d=='naval-quarters':
                g.part='roof';g.box((0,4.09,-2),(3,.641,3),'navy');g.part='body'
                for x in (-w*.35,w*.35):
                    g.box((x,1.8,depth*.5+.15),(1.1,1.5,.1),'window');g.box((x,2.7,depth*.5+.25),(1.5,.16,.4),'ivory')
                g.cylinder((w*.5+.5,0,depth*.5),(w*.5+.5,5,depth*.5),.045,'steel')
                g.add([(w*.5+.5,5,depth*.5),(w*.5+1.7,4.8,depth*.5),(w*.5+.5,4.2,depth*.5)],[(0,1,2)],'navy')
            if base:
                for i in range(6):g.box((0,(i+1)*.15,depth*.5+1.8-i*.3),(1.4,(i+1)*.3,.3),'wood',0)
            g.socket('entrance',(0,base,depth/2+.25));g.socket('interior',(0,base+.2,0))
        return g,None,None
    if d in ('floor','flat-roof','pier','pier-corner','pier-cross','pitched-roof'):
        if d=='pitched-roof':
            roof(2,2,0)
            g.part='roof'
            for j in range(-5,6):g.box((0,1.52-abs(j)*.3,j*.2),(2,.062,.047),'bark',0)
            g.part='body'
        else:
            for i in range(10):g.box((0,.06,-.9+i*.2),(1.1 if d=='pier-cross' else 2,.12,.19),'wood',.008)
            if d=='flat-roof':
                g.part='roof'
                g.box((0,.16,0),(2.15,.1,2.15),'bark',0)
                for j in range(9):
                    g.box(((j-4)*.233,.218,0),(.227,.056,2.11),'red' if j%3 else '#b54736',.009)
                for z in (-1.023,1.023):g.box((0,.231,z),(2.16,.093,.092),'wood',.008)
                g.part='body'
            if d=='pier-corner':
                for i in range(5):g.box((1.5,.06,-.9+i*.2),(1,.12,.19),'wood',.008)
            if d=='pier-cross':
                for i in range(5):g.box((0,.075,-.4+i*.2),(3.1,.12,.19),'wood',.008)
            if d.startswith('pier'):
                for s in (-1,1):
                    x=s*(.45 if d=='pier-cross' else .87)
                    g.box((x,-.06,0),(.14,.125,2),'hair',0)
                    for z in (-.715,.715):
                        g.cylinder((x,-.94,z),(x,.215,z),.106,'bark',sides=9)
                        g.ring((x,.161,z),.108,.019,'cream',segments=9)
                        g.cylinder((x,.21,z),(x,.235,z),.087,'sand',sides=8)
                if d!='pier':
                    x=1.471 if d=='pier-corner' else 0
                    g.box((x,-.019,-.47 if x else 0),(1 if x else 3.08,.105,.174),'hair',0)
        g.connections=[dict(id='north',position=[0,0,1]),dict(id='south',position=[0,0,-1])]
        if d=='pier-corner':g.connections=[dict(id='south',position=[0,0,-1]),dict(id='east',position=[2,0,-.5])]
        if d=='pier-cross':g.connections.extend([dict(id='east',position=[1.55,0,0]),dict(id='west',position=[-1.55,0,0])])
    elif d in ('wall','window-wall','doorway'):
        if d=='wall':g.box((0,1.5,0),(2,3,.15),'wood')
        else:
            for side in (-1,1):g.box((side*.8,1.5,0),(.4,3,.15),'wood')
            g.box((0,2.8,0),(1.2,.4,.15),'wood')
            if d=='window-wall':g.box((0,.55,0),(1.2,1.1,.15),'wood');g.box((0,1.9,0),(1.2,1.4,.04),'glass',material=2)
        for s in (-1,1):
            g.box((s*.924,1.5,.067),(.13,3,.106),'bark',0)
            if d=='window-wall':
                g.box((s*.29,1.866,.07),(.047,1.52,.087),'cream',0)
                g.box((0,1.14,.095),(1.42,.09,.19),'bark',0)
            if d=='doorway':g.box((s*.658,1.285,.075),(.11,2.57,.14),'hair',0)
        g.box((0,2.787,.085),(2,.16,.126),'bark',0)
        if d=='wall':
            for j in range(7):g.box((0,.224+.387*j,.079),(1.93,.019,.016),'bark',0)
            g.beam((-.894,.15,.13),(.891,2.68,.13),.128,'bark',bevel=0)
    elif d=='door':
        g.moving_part('door',(-.6,0,0),'hinge');g.box((0,1.2,0),(1.2,2.4,.12),'wood')
        for x in range(-2,3):g.box((x*.2,1.2,.062),(.017,2.38,.009),'bark',0)
        for y in (.319,2.08):
            g.box((0,y,.09),(1.2,.156,.073),'hair')
            for x in (-.49,.49):g.cylinder((x,y,.11),(x,y,.147),.041,'yellow',sides=6)
        g.ring((.416,1.16,.104),.098,.023,'yellow','Z',10)
    elif d in ('stairs','ramp'):
        if d=='ramp':
            g.prism([(0,-1),(3,1),(0,1)],2,'wood')
            for j in range(12):g.box((0,(j+.53)*.25,-.89+j/6),(2,.055,.049),'bark',0)
        else:
            for i in range(12):
                y=(i+1)*.25;z=-1+(i+.5)/6
                g.box((0,y-.041,z),(2,.082,.181),'wood',.009)
                g.box((0,y-.16,z+.047),(1.84,.216,.062),'bark',0)
            for s in (-1,1):
                g.beam((s*.841,.047,-1),(s*.841,2.91,.934),.149,'bark',bevel=0)
    elif 'railing' in d:
        for x in (-.9,0,.9):g.box((x,.5,0),(.1,1,.1),'wood')
        g.box((0,1,0),(2,.12,.12),'wood')
        g.box((0,.384,0),(2,.084,.085),'bark',0)
        if d=='railing-corner':
            for z in (.9,1.757):g.box((.9,.5,z),(.112,1,.112),'wood',0)
            for y in (.384,1):g.box((.9,y,.9),(.12,.12,1.8),'wood')
    elif d=='mooring-post':
        g.cylinder((0,0,0),(0,1.1,0),.2,'bark',sides=10)
        g.cylinder((0,1.094,0),(0,1.123,0),.174,'sand',sides=10)
        for y in (.212,1.014):g.ring((0,y,0),.197,.031,'steel',segments=10)
        for j in range(4):g.ring((0,.601+j*.066,0),.216,.036,'cream',segments=12)
        g.cylinder((-.346,.473,0),(.346,.473,0),.055,'ink',sides=8)
    elif d=='dock-ladder':
        for x in (-.35,.35):g.box((x,1.5,0),(.08,3,.08),'wood')
        for i in range(8):g.box((0,i*.4,0),(.7,.08,.08),'wood')
    return g,None,None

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
