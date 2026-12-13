"""Original maritime silhouettes in metric author coordinates (+Y up, +Z bow)."""
from math import sin, cos, pi, tau
from mathutils import Vector, Matrix
from geometry import Mesh
from characters import humanoid, human_pose, two_bone

SHIP_DIMENSIONS = {
 'rowboat':(1.6,4,0),'dinghy':(2,5,1),'cutter':(3.4,10,1),'sloop':(4,14,1),
 'schooner':(4.6,19,2),'brig':(5.4,22,2),'frigate':(7,30,3),'galleon':(8,32,3),
 'carrack':(8.5,29,3),'junk':(6,22,3),'fishing-boat':(3.4,10,1),
 'paddle-steamer':(6.5,25,0),'ocean-steamer':(8,38,0),'ironclad':(7,27,0),
}

def ship(entry):
    g=Mesh(entry['id']); d=entry['design']; w,l,masts=SHIP_DIMENSIONS[d]
    steam=d in ('paddle-steamer','ocean-steamer','ironclad'); wood='steel' if steam else 'bark'
    # Each vessel has its own sheer, freeboard and livery. Deck height,
    # crew anchors, waterline and all named moving pivots remain fixed.
    colors={
        'rowboat':('teal','cream'), 'dinghy':('blue','white'), 'cutter':('navy','yellow'),
        'sloop':('#8b352c','cream'), 'schooner':('#1c5555','ivory'), 'brig':('ink','orange'),
        'frigate':('navy','ivory'), 'galleon':('#622c24','yellow'), 'carrack':('bark','red'),
        'junk':('#6c2826','yellow'), 'fishing-boat':('teal','red'),
        'paddle-steamer':('red','white'), 'ocean-steamer':('ink','ivory'), 'ironclad':('navy','steel')}
    hull,trim=colors[d]
    draft=min(1.05,w*.215)
    stations=[(-.5,.57),(-.425,.82),(-.27,.97),(-.05,1),(.2,.96),(.34,.79),(.446,.42),(.5,.028)]
    for (z0,a),(z1,b) in zip(stations,stations[1:]):
        g.add([(x*w*r,.577,z*l) for x,r,z in [(-.5,a,z0),(.5,a,z0),(.5,b,z1),(-.5,b,z1)]],
              [(0,1,2,3)],'wood' if not steam else 'steel')
        for side in (-1,1):
            def profile(z,r):
                sheer=(abs(z)*2)**4*min(w*.105,.61)
                return [(side*w*r*k,h,z*l) for k,h in [
                    (.003,-draft),(.32,-draft*.62),(.44,-.055),(.485,.27),(.495,.378),
                    (.5,.61+sheer),(.472,.61+sheer),(.472,.57)]]
            p,q=profile(z0,a),profile(z1,b)
            for k,c in enumerate(('hair','bark' if not steam else 'red',hull,trim,hull,trim,hull)):
                g.add([p[k],q[k],q[k+1],p[k+1]],[(0,1,2,3)],c)
            for t in (0,.5):
                x,y,z=Vector(p[5]).lerp(Vector(q[5]),t)
                g.cylinder((x,y-.06,z),(x,y+.196,z),.035,'bark' if not steam else 'ivory',sides=5)
            g.beam(Vector(p[5])+Vector((0,.19,0)),Vector(q[5])+Vector((0,.19,0)),.066,trim,bevel=0)
            if z0==-.5 or z1==.5:
                end=p if z0==-.5 else q
                for j in range(5):
                    u,v=end[j:j+2]
                    g.add([u,v,(0,v[1],v[2]),(0,u[1],u[2])],[(0,1,2,3)],trim if j==3 else hull)
        for t in (.15,.45,.75):
            g.box((0,.581,(z0+(z1-z0)*t)*l),(w*(a+(b-a)*t)*.93,.008,.019),'soil',0)
    g.box((0,-draft*.51,0),(.058,draft*.995,l),'hair',0)
    g.colliders.append(dict(type='box',center=[0,.48,0],size=[w*.76,.2,l*.7]))
    g.moving_part('rudder',(0,-.3,-l*.47),'rotate',(0,1,0))
    g.box((0,-.52,-l*.52),(.12,.9,l*.12),'steel' if steam else 'bark')
    g.part='body'
    g.socket('bow',(0,.3,l*.5));g.socket('stern',(0,0,-l*.5));g.socket('wake',(0,-.04,-l*.53))
    g.socket('helm',(0,.65,-l*.31));g.socket('crew-port',(-w*.25,.65,-l*.1));g.socket('crew-starboard',(w*.25,.65,-l*.1))
    for index in range(masts):
        z=(index-(masts-1)/2)*l*.26
        h=w*(1.8 if d=='junk' else 2.3)*(1.12 if index==1 else .91 if index==2 else 1)
        g.cylinder((0,.55,z),(0,h,z),.115,'bark',.04)
        g.cylinder((0,h*.69,z),(0,h*.705,z),w*.087,hull,w*.109,10)
        g.moving_part('sail-'+str(index),(0,h*.72,z),'sway',(0,0,1))
        tiers=3 if d in ('frigate','galleon','carrack','junk') else 2 if l>12 else 1
        bottom=max(1.09,h*(.235 if l>14 else .32))
        for tier in range(tiers):
            y=bottom+(h*.899-bottom)*tier/tiers
            height=(h*.899-bottom)/tiers
            reach=w*(.59-.095*tier)
            cloth='red' if d=='junk' else 'ivory' if d in ('frigate','sloop','schooner') else 'cream'
            if d=='fishing-boat':cloth='orange'
            g.beam((-reach*1.1,y+height,z),(reach*1.1,y+height,z),.069,'bark',bevel=0)
            def panel(u,v):
                bulge=cos(u*pi*.5)*(.17+.37*sin(v*pi))*reach
                tilt=.19*u if d=='junk' else -.063*u*u
                return (u*reach*(1-.12*v),y+height*(v+tilt),z+bulge)
            for j in range(8):
                for k in range(4):
                    c=hull if d=='cutter' and j%2 else trim if d=='junk' and k==0 else cloth
                    if d in ('galleon','carrack') and tier==0 and (j in (3,4) or k==2 and j in range(2,6)):
                        c='#ae342a'
                    p=[panel(-1+(j+x)/4,(k+v)/4) for x,v in ((0,0),(1,0),(1,1),(0,1))]
                    g.add(p,[(0,1,2,3)],c)
                    if k==0 or k==3:g.beam(p[0 if k==0 else 3],p[1 if k==0 else 2],.04,'bark',bevel=0)
        g.part='body'
        for side in (-1,1):
            for dz in (-.086,.075):
                g.beam((side*w*.43,.68,z+l*dz),(0,h*.94,z),.033,'hair',bevel=0)
        if index:
            g.beam((0,h*.94,z),(0,w*(1.8 if d=='junk' else 2.3)*.89,z-.26*l),.033,'soil',bevel=0)
    if d=='rowboat':
        for z in (-l*.24,0,l*.24):g.box((0,.64,z),(w*.87,.08,.3),'wood')
        for side in (-1,1):
            g.moving_part('oar-'+str(side),(side*w*.43,.7,0),'rotate',(0,1,0))
            g.beam((side*.4,.7,0),(side*2.1,.55,-.65),.075,'wood');g.box((side*2.1,.55,-.65),(.48,.07,.2),'wood')
        g.part='body'
    if steam:
        decks=3 if d=='ocean-steamer' else 2 if d=='paddle-steamer' else 1
        for level in range(decks):
            y=.58+level*1.04
            length=l*(.36-.064*level)
            width=w*(.68-.108*level)
            z=-l*.2
            g.box((0,y+.51,z),(width,1.02,length),'steel' if d=='ironclad' else 'ivory',.086)
            g.box((0,y+1,z),(width+.41,.135,length+.29),trim if d=='ironclad' else hull,.03)
            for side in (-1,1):
                for j in range(9):
                    g.box((side*width*.5,y+.636,z+(j-4)*length*.102),(.035,.41,length*.075),'glass',0,material=2)
                for x in (-.32,-.16,0,.16,.32):
                    g.box((x*width,y+.655,z+side*length*.5),(width*.126,.42,.04),'glass',0,material=2)
        for x in (-w*.29,w*.29):
            g.ellipsoid((x,1.07,l*.19),(.43,.38,1.92),'orange' if decks==3 else 'ink',10,5)
        g.cylinder((0,.59,l*.32),(0,w*.71,l*.32),.077,'bark',.042,8)
        g.beam((0,w*.71,l*.32),(0,.86,l*.49),.04,'ink',bevel=0)
        for z in ([0,l*.16] if d=='ocean-steamer' else [l*.12]):
            g.cylinder((0,.54,z),(0,3.7,z),w*.094,'ink' if decks==1 else 'orange')
            for y in (1.3,2.9,3.47):g.cylinder((0,y,z),(0,y+.19,z),w*.104,'ink')
            g.socket('smoke-'+str(z),(0,3.7,z))
        if d=='paddle-steamer':
            for side in (-1,1):
                g.moving_part('paddle-'+str(side),(side*w*.55,.3,0),'rotate',(1,0,0))
                for k in range(10):
                    a=k*tau/10;g.box((side*w*.55,.3+sin(a)*1.35,cos(a)*1.35),(.65,.18,.55),'wood',rotation=Matrix.Rotation(a,3,'X'))
                    g.beam((side*w*.59,.3,0),(side*w*.59,.3+sin(a)*1.35,cos(a)*1.35),.099,'ivory',bevel=0)
                g.ring((side*w*.59,.3,0),1.35,.1,'red','X')
            g.part='body'
        else:
            g.moving_part('propeller',(0,-.6,-l*.52),'rotate',(0,0,1))
            for k in range(3):
                a=k*tau/3;g.box((sin(a)*.36,-.6+cos(a)*.36,-l*.52),(.25,.75,.12),'yellow',rotation=Matrix.Rotation(-a,3,'Z'))
            g.part='body'
    if d=='fishing-boat':
        g.box((0,1,-l*.3),(w*.65,.8,l*.23),'ivory');g.box((0,1.46,-l*.3),(w*.78,.15,l*.27),'teal')
        for s in (-1,1):g.beam((s*w*.35,.7,0),(s*w*.8,2.3,0),.07,'wood');g.beam((s*w*.8,2.3,0),(s*w*.8,.9,l*.2),.028,'cream')
    if d in ('cutter','sloop','schooner'):
        g.beam((0,.7,l*.38),(0,1.1,l*.65),.07,'bark')
        g.add([(0,1.1,l*.65),(0,w*1.7,l*.06),(0,1.1,l*.1)],[(0,1,2)],'ivory')
    if d=='galleon':
        g.box((0,2.88,-l*.33),(w*.724,1.53,l*.21),hull)
        for s in (-1,1):
            for j in range(6):
                g.box((s*w*.366,2.86,(-.409+.031*j)*l),(.086,.89,.67),'window',.025)
                g.box((s*w*.38,2.86,(-.424+.031*j)*l),(.14,1.53,.1),'yellow',0)
        g.box((0,3.7,-l*.33),(w*.85,.18,l*.25),'yellow')
    if d=='carrack':
        g.box((0,1.15,l*.27),(w*.54,1.1,l*.18),'bark');g.box((0,1.75,l*.27),(w*.6,.12,l*.18),'wood')
        g.box((0,2.9,-l*.33),(w*.65,1.65,l*.2),'wood')
    if d in ('galleon','carrack','frigate','brig','junk'):
        g.box((0,1.3,-l*.33),(w*.72,1.4,l*.24),'bark')
        g.box((0,2.05,-l*.33),(w*.82,.15,l*.26),'wood')
        for x in (-.27,0,.27):g.box((x*w,1.42,-l*.455),(.7,.45,.06),'window')
        for s in (-1,1):
            for j in range(6):
                g.box((s*w*.364,1.34,(-.425+.037*j)*l),(.1,.62,.47),'window',.01)
            g.box((s*w*.378,1.94,-l*.33),(.12,.14,l*.25),trim,.01)
        g.beam((0,.64,l*.31),(0,2.4,l*.62),.146,'bark',bevel=0)
        g.beam((0,2.4,l*.62),(0,w*1.72,l*.26),.046,'hair',bevel=0)
    if l>10:
        for side in (-1,1):
            for i in range(2 if l<24 else 4):
                z=(i-1.5)*l*.12
                g.moving_part('gun-'+str(side)+'-'+str(i),(side*w*.35,.9,z),'recoil',(1,0,0))
                g.cylinder((side*w*.25,.95,z),(side*w*.57,.95,z),.16,'ink',.12,material=1)
                g.socket('muzzle-'+str(side)+'-'+str(i),(side*w*.58,.95,z),g.part)
                g.part='body'
    g.moving_part('hatch',(w*.12,.65,-l*.13),'hinge',(1,0,0));g.box((w*.12,.66,-l*.08),(w*.24,.12,l*.1),'bark');g.part='body'
    flag_y=w*(1.8 if d=='junk' else 2.3) if masts else 4.5 if steam else 1.8
    flag_z=-(masts-1)/2*l*.26 if masts else -l*.32
    if not masts:g.cylinder((0,.6,flag_z),(0,flag_y,flag_z),.055,'steel' if steam else 'bark',.035)
    g.moving_part('flag',(0,flag_y,flag_z),'sway',(0,1,0))
    g.add([(0,flag_y,flag_z),(.7,flag_y-.1,flag_z+.1),(.65,flag_y-.5,flag_z),(0,flag_y-.4,flag_z)],[(0,1,2,3)],'navy')
    # Damage is explicit geometry revealed by the damaged/repair clips. It
    # does not change collision or health; those remain game rules.
    g.moving_part('damage',(0,0,0),'damage')
    for side in (-1,1):
        for z in (-l*.2,l*.15):
            x=side*w*.498
            g.add([(x,.49,z-l*.035),(x,.1,z-l*.02),(x,.24,z+l*.015),(x,-.3,z+l*.035),(x,.46,z+l*.04)],[(0,1,2,3,4)],'ink')
    for z in (-l*.15,l*.12):g.box((w*.18,.63,z),(w*.16,.022,l*.05),'ink',0)
    return g,None,None

