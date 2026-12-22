"""Fish and sea animals with their rigs and poses (MIT)."""
from math import sin, cos, pi, tau
from mathutils import Vector, Matrix
from geometry import Mesh


def fish(entry):
    g=Mesh(entry['id']);d=entry['design'];shark='shark' in d or d=='hammerhead'
    length=3 if shark else 2.3 if d=='dolphin' else 1.4 if d=='tuna' else .32 if d=='schooling-fish' else .55
    bones=[('body',(0,0,-length*.1),(0,0,length*.32),None),('tail',(0,0,-length*.1),(0,0,-length*.4),'body'),('fluke',(0,0,-length*.4),(0,0,-length*.64),'tail')]
    g.bone='body';paint='steel' if shark or d=='schooling-fish' else 'blue' if d in ('tuna','dolphin') else 'orange'
    slender=d in ('dolphin','tuna','schooling-fish')
    width=.115 if slender else .13 if shark else .13
    height=.125 if slender else .14 if shark else .24
    # Close each cross section around the spine. Blend the last stations
    # onto the tail so the fluke can sweep without opening a seam.
    from geometry import color
    from forms import vane
    paint={'dolphin':'#568ea7','tuna':'#235677','reef-fish':'#f28234','schooling-fish':'#67b7b2',
           'hammerhead':'#537289','reef-shark':'#486479'}[d]
    l=length
    sections=[(-.465,.12),(-.39,.24),(-.29,.49),(-.215,.71),(-.17,.81),(-.09,.94),
              (0,1),(.055,1),(.108,.994),(.19,.966),(.245,.895),(.31,.77),(.37,.58),(.43,.32),(.46,.052)]
    if d=='dolphin':sections[-3:]=[(.372,.63),(.421,.35),(.437,.19)]
    verts=[];weights=[]
    for z,r in sections:
        for j in range(12):
            a=j*tau/12
            verts.append((l*width*r*cos(a),l*height*r*sin(a),l*z))
            w=max(0,min(1,(-z-.09)/.25))
            weights.append({k:v for k,v in [('body',1-w),('tail',w)] if v>0})
    faces=[];colors=[]
    for i in range(len(sections)-1):
        for j in range(12):
            a=12*i+j;b=12*i+(j+1)%12
            faces.append((a,b,b+12,a+12))
            c='ivory' if 7<=j<=10 else 'silver' if j in (6,11) and d!='reef-fish' else paint
            if d=='reef-fish':c='cream' if i in (3,6,9) else 'ink' if i in (4,7,10) else paint
            if d=='schooling-fish' and j in (0,5):c='yellow'
            colors.append(color(c))
    faces.extend((tuple(reversed(range(12))),tuple(range(len(verts)-12,len(verts)))))
    g.add(verts,faces,paint,weights=weights)
    g.parts['body']['colors'][:len(colors)]=colors
    if d=='dolphin':
        g.ellipsoid((0,-l*.025,l*.445),(l*.048,l*.029,l*.111),paint,10,5)
    if d=='hammerhead':
        g.ellipsoid((0,.025,l*.37),(l*.32,l*.057,l*.083),paint,14,6)
    for s in (-1,1):
        eye=Vector((s*.301,.025,.386) if d=='hammerhead' else (s*width*.73,.029,.314))*l
        r=l*(.036 if d in ('reef-fish','schooling-fish') else .018)
        g.ellipsoid(eye,(r,)*3,'#151921',8,5)
        g.ellipsoid(eye+Vector((s*.62,.58,.38))*r,(r*.32,)*3,'white',5,3)
        if shark:
            for z in (.087,.124,.16):
                g.cylinder((s*l*.124,0,z*l),(s*l*.113,l*.054,(z-.02)*l),l*.005,'ink',sides=5)
        wing=.32 if shark or d=='dolphin' else .2
        vane(g,[Vector(p)*l for p in [(s*.07,-.025,.105),(s*.166,-.068,.042),(s*wing,-.114,-.106)]],
             Vector((0,0,1)),[l*.079,l*.058,l*.006],'yellow' if d=='tuna' else paint)
        if d=='tuna':
            for j in range(5):
                z=-.21-j*.045;y=s*(.088-j*.014)
                g.add([(0,y*l,z*l),(0,(y+.03*s)*l,(z-.033)*l),(0,(y-.02*s)*l,(z-.049)*l)],[(0,1,2)],'yellow')
    fin=.267 if shark else .225 if d=='dolphin' else .2 if d=='tuna' else .31 if d=='reef-fish' else .16
    g.add([(0,y*l,z*l) for y,z in [(height*.65,.05),(fin*.82,-.036),(fin,-.13),
           (fin*.61,-.102),(height*.59,-.234)]],[(0,1,3,4),(1,2,3)],paint)
    g.bone='fluke'
    for s in (-1,1):
        tip=.267 if shark or d=='dolphin' else .179
        flap=[(0,-.415),(.54*tip,-.506),(tip,-.638),(.48*tip,-.574),(0,-.542)]
        g.add([(l*s*y,0,l*z) if d=='dolphin' else (0,l*s*y,l*z) for y,z in flap],[(0,1,3,4),(1,2,3)],paint)
    g.bone=None
    return g,bones,dolphin_pose if d=='dolphin' else fish_pose


