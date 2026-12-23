"""Original modern/science-fiction equipment and synchronized first-person rigs."""
from functools import partial
from math import sin, cos, pi, tau
from mathutils import Vector
from geometry import Mesh
from characters import two_bone
from catalog import FPS_ACTIONS
import armory
import pickups
import gloves

WEAPONS=('pistol','smg','rifle','shotgun','sniper','energy-pistol','plasma-rifle','heavy-blaster')

def view_motion(action,t,line=armory.LINE):
    offset=Vector((0,0,0))
    if action in ('walk','sprint'):
        offset=Vector((.012*sin(t*tau),.015*cos(t*tau*2),0))*(1.7 if action=='sprint' else 1)
    if action in ('draw','holster'):offset.y=-.35*((1-t)**2 if action=='draw' else t*t)
    aim=1 if action=='aim_idle' else t if action=='aim_in' else 1-t if action=='aim_out' else 0
    offset+=Vector((-.12*aim,(.065+armory.LINE-line)*aim,.025*aim))
    if action=='fire':offset.z-=.045*sin(pi*min(1,t*4))
    return offset


def magazine_motion(t):
    y=-.3*sin(pi*t/.96) if t<.48 else -.3*sin(pi*(1-t)/1.04)
    return Vector((-.04*sin(pi*t),y,.035*sin(pi*t)))


def weapon(entry):
    g=Mesh(entry['id']);n=entry['design']
    long=n in ('rifle','shotgun','sniper','plasma-rifle','heavy-blaster')
    length={'pistol':.22,'smg':.52,'rifle':.85,'shotgun':1.02,'sniper':1.15,
            'energy-pistol':.27,'plasma-rifle':.8,'heavy-blaster':.95}[n]
    bones=[('weapon',(0,0,0),(0,0,.1),None),('magazine',(0,-.13,.12),(0,-.25,.12),'weapon'),
           ('bolt',(0,.07,.03),(0,.07,.14),'weapon'),('trigger',(0,-.045,.03),(0,-.08,.03),'weapon')]
    g.bone='weapon';armory.DESIGNS[n](g)
    pistol=n in ('pistol','energy-pistol')
    muzzle=length*.72 if long else length*.8
    g.socket('grip',(0,-.08,-.025),'weapon')
    g.socket('support',(0,-.02,.29 if long else .07),'weapon')
    g.socket('muzzle',(0,.055,muzzle),'weapon')
    g.socket('sight',(0,armory.PISTOL_LINE if pistol else armory.LINE,.13),'weapon');g.socket('eject',(.07,.08,.05),'bolt')
    g.socket('magazine',(0,-.19,-.025 if pistol else .11),'magazine');g.bone=None
    pose=partial(weapon_pose,line=armory.PISTOL_LINE) if pistol else weapon_pose
    return g,bones,list(FPS_ACTIONS),pose


def weapon_pose(bones,action,t,line=armory.LINE):
    points={n:(Vector(a),Vector(b)) for n,a,b,p in bones}
    recoil=.045*sin(pi*min(1,t*4)) if action=='fire' else 0
    offset=view_motion(action,t,line)
    if action in ('reload','reload_empty'):
        a,b=points['magazine'];shift=magazine_motion(t)
        points['magazine']=(a+shift,b+shift)
        if action=='reload_empty':
            a,b=points['bolt'];shift=Vector((0,0,-.055*sin(pi*max(0,min(1,(t-.78)/.2)))))
            points['bolt']=(a+shift,b+shift)
    if action=='fire':
        a,b=points['bolt'];shift=Vector((0,0,-recoil*1.2));points['bolt']=(a+shift,b+shift)
        a,b=points['trigger'];points['trigger']=(a,b+Vector((0,0,-.012*sin(pi*t))))
    for n,(a,b) in list(points.items()):points[n]=(a+offset,b+offset)
    return points


def arms(entry):
    g=Mesh(entry['id'])
    bones=[('view_root',(0,0,0),(0,0,.1),None)]
    for side,s in [('L',-1),('R',1)]:
        shoulder=(s*.32,-.25,-.18);elbow=(s*.3,-.28,.12)
        hand=(.12,-.01,.435) if side=='L' else (.12,-.07,.12);tip=(hand[0],hand[1],hand[2]+.1)
        bones += [('arm_'+side,shoulder,elbow,'view_root'),('fore_'+side,elbow,hand,'arm_'+side),
                  ('hand_'+side,hand,tip,'fore_'+side)]
        for j in range(5):
            x=hand[0]+(j-2)*.017
            a=(x,hand[1]-.007,hand[2]+.08);b=(x,hand[1]-.046,hand[2]+.102);c=(x,hand[1]-.065,hand[2]+.075)
            k=f'digit_{j}_{side}';bones += [(k,a,b,'hand_'+side),(k+'_tip',b,c,k)]
        g.socket('grip_'+side,hand,'hand_'+side)
    gloves.build(g,entry['design'])
    g.socket('camera',(0,0,0),'view_root');g.bone=None
    return g,bones,list(FPS_ACTIONS)+['pistol_'+a for a in FPS_ACTIONS]+['knife_slash','knife_stab','grenade_prime','grenade_throw'],arms_pose


def arms_pose(bones,action,t):
    rest={n:(Vector(a),Vector(b)) for n,a,b,p in bones};points={}
    pistol=action.startswith('pistol_');action=action.removeprefix('pistol_')
    offset=view_motion(action,t,armory.PISTOL_LINE if pistol else armory.LINE)
    points['view_root']=(rest['view_root'][0]+offset,rest['view_root'][1]+offset)
    for side,s in [('L',-1),('R',1)]:
        shoulder,elbow=rest['arm_'+side];_,hand=rest['fore_'+side];_,tip=rest['hand_'+side]
        target=hand+offset
        if pistol and side=='L':target=Vector((.077,-.075,.16))+offset
        if side=='L' and action in ('reload','reload_empty'):
            magazine=Vector((.12,-.18,.12 if pistol else .255))+magazine_motion(t)+offset
            blend=min(1,t/.2,(1-t)/.2)
            target=target.lerp(magazine,max(0,blend))
        if side=='R' and action in ('knife_slash','knife_stab','grenade_throw'):
            target+=Vector((-.22*sin(pi*t) if action=='knife_slash' else 0,.12*sin(pi*t),.28*sin(pi*t)))
        if side=='L' and action=='grenade_prime':target+=Vector((.18*sin(pi*t),.07*sin(pi*t),-.18*sin(pi*t)))
        middle,end=two_bone(shoulder+offset,target,(elbow-shoulder).length,(hand-elbow).length,(s,-1,0))
        points['arm_'+side]=(shoulder+offset,middle);points['fore_'+side]=(middle,end)
        points['hand_'+side]=(end,end+tip-hand)
    if pistol:
        # The support hand closes around the trigger hand; on reload it opens
        # again to take the magazine in its palm.
        blend=max(0,min(1,t/.2,(1-t)/.2)) if action in ('reload','reload_empty') else 0
        digits=gloves.pistol_digits({n:v for n,v in rest.items() if n.startswith('digit_') and '_L' in n},1-blend)
        shift=points['hand_L'][0]-rest['hand_L'][0]
        for n,(head,tail,turn) in digits.items():points[n]=(head+shift,tail+shift,turn)
    return points


def equipment(entry):
    g=Mesh(entry['id']);pickups.DESIGNS[entry['design']](g)
    g.socket('mount',(0,0,0))
    return g


def fps(entry):
    if entry['design'] in WEAPONS:return weapon(entry)
    if entry['design'].startswith('arms-'):return arms(entry)
    return equipment(entry),None,[],None
