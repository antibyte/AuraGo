"""Port buildings and modular harbour pieces (MIT)."""
from math import sin, cos, tau
from mathutils import Matrix
from geometry import Mesh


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
