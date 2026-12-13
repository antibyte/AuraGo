"""Original 2 m architecture kit. Openings and stairs remain traversable."""
from math import pi
from mathutils import Vector
from geometry import Mesh


def solid(g,at,size,paint='ivory',bevel=.02):
    g.box(at,size,paint,bevel)
    g.colliders.append(dict(type='box',center=list(at),size=list(size)))


def connection(g,name,at,normal,width=2):
    g.socket(name,at)
    g.connections.append(dict(id=name,position=list(at),normal=list(normal),width=width))


def panel(g,at,width=2,height=3,opening=None,paint='ivory',axis='X'):
    x,y,z=at
    def block(dx,dy,w,h,color):
        center=(x+dx,y+dy,z) if axis=='X' else (x,y+dy,z+dx)
        size=(w,h,.18) if axis=='X' else (.18,h,w)
        solid(g,center,size,color,.015)
    if opening:
        ow=min(1.2,width-.4);bottom=0 if opening=='door' else .95
        top=2.4 if opening=='door' else 2.35
        block(-(width+ow)/4,height/2,(width-ow)/2,height,paint)
        block((width+ow)/4,height/2,(width-ow)/2,height,paint)
        block(0,(top+height)/2,ow,height-top,paint)
        if bottom:block(0,bottom/2,ow,bottom,paint)
        if opening=='window':frame(g,(x,y+1.65,z),ow,1.4,axis)
    else:block(0,height/2,width,height,paint)
    # Proud trim avoids coplanar faces on both sides of each wall.
    for trim_y,c in ((.08,'stone'),(height-.08,'white')):
        if opening=='door' and trim_y==.08:continue
        g.box((x,y+trim_y,z),(width,.12,.194) if axis=='X' else (.194,.12,width),c,0)


def frame(g,at,w,h,axis='X'):
    x,y,z=at
    def b(dx,dy,sx,sy,paint):
        g.box((x+dx,y+dy,z) if axis=='X' else (x,y+dy,z+dx),
              (sx,sy,.23) if axis=='X' else (.23,sy,sx),paint,.01)
    for s in (-1,1):
        b(s*(w/2-.045),0,.09,h,'white')
        b(0,s*(h/2-.04),w,.08,'white')
    if g.id!='architecture-apartment':b(0,0,.035,h,'steel')
    g.box(at,(w-.15,h-.13,.012) if axis=='X' else (.012,h-.13,w-.15),'window',.002,material=2)


def railing(g,a,b,h=1):
    a,b=Vector(a),Vector(b);count=max(1,round((b-a).length/.5))
    for i in range(count+1):
        p=a+(b-a)*i/count
        g.beam(p,p+Vector((0,h,0)),.045,'steel')
    for y in (.12,h):g.beam(a+Vector((0,y,0)),b+Vector((0,y,0)),.06,'steel')


def door(g,at=(0,0,0),sliding=False,scifi=False,w=1.2,h=2.4):
    x,y,z=at
    for s in (-1,1):g.box((x+s*(w/2+.055),y+h/2,z),(.11,h+.1,.26),'steel',.025)
    g.box((x,y+h+.04,z),(w+.22,.12,.26),'steel',.02)
    g.moving_part('door',(x if sliding else x-w/2,y,z),'slide' if sliding else 'hinge',(1,0,0) if sliding else (0,1,0))
    g.box((x,y+h/2,z),(w-.035,h-.025,.09),'navy' if scifi else 'teal' if sliding else 'wood',.022)
    g.box((x,y+h*.64,z+.053),(w*.62,h*.4,.015),'glass',.015,material=2)
    g.box((x+w*.33,y+h*.44,z+.087),(.07,.2,.07),'silver',.015,material=1)
    if scifi:
        for s in (-1,1):g.box((x+s*w*.34,y+h*.27,z+.057),(.035,.6,.015),'cyan',.007,material=3)
        for i in range(4):g.box((x,y+.24+i*.118,z+.056),(w*.466,.052,.029),'steel',0)
    elif sliding:
        g.box((x,y+.21,z+.051),(w,.158,.037),'steel',0)
        g.box((x,y+h-.164,z+.051),(w,.158,.037),'steel',0)
    else:
        for j in range(3):g.box((x+(j-1)*.297,y+.591,z+.054),(.235,.751,.047),'bark',.006)
    g.part='body';g.socket('doorway',(x,y,z))


