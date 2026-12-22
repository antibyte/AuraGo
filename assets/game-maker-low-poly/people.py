"""Humanoid character geometry; skeleton, poses and animation live in characters.py (MIT)."""
from math import sin, cos, pi, tau, sqrt
from mathutils import Vector, Matrix
from geometry import Mesh
from characters import humanoid_bones, limb


def humanoid(entry):
    g=Mesh(entry['id']); role=entry['design'].rsplit('-',1)[0]; alt=entry['design'].endswith('b')
    skin='skin_dark' if entry['index']%3==1 else 'skin'
    from forms import loft
    # Wardrobes share joints but have different cuts, hair and insignia.
    marine=entry.get('wardrobe')
    style=marine or entry['design']
    coat,pants,trim={
        'civilian-a':('#c84739','navy','ivory'), 'civilian-b':('#137f89','ink','yellow'),
        'pilot-a':('ivory','navy','yellow'), 'pilot-b':('#744950','ink','cream'),
        'mechanic-a':('blue','navy','orange'), 'mechanic-b':('orange','rubber','ivory'),
        'explorer-a':('#496e45','wood','cream'), 'explorer-b':('sand','green','teal'),
        'security-a':('navy','ink','yellow'), 'security-b':('#344f54','navy','cyan'),
        'trooper-a':('ivory','rubber','teal'), 'trooper-b':('steel','ink','orange'),
        'pirate-captain':('#962f39','ink','yellow'), 'pirate-gunner':('bark','ink','red'),
        'pirate-scout':('teal','navy','cream'), 'pirate-swashbuckler':('ivory','purple','red'),
        'merchant':('purple','ink','yellow'), 'fisherman':('yellow','blue','ivory'),
        'naval-marine':('#a83a34','white','yellow'), 'naval-officer':('navy','cream','yellow'),
        'naval-gunner':('blue','navy','red'), 'naval-sailor':('white','navy','blue'),
        'diver-brass':('bark','bark','yellow'), 'diver-light':('teal','ink','orange'),
    }.get(style,('green','ink','cream'))
    width=.19 if alt else .21
    boot='bark' if role=='explorer' or marine and marine.startswith('pirate') else 'ink'
    hair=('hair','#32293a','#aa573c','#edd19c','#633726','#322739')[entry['index']%6]
    bones=humanoid_bones(); lookup={n:(a,b) for n,a,b,p in bones}
    g.bone='pelvis'
    g.ellipsoid((0,.99,0),(width,.16,.115),pants,12,7)
    g.box((0,1.08,.005),(width*1.96,.045,.22),'ink',.015)
    g.box((0,1.08,.121),(.065,.043,.018),'silver',.006,material=1)
    g.bone='spine'
    loft(g,[(1.09,width*.88,.12,0),(1.2,width*.89,.13,0),(1.33,width,.135,0)],coat,10,flat=.73)
    g.bone='chest'
    loft(g,[(1.24,width*.93,.13,0),(1.36,width*1.1,.145,0),(1.435,.235,.124,0),
            (1.477,.112,.10,0)],coat,12,flat=.71)
    g.cylinder((0,1.44,0),(0,1.497,0),.108,trim,.085,10)
    for s in (-1,1):
        g.add([(s*.10,1.47,.085),(s*.142,1.417,.13),(s*.022,1.29,.155),(0,1.423,.141)],
              [(0,1,2),(0,2,3)],trim)
    for j in range(4):
        g.bone='spine' if j<2 else 'chest'
        g.box((0,1.15+j*.074,.133+.005*j),(.018,.019,.012),trim,0)
    if style in ('explorer-a','explorer-b','pirate-scout','civilian-b','naval-sailor'):
        g.bone='chest'
        g.cylinder((0,1.445,0),(0,1.517,0),.158,'red',.106,9)
        g.add([(-.06,1.48,.142),(.065,1.485,.135),(.105,1.285,.16)],[(0,1,2)],'red')
    if marine and ('pirate' in style or style in ('merchant','naval-officer')):
        g.bone='pelvis'
        loft(g,[(.848,.246,.15,0),(.875,.245,.15,0),(1.06,.202,.123,0)],[trim,coat],10)
        g.cylinder((0,1.03,0),(0,1.099,0),.207,trim,.206,10)
    g.bone='neck'
    g.cylinder((0,1.445,0),(0,1.55,0),.058,skin,sides=10)
    g.bone='head'
    loft(g,[(1.522,.069,.069,.041),(1.592,.105,.099,.022),(1.68,.12,.113,.008),
            (1.755,.11,.102,0),(1.8,.064,.065,0)],skin,12,flat=.83)
    g.ellipsoid((0,1.651,.121),(.019,.028,.021),skin,7,4)
    for s in (-1,1):
        g.ellipsoid((s*.115,1.648,.005),(.02,.034,.023),skin,7,4)
        g.ellipsoid((s*.048,1.675,.113),(.017,.023,.011),'#1c2432',7,5)
        g.ellipsoid((s*.051,1.685,.123),(.005,)*3,'white',5,3)
        g.beam((s*.024,1.707,.119),(s*.072,1.714,.098),.012,hair,bevel=0)
        g.beam((0,1.596,.124),(s*.028,1.603,.122),.007,'hair',bevel=0)
    capped=marine or role in ('mechanic','security','trooper')
    if style not in ('diver-brass','trooper-a','trooper-b'):
        g.ellipsoid((0,1.709,-.036),(.122,.066,.094),hair,10,5)
        if not capped:
            for j in range(5):
                x=(j-2)*.043
                g.ellipsoid((x,1.771+.026*cos(j*.9),.048),(.058,.059,.071),hair,8,4)
        if alt or style in ('pirate-scout','pirate-swashbuckler'):
            g.ellipsoid((0,1.65,-.094),(.112,.127,.069),hair,9,5)
            g.ellipsoid((0,1.696,-.162),(.075,.082,.084),hair,8,5)
        if style in ('pirate-captain','explorer-a','merchant','fisherman'):
            g.ellipsoid((0,1.562,.067),(.10,.091,.065),hair,9,5)
            for s in (-1,1):g.cylinder((0,1.631,.127),(s*.079,1.607,.107),.018,hair,.008,6)
    if style.startswith('explorer'):
        g.cylinder((0,1.763,0),(0,1.785,0),.201,'wood',.203,14)
        g.cylinder((0,1.78,0),(0,1.873,0),.131,'sand',.101,10)
        g.cylinder((0,1.784,0),(0,1.811,0),.134,'bark',.127,10)
    for side,s in [('L',-1),('R',1)]:
        upper,fore,hand='upper_arm_'+side,'forearm_'+side,'hand_'+side
        a,b=lookup[upper];limb(g,a,b,.08,.06,coat,upper)
        g.ellipsoid(a,(.083,.077,.081),coat,10,6)
        g.ellipsoid(b,(.061,.065,.06),coat,10,6)
        a,b=lookup[fore];limb(g,a,b,.055,.035,skin if role in ('civilian','mechanic') else coat,fore)
        g.bone=upper
        g.cylinder((s*.292,1.245,0),(s*.30,1.21,0),.07,trim,.07,9)
        g.bone=fore
        g.cylinder((s*.32,.997,.016),(s*.33,.935,.025),.052,boot,.049,9)
        g.bone=hand
        g.box((s*.33,.885,.024),(.083,.105,.048),skin if role=='civilian' else 'ink',.018)
        for finger in range(5):
            for prefix in ('finger','tip'):
                key=f'{prefix}_{finger}_{side}';a,b=lookup[key]
                limb(g,a,b,.011,.008,skin if role=='civilian' else 'ink',key,6)
        thigh,shin,foot='thigh_'+side,'shin_'+side,'foot_'+side
        a,b=lookup[thigh];limb(g,a,b,.105,.074,pants,thigh,12)
        g.ellipsoid(b,(.076,.07,.073),pants,10,6)
        a,b=lookup[shin];limb(g,a,b,.071,.045,pants,shin,10)
        g.cylinder((s*.115,.105,0),(s*.115,.34,.008),.076,boot,.084,9)
        g.cylinder((s*.115,.30,.008),(s*.115,.349,.008),.088,trim,.09,9)
        if role in ('mechanic','explorer','trooper') or marine:
            g.bone=thigh
            g.box((s*.19,.806,0),(.069,.145,.151),boot,.012)
            g.box((s*.229,.842,0),(.014,.04,.143),trim,0)
        g.bone=foot
        g.box((s*.115,.074,.047),(.157,.124,.255),boot,.032)
        g.box((s*.115,.023,.05),(.164,.04,.26),'rubber',.01)
        g.socket('hand_'+side,lookup[hand][0],hand)
    g.bone='chest'
    if role in ('explorer','mechanic'):
        for s in (-1,1):g.beam((s*.13,1.45,.06),(s*.1,1.1,.12),.025,'ink',depth=.014)
        g.box((0,1.31,-.18),(.29,.35,.17),'sand' if role=='explorer' else 'orange',.045)
    if role=='pilot' and not marine:
        for s in (-1,1):g.box((s*.19,1.455,0),(.07,.025,.11),'yellow',.01)
        g.box((-.075,1.36,.15),(.065,.03,.012),'yellow',.004)
    if role in ('security','trooper') and not marine:
        g.box((0,1.32,.155),(.33,.23,.07),'ink' if role=='security' else 'ivory',.045)
        for s in (-1,1):g.box((s*.095,1.19,.155),(.077,.09,.05),'navy' if role=='security' else 'teal',.018)
    if role=='trooper':
        g.bone='head'
        g.ellipsoid((0,1.7,-.005),(.133,.125,.125),'ivory',12,8)
        g.box((0,1.673,.12),(.195,.057,.037),'glass',.02,material=2)
        g.box((0,1.677,.145),(.14,.009,.008),'cyan',.004,material=3)
        for side,s in [('L',-1),('R',1)]:
            g.bone='upper_arm_'+side;g.ellipsoid((s*.267,1.405,0),(.09,.09,.09),'ivory',10,6)
            g.bone='shin_'+side;g.box((s*.115,.53,.067),(.13,.14,.045),'ivory',.03)
    elif role in ('mechanic','security') and not marine:
        g.bone='head';g.ellipsoid((0,1.764,0),(.136,.071,.128),coat,12,6)
        g.box((0,1.75,.115),(.16,.018,.095),coat,.025)
    g.socket('back',(0,1.3,-.18),'chest');g.socket('head',(0,1.82,0),'head')
    g.bone=None
    return g,bones