def dolphin_pose(bones,action,t):
    points=fish_pose(bones,action,t)
    if action in ('death','hit'):return points
    # Mammal flukes beat vertically, unlike a fish's sideways tail stroke.
    for n,a,b,parent in bones:
        factor=0 if n=='body' else 1 if n=='tail' else 1.8
        rot=Matrix.Rotation(sin(t*tau)*(.05 if action=='idle' else .2)*factor,3,'X')
        pivot=points[parent][1] if n=='fluke' else Vector(a)
        points[n]=(pivot,pivot+rot@(Vector(b)-Vector(a)))
    return points

def fish_pose(bones,action,t):
    points={n:(Vector(a),Vector(b)) for n,a,b,p in bones}
    amp=.12 if action=='idle' else .35 if action in ('swim','turn') else .6
    for n,(a,b) in list(points.items()):
        factor=0 if n=='body' else 1 if n=='tail' else 1.8
        rot=Matrix.Rotation(sin(t*tau)*amp*factor,3,'Y')
        pivot=points['tail'][1] if n=='fluke' else a
        points[n]=(pivot,pivot+rot@(b-a))
    if action=='death':
        rot=Matrix.Rotation(pi*t,3,'Z');points={n:(rot@a,rot@b) for n,(a,b) in points.items()}
    if action=='hit':
        shift=Vector((sin(t*pi)*.1,0,0));points={n:(a+shift,b+shift) for n,(a,b) in points.items()}
    return points

