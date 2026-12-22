"""Original maritime silhouettes in metric author coordinates (+Y up, +Z bow)."""
from math import sin, cos, pi, tau
from mathutils import Vector, Matrix
from geometry import Mesh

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