def roof(g,w,d,y,paint='red',flat=False):
    if flat:
        solid(g,(0,y+.1,0),(w+.25,.2,d+.25),'stone')
        for s in (-1,1):
            g.box((s*w/2,y+.24,0),(.16,.28,d),'ivory')
            g.box((0,y+.24,s*d/2),(w,.28,.16),'ivory')
    else:
        rise=min(2,d*.28)
        for s in (-1,1):
            a=Vector((0,y+rise,0));b=Vector((0,y,s*d/2))
            rot=(b-a).to_track_quat('Z','Y').to_matrix()
            g.box((a+b)/2,(w+.3,.14,(b-a).length+.22),paint,.015,rot)
            for j in range(1,7):
                p=a+(b-a)*j/7+Vector((0,.079,0))
                g.box(p,(w+.31,.051,.041),'#843f36' if paint=='red' else 'hair',0,rot)
        g.beam((-w/2-.15,y+rise+.07,0),(w/2+.15,y+rise+.07,0),.15,paint)
        for s in (-1,1):
            g.add([(s*w/2,y,-d/2),(s*w/2,y,d/2),(s*w/2,y+rise,0)],[(0,1,2)],'ivory')


def staircase(g,x,z,base):
    for j in range(15):
        solid(g,(x,base+(j+1)*.1,z+j*.27),(2,(j+1)*.2,.27),'stone',.008)
        g.box((x,base+(j+1)*.2+.012,z-.1+j*.27),(1.95,.02,.06),'yellow',.003)
    for side in (-.94,.94):railing(g,(x+side,base+.2,z-.13),(x+side,base+3,z+3.9))


def facade(g,n,w,d,floors,level,door_x):
    """Keep the original walkable floor plan, including the clear entrance."""
    z=d/2+.116
    trim={'house':'teal','townhouse':'navy','shop':'red','office':'navy',
          'apartment':'#936249','outpost':'steel','barn':'ivory','garage':'blue',
          'warehouse':'orange','hangar':'yellow','workshop':'red'}[n]
    top=level*floors+.2
    for s in (-1,1):
        x=s*(w/2-.055)
        g.box((x,top/2,z),(.174,top,.18),trim,0)
        g.box((s*w/2,top/2,-d/2),(.256,top,.27),trim,0)
        g.box((s*w/2,top-.116,0),(.32,.147,d+.16),trim,0)
        g.box((0,top-.116,s*z),(w,.152,.084),trim,0)
    if n=='apartment':
        for j in range(1,floors):
            g.box((0,j*3+.108,z),(w,.168,.135),trim,0)
            for x in (-2,2):
                g.box((x,j*3+.267,z+.434),(1.83,.148,.95),'stone',0)
                g.box((x,j*3+.73,z+.855),(1.8,.756,.083),trim,0)
    elif n in ('office','outpost','shop'):
        for j in range(int(w/2)+1):
            g.box((-w/2+2*j,top/2,z),(.117,top,.146),trim,0)
        for i in range(3):
            x=-w*.33+i*1.142
            g.box((x,top+.386,-1.23),(.94,.556,1.56),'silver',.018)
            for j in range(5):g.box((x,top+.678,-1.743+j*.25),(.7,.036,.128),'ink',0)
    if n in ('warehouse','garage','workshop','barn','hangar'):
        g.part='loading_door'
        width=sum(2 for k in range(int(w/2)) if abs(-w/2+1+k*2)<w*.32)
        if n=='barn':
            for s in (-1,1):
                g.beam((0,.34,z+.028),(s*(width/2-.13),2.193,z+.028),.132,'ivory',bevel=0)
                g.box((s*.06,1.28,z+.029),(.073,2.1,.066),'ivory',0)
        elif n in ('garage','hangar','workshop'):
            for k in range(width):
                g.box((-width/2+.5+k,level*.48,z),(.857,.336,.037),'glass',0,material=2)
        for x in (-width*.476,width*.476):g.box((x,level*.412,z),(.088,level*.686,.051),trim,0)
        g.part='body'
        for s in (-1,1):
            for i in range(int(d)-1):
                g.box((s*(w*.5+.106),level*.503,i+1-d/2),(.07,level-.143,.095),trim,0)
            g.box((s*width*.321,level-.205,z+.124),(.713,.111,.184),'cream',.01,material=3)
        if n=='hangar':
            for j in range(4):
                g.box((-w*.3+j*w*.2,7.36,0),(1.34,.49,9.3),'glass',.076,material=2)
        return
    if n!='shop':
        g.box((door_x,2.684,z+.244),(2.14,.127,.879),trim,0)
        g.box((door_x,.135,z+.198),(1.818,.153,.603),'stone',0)
        for s in (-1,1):
            g.box((door_x+s*.696,1.399,z),(.126,2.466,.124),trim,0)
    if n in ('house','townhouse'):
        for j in range(floors):
            for x in (-2,0,2):
                if j==0 and x==door_x:continue
                y=j*3+1.24
                for s in (-1,1):g.box((x+s*.74,y+.65,z),(.243,1.43,.099),trim,0)
                g.box((x,y,z+.024),(1.47,.163,.386),'bark',.012)
                for i in range(5):
                    g.ellipsoid((x+(i-2)*.215,y+.122,z+.046),(.174,.132,.123),'leaf',6,3)
                    g.ellipsoid((x+(i-2)*.213,y+.246,z+.073),(.076,.06,.072),'red' if i%2 else 'yellow',5,3)