def sea_animal(entry):
    d=entry['design']
    if d=='seagull':
        from animals import animal, SPECIES
        old=SPECIES['bird'];SPECIES['bird']=(.28,.42,.16,.07,.12,'white')
        _,bones,actions,pose=animal(dict(entry,design='bird'));SPECIES['bird']=old
        g=Mesh(entry['id']);g.bone='spine'
        g.ellipsoid((0,.28,0),(.15,.12,.3),'white',12,8)
        g.bone='head';g.ellipsoid((0,.36,.23),(.09,.09,.115),'white',12,7)
        g.cylinder((0,.35,.31),(0,.33,.48),.045,'yellow',.004,7)
        for s in (-1,1):g.ellipsoid((s*.077,.385,.27),(.013,)*3,'ink',8,4)
        g.bone='tail';g.add([(-.11,.27,-.16),(.11,.27,-.16),(.15,.28,-.43),(-.15,.28,-.43)],[(0,1,2,3)],'white')
        for side,s in [('L',-1),('R',1)]:
            g.bone='wing_'+side
            g.add([(s*.1,.28,.1),(s*.43,.28,.025),(s*.45,.28,-.22),(s*.11,.28,-.16)],[(0,1,2,3)],'ivory')
            g.bone='wing_tip_'+side
            g.add([(s*.4,.28,.03),(s*.87,.28,-.08),(s*.53,.28,-.28),(s*.4,.28,-.19)],[(0,1,2,3)],'white')
            g.add([(s*.72,.281,-.045),(s*.88,.281,-.08),(s*.53,.281,-.28)],[(0,1,2)],'ink')
            g.bone='back_'+side+'_lower';g.cylinder((s*.07,.13,-.04),(s*.07,.03,-.04),.014,'orange',.011,6)
            g.bone='back_'+side+'_foot';g.add([(s*.07,.025,-.06),(s*.07-.04,.018,.035),(s*.07+.04,.018,.035)],[(0,1,2)],'orange')
        g.bone=None
        return g,bones,pose,actions
    g=Mesh(entry['id']);bones=[('body',(0,0,-.1),(0,0,.4),None)]
    if d=='octopus':
        g.bone='body';g.ellipsoid((0,.28,0),(.28,.42,.3),'purple',14,9)
        for side in (-1,1):g.ellipsoid((side*.22,.2,.15),(.06,.055,.045),'cream',8,5);g.ellipsoid((side*.25,.2,.17),(.025,)*3,'ink',8,4)
        for i in range(8):
            a=i*tau/8;p=(cos(a)*.17,0,sin(a)*.17);q=(cos(a)*.6,-.15,sin(a)*.6);r=(cos(a)*1,-.08,sin(a)*1)
            name='arm'+str(i);bones.extend([(name,p,q,'body'),(name+'tip',q,r,name)])
            g.bone=name
            mid=(cos(a+.14)*.37,-.128,sin(a+.14)*.37)
            g.cylinder(p,mid,.096,'purple',.076,8);g.cylinder(mid,q,.076,'purple',.051,8)
            g.bone=name+'tip'
            m=(cos(a-.09)*.842,-.144,sin(a-.09)*.842)
            g.cylinder(q,m,.051,'pink',.028,7)
            g.cylinder(m,r,.028,'pink',.013,7)
            g.cylinder(r,(cos(a+.108)*.976,.021,sin(a+.108)*.976),.013,'pink',.006,6)
            for j in range(3):
                v=Vector(q).lerp(Vector(m),j/3);g.ellipsoid((v.x,v.y-.035,v.z),(.028,.015,.028),'cream',6,4)
    elif d=='ray':
        g.bone='body';g.ellipsoid((0,0,0),(.33,.08,.6),'navy',12,6)
        for s in (-1,1):
            name='wing'+str(s);bones.append((name,(s*.2,0,0),(s*1.1,0,-.15),'body'));g.bone=name
            from forms import vane
            vane(g,[(s*.1,0,0),(s*.45,.041,0),(s*.91,0,-.02),(s*1.17,-.135,-.114)],
                 Vector((0,0,1)),[.52,.411,.182,.018],'#285477',.105)
            for i in range(7):
                x=.36+i*.085
                g.ellipsoid((s*x,.084-.098*(x-.36),.065*sin(i*2)),(.03,.012,.038),'cyan',6,4)
            g.bone='body'
            g.ellipsoid((s*.169,.061,.347),(.042,.03,.044),'ink',8,5)
            g.cylinder((s*.15,0,.45),(s*.24,.046,.68),.076,'navy',.02,7)
        g.bone='body';g.cylinder((0,0,-.4),(0,0,-1.6),.045,'ink',.005,sides=7)
    else:
        g.bone='body';g.ellipsoid((0,.05,0),(.4,.23,.58),'leaf_dark',14,8);g.ellipsoid((0,-.055,0),(.38,.09,.55),'sand',12,6)
        for i in range(6):
            a=i*tau/6;g.ellipsoid((cos(a)*.234,.186,sin(a)*.319),(.144,.063,.17),'leaf' if i%2 else 'green',6,4)
        g.ellipsoid((0,.25,0),(.173,.061,.231),'#a4b456',6,4)
        g.ellipsoid((0,0,.65),(.14,.12,.22),'green',12,6)
        for s in (-1,1):
            g.ellipsoid((s*.1,.045,.76),(.025,)*3,'ink',8,4)
            for front in (True,False):
                name=('front' if front else 'rear')+str(s);z=.3 if front else -.36
                bones.append((name,(s*.25,0,z),(s*.7,0,z-.18),'body'));g.bone=name
                g.ellipsoid((s*.5,0,z-.06),(.31,.035,.13),'green',10,5)
    g.bone=None
    return g,bones,sea_pose,['idle','swim','turn','hit','death']

def sea_pose(bones,action,t):
    points={n:(Vector(a),Vector(b)) for n,a,b,p in bones}
    if action=='death':
        rot=Matrix.Rotation(pi*t,3,'Z');return {n:(rot@a,rot@b) for n,(a,b) in points.items()}
    for index,(n,a,b,parent) in enumerate(bones):
        if n=='body':continue
        p,q=points[n];angle=sin(t*tau+index*.55)*(.06 if action=='idle' else .32)
        rot=Matrix.Rotation(angle,3,'Z')
        pivot=points[parent][1] if n.endswith('tip') else p
        points[n]=(pivot,pivot+rot@(q-p))
    return points
