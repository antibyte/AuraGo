"""Maritime crew wardrobe on the shared humanoid skeleton (MIT)."""
from math import sin, cos, pi, tau
from mathutils import Vector, Matrix
from characters import humanoid, human_pose, two_bone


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