def person(entry):
    role=entry['design']; source=dict(entry,design=('security-a' if role.startswith('naval') else 'pilot-b' if role.startswith('diver') else 'civilian-a'))
    g,bones=humanoid(dict(source,wardrobe=role));g.bone='head'
    if role=='diver-brass':
        g.ellipsoid((0,1.68,0),(.2,.22,.2),'yellow',16,10,1)
        g.cylinder((0,1.68,.18),(0,1.68,.23),.125,'steel',sides=12,material=1)
        g.cylinder((0,1.68,.23),(0,1.68,.24),.102,'glass',sides=12,material=2)
        for side in (-1,1):g.ellipsoid((side*.195,1.68,0),(.018,.09,.09),'steel',8,6,1)
    elif role.startswith('pirate'):
        if role=='pirate-captain':
            g.cylinder((0,1.766,0),(0,1.921,0),.145,'ink',.117,10)
            for i in range(3):
                a=i*tau/3
                p=Vector((.137*sin(a),1.839,.137*cos(a)))
                v=Vector((.208*cos(a),0,-.208*sin(a)))
                g.add([p-v,p+v,p+v*.45+Vector((0,.091,0)),p-v*.45+Vector((0,.091,0)),
                       Vector((0,1.758,0))],[(0,1,2,3),(0,1,4)],'ink')
                g.beam(p-v,p+v,.014,'yellow',bevel=0)
            g.ellipsoid((0,1.875,.14),(.034,.04,.01),'yellow',7,4)
        else:
            g.ellipsoid((0,1.77,0),(.133,.065,.132),'red',12,5)
            for x in (-.03,.026):
                g.beam((.118,1.76,0),(.159+x,1.582,-.134),.043,'red',bevel=0)
        g.box((-.047,1.687,.125),(.045,.025,.012),'ink')
        if role=='pirate-scout':
            g.ellipsoid((0,1.64,-.14),(.08,.08,.16),'red',8,5)
        g.bone='chest'
        if role=='pirate-gunner':
            for i in range(5):g.ellipsoid((-.15+i*.07,1.39-i*.07,.14),(.035,)*3,'ink',8,4,1)
        if role=='pirate-swashbuckler':
            g.beam((-.2,1.44,.14),(.18,1.09,.13),.055,'bark')
            g.bone='pelvis';g.beam((-.2,1.05,-.03),(-.28,.46,-.14),.045,'steel')
        if role=='pirate-captain':
            g.bone='chest'
            for side in (-1,1):g.ellipsoid((side*.25,1.44,0),(.1,.045,.14),'yellow',8,5)
    elif role.startswith('naval'):
        if role=='naval-officer':
            g.box((0,1.8,0),(.29,.07,.24),'navy');g.box((0,1.78,.15),(.24,.018,.12),'ink')
        elif role=='naval-marine':g.ellipsoid((0,1.77,0),(.125,.1,.12),'steel',12,6,1)
        elif role=='naval-sailor':g.cylinder((0,1.76,0),(0,1.81,0),.145,'white',sides=12)
        else:g.box((0,1.79,0),(.25,.045,.21),'red')
        g.bone='chest'
        for i in range(3):g.ellipsoid((.06,1.2+i*.065,.15),(.014,)*3,'yellow',6,4,1)
        if role=='naval-gunner':g.box((.25,1.12,.1),(.13,.15,.1),'bark')
    elif role=='fisherman':
        g.cylinder((0,1.76,0),(0,1.79,0),.22,'sand',sides=12)
        g.cylinder((0,1.78,0),(0,1.866,0),.129,'wood',.104,12)
        g.bone='chest';g.box((0,1.23,.15),(.22,.26,.06),'wood')
    elif role=='merchant':
        g.cylinder((0,1.77,0),(0,1.95,0),.12,'ink',.142,12)
        g.cylinder((0,1.758,0),(0,1.781,0),.173,'ink',sides=12)
        g.cylinder((0,1.781,0),(0,1.812,0),.13,'red',sides=12)
        g.bone='chest';g.beam((-.2,1.45,.14),(.2,1.08,.12),.055,'bark');g.box((.23,1.03,.02),(.18,.25,.16),'bark')
    if role.startswith('diver'):
        if role=='diver-light':
            g.bone='head';g.box((0,1.68,.13),(.21,.06,.04),'ink');g.box((0,1.68,.156),(.18,.043,.008),'glass',material=2)
        g.bone='chest'
        for side in (-1,1):g.cylinder((side*.1,1.08,-.19),(side*.1,1.46,-.19),.075,'yellow' if role=='diver-brass' else 'steel',material=1)
        for side in ('L','R'):
            g.bone='foot_'+side;s=-1 if side=='L' else 1
            g.box((s*.115,.07,.22),(.16,.045,.39),'ink')
    g.bone=None
    return g,bones,marine_pose