def architecture(entry):
    g=Mesh(entry['id']);n=entry['design']
    buildings={'house':(6,8,1),'townhouse':(6,6,2),'shop':(8,6,1),'office':(8,8,3),
               'apartment':(10,8,4),'warehouse':(12,10,1),'hangar':(16,16,1),
               'garage':(6,6,1),'workshop':(10,8,1),'barn':(10,12,1),'outpost':(8,8,1)}
    if n in buildings:
        w,d,floors=buildings[n];industrial=n in ('warehouse','hangar','garage','workshop','barn')
        level=6 if n=='hangar' else 3
        paint={'barn':'red','outpost':'navy','shop':'sand','office':'white','warehouse':'steel'}.get(n,'ivory')
        solid(g,(0,.1,0),(w,.2,d),'stone')
        for floor in range(floors):
            base=floor*3+.2
            if floor:
                # A real 2 x 4 stairwell: no solid floor crosses its opening.
                solid(g,(1,base-.1,0),(w-2,.2,d),'stone')
                if d>4:solid(g,(-w/2+1,base-.1,(d-4)/2),(2,.2,d-4),'stone')
                staircase(g,-w/2+1,-d/2+.14,base-3)
                connection(g,'level-'+str(floor),(-w/2+1,base,-d/2+4.1),(0,0,1))
            for z in (-d/2,d/2):
                for k in range(int(w/2)):
                    x=-w/2+1+k*2;front=z>0;opening='window'
                    if industrial and front and abs(x)<w*.32:continue
                    if floor==0 and front and k==int(w/4):opening='door'
                    panel(g,(x,base,z),2,level,opening,paint)
            for x in (-w/2,w/2):
                for k in range(int(d/2)):
                    panel(g,(x,base,-d/2+1+k*2),2,level,'window' if not industrial else None,paint,'Z')
        if industrial:
            opening_w=sum(2 for k in range(int(w/2)) if abs(-w/2+1+k*2)<w*.32)
            g.box((0,level-.25,d/2),(opening_w,.9,.25),'steel')
            for x in (-opening_w/2,opening_w/2):g.box((x,level/2,d/2),(.18,level,.25),'steel')
            g.moving_part('loading_door',(0,level,d/2),'lift',(0,1,0))
            for j in range(6):g.box((0,.35+j*(level-.65)/6,d/2),(opening_w-.12,(level-.7)/6,.1),paint,.01)
            g.part='body'
        roof(g,w,d,level*floors+.2,'bark' if n=='barn' else 'red',n in ('office','apartment','outpost','warehouse','shop'))
        if n in ('house','townhouse'):
            g.box((-w*.26,3*floors+1.2,-d*.18),(.65,1.6,.65),'stone')
            g.box((-w*.26,3*floors+2,-d*.18),(.8,.15,.8),'ink')
        if n=='shop':
            g.box((0,2.7,d/2+.3),(w-.4,.55,.12),'teal')
            for i in range(int(w)):g.box((-w/2+.5+i,2.35,d/2+.7),(.97,.12,1.15),'white' if i%2 else 'red',.01)
        if n=='outpost':
            for x in (-w/2,w/2):
                g.box((x,1.65,d/2),(.4,3.2,.5),'steel')
                g.box((x,2.3,d/2+.26),(.08,.9,.025),'cyan',.015,material=3)
            g.cylinder((0,3.4,-2),(0,5,-2),.07,'steel')
            g.ellipsoid((0,5,-2),(.5,.18,.5),'white',12,6)
        if n=='workshop':g.box((-3,3.8,-2),(1,1.2,1),'steel')
        entrance_x=0 if industrial else -w/2+1+int(w/4)*2
        facade(g,n,w,d,floors,level,entrance_x)
        connection(g,'entrance',(entrance_x,.2,d/2),(0,0,1),4 if industrial else 1.2)
        return g
    if n=='water-tower':
        for x in (-1.5,1.5):
            for z in (-1.5,1.5):g.beam((x,0,z),(x,6,z),.22,'steel')
        for s in (-1,1):
            g.beam((-1.5,1,s*1.5),(1.5,5,s*1.5),.12,'steel')
            g.beam((s*1.5,1,-1.5),(s*1.5,5,1.5),.12,'steel')
        g.cylinder((0,5.6,0),(0,8.5,0),2.1,'teal',sides=16)
        g.cylinder((0,8.5,0),(0,9.4,0),2.2,'steel',.2,sides=16)
        for y in (5.7,8.4):g.ring((0,y,0),2.12,.07,'steel',segments=16)
        for j in range(24):g.beam((-.28,j*.3,2.1),(.28,j*.3,2.1),.055,'silver')
        for x in (-.3,.3):g.beam((x,0,2.1),(x,7.2,2.1),.07,'steel')
        return g
    if n in ('floor','ceiling','roof-flat'):
        solid(g,(0,.1,0),(2,.2,2),'stone')
        if n=='floor':
            for j in range(9):g.box((0,.212,-.88+j*.22),(2,.024,.216),'wood' if j%3 else '#be925e',0)
        elif n=='roof-flat':
            for j in range(7):g.box((-.891+j*.297,.216,0),(.041,.045,2),'steel',0)
        else:
            for x in (-.5,.5):
                for z in (-.5,.5):g.box((x,.207,z),(.97,.014,.97),'ivory',.006)
            g.box((0,.008,0),(.64,.025,.64),'white',.003,material=3)
    elif n in ('wall','wall-window','wall-door'):panel(g,(0,0,0),opening={'wall-window':'window','wall-door':'door'}.get(n))
    elif n in ('corner-inner','corner-outer'):
        panel(g,(0,0,-.91));panel(g,(-.91,0,0),axis='Z')
        if n=='corner-outer':
            for j in range(12):g.box((-.927,.125+j*.25,-.927),(.32,.237,.32),'stone',.012)
        else:g.box((-.783,1.5,-.783),(.253,3,.253),'wood',.025)
    elif n in ('pillar','beam'):
        solid(g,(0,1.5,0) if n=='pillar' else (0,.15,0),(.3,3,.3) if n=='pillar' else (2,.3,.3),'steel')
        if n=='pillar':
            for y in (.072,2.928):g.box((0,y,0),(.44,.144,.44),'silver',.012)
            for y in (.241,2.759):g.box((0,y,0),(.365,.092,.365),'navy',.009)
        else:
            for x in (-.886,.886):g.box((x,.155,0),(.19,.317,.347),'navy')
    elif n in ('door-hinged','door-sliding','bulkhead'):door(g,sliding=n!='door-hinged',scifi=n=='bulkhead')
    elif n=='window':frame(g,(0,.7,0),1.2,1.4)
    elif n in ('stairs','ramp'):
        if n=='stairs':staircase(g,0,-1.87,0)
        else:
            g.prism([(0,-2),(0,2),(3,2)],2,'stone')
            g.colliders.append(dict(type='ramp',size=[2,3,4],center=[0,1.5,0]))
            for x in (-.94,.94):railing(g,(x,.2,-2),(x,3,2))
        connection(g,'bottom',(0,0,-2),(0,0,-1));connection(g,'top',(0,3,2),(0,0,1))
    elif n in ('railing','railing-corner','balcony'):
        railing(g,(-1,0,.9),(1,0,.9))
        if n!='railing':railing(g,(-.9,0,-1),(-.9,0,.9))
        if n=='balcony':
            solid(g,(0,.08,0),(2,.16,2),'stone');railing(g,(.9,0,-1),(.9,0,.9))
    elif n in ('roof-slope','roof-ridge','roof-gable'):
        if n=='roof-slope':
            g.prism([(0,-1),(.15,-1),(1.15,1),(1,1)],2,'red')
            for i in range(6):g.box((0,.22+i/6,-.865+i/3),(2,.043,.039),'#843f36',0)
        elif n=='roof-ridge':roof(g,2,2,0)
        else:
            g.prism([(0,-1),(0,1),(1,0)],.18,'ivory')
            for z in (-1,1):g.beam((0,0,z),(0,1,0),.143,'bark',.24,0)
    elif n.startswith('corridor') or n in ('room','airlock'):
        size=4 if n=='room' else 2
        solid(g,(0,.1,0),(size,.2,size),'stone');solid(g,(0,3.1,0),(size,.2,size))
        openings={'corridor':{'north','south'},'corridor-corner':{'north','east'},
                  'corridor-tee':{'north','east','west'},'corridor-cross':{'north','south','east','west'},
                  'room':{'south'},'airlock':{'north','south'}}[n]
        for name,at,axis,normal in [('north',(0,.2,size/2),'X',(0,0,1)),('south',(0,.2,-size/2),'X',(0,0,-1)),
                                   ('east',(size/2,.2,0),'Z',(1,0,0)),('west',(-size/2,.2,0),'Z',(-1,0,0))]:
            if name not in openings:panel(g,at,size,2.8,paint='navy' if n=='airlock' else 'ivory',axis=axis)
            else:connection(g,name,(at[0],.2,at[2]),normal,size)
        for s in (-1,1):
            for t in (-1,1):
                x,z=s*(size/2-.095),t*(size/2-.095)
                g.box((x,1.595,z),(.189,2.814,.189),'navy',.013)
                g.box((x,1.6,z+t*.1),(.068,1.269,.023),'cyan',0,material=3)
            g.box((0,3.126,s*(size*.5-.062)),(size,.169,.151),'steel',0)
            g.box((s*size*.327,.208,0),(.075,.015,size),'yellow',0)
        if n=='airlock':door(g,(0,.2,.95),True,True);g.box((.72,1.6,.93),(.22,.38,.09),'ink')
        for x in (-size*.4,size*.4):g.box((x,2.95,0),(.05,.025,size*.65),'cyan',.006,material=3)
    elif n=='ladder':
        for x in (-.35,.35):g.beam((x,0,0),(x,3,0),.075,'steel')
        for j in range(11):g.beam((-.35,.15+j*.27,.04),(.35,.15+j*.27,.04),.06,'silver')
    elif n=='lift':
        for x in (-.95,.95):g.box((x,1.5,-.95),(.13,3,.18),'steel')
        g.moving_part('platform',(0,0,0),'lift',(0,1,0));g.box((0,.12,0),(2,.24,2),'navy')
        for x in (-.94,.94):railing(g,(x,.24,-.9),(x,.24,.9))
        for s in (-1,1):
            g.box((s*.899,.134,0),(.202,.208,1.972),'steel',.022)
            for j in range(6):
                g.box((s*.88,.251,-.786+.318*j),(.144,.024,.153),'yellow',0)
            g.box((s*.93,1.249,-.757),(.161,.264,.14),'orange',.01)
            g.box((s*.93,1.254,-.678),(.109,.13,.021),'ink',0)
        g.part='body';g.socket('floor',(0,.24,0),'platform')
    else:raise ValueError(n)
    if not g.connections:
        for name,p,normal in [('north',(0,0,1),(0,0,1)),('south',(0,0,-1),(0,0,-1)),
                              ('east',(1,0,0),(1,0,0)),('west',(-1,0,0),(-1,0,0))]:connection(g,name,p,normal)
    return g