def marine_pose(bones,action,t):
    aliases={'crouch':'crouch_idle','jump':'jump_start','land':'jump_land','saber_attack':'punch','block':'rifle_idle','pistol_fire':'rifle_fire','pistol_reload':'rifle_reload','cannon_operate':'push'}
    points=human_pose(bones,aliases.get(action,action),t)
    if action not in ('swim','tread_water','dive'):return points
    for side,s in [('L',-1),('R',1)]:
        phase=t*tau+(pi if s==1 else 0)
        shoulder=Vector((s*.255,1.415,0));hand=Vector((s*(.3+.14*sin(phase)),1.35+.3*cos(phase),.22*sin(phase)))
        elbow,hand=two_bone(shoulder,hand,.271,.222,(s,0,-1))
        points['upper_arm_'+side]=(shoulder,elbow);points['forearm_'+side]=(elbow,hand);points['hand_'+side]=(hand,hand+Vector((0,-.09,0)))
        hip=Vector((s*.108,.98,0));ankle=Vector((s*.12,.18,.18*sin(phase)))
        knee,ankle=two_bone(hip,ankle,.43,.43,(0,0,1))
        points['thigh_'+side]=(hip,knee);points['shin_'+side]=(knee,ankle);points['foot_'+side]=(ankle,ankle+Vector((0,-.05,.17)))
    if action in ('swim','dive'):
        rotation=Matrix.Rotation(pi/2 if action=='swim' else pi*.72,3,'X');origin=Vector((0,.95,0))
        points={n:(rotation@(a-origin)+origin,rotation@(b-origin)+origin) for n,(a,b) in points.items()}
    return points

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
