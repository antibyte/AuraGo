"""Original compact props: storage, streets, furniture, industry, gameplay."""
from math import sin, cos, pi, tau
from mathutils import Matrix
from geometry import Mesh
from crates import crate_metal

# Designs with their own generator; props() serves the rest.
DESIGNS = {'crate-metal': crate_metal}


def props(entry):
    if entry['design'] in DESIGNS:
        return DESIGNS[entry['design']](entry)
    g=Mesh(entry['id']);n=entry['design']
    if n in ('crate-wood','crate-metal','supply-case','ammo-box'):
        metal=n!='crate-wood';paint='teal' if metal else 'wood'
        w,h,d=(1,1,1) if n.startswith('crate') else (.8,.4,.5)
        # A real cavity below the hinged lid, with reinforced corners.
        g.box((0,.042,0),(w,.084,d),'navy' if metal else 'bark',.014)
        for s in (-1,1):
            g.box((s*(w*.5-.035),h*.5,0),(.07,h,d),paint,.012)
            g.box((0,h*.5,s*(d*.5-.035)),(w-.12,h,.07),paint,.012)
            if metal:
                g.box((s*.5*w,h*.5,0),(.04,h*.757,d*.736),'ink',.014)
                for j in range(5):g.box((s*(w*.5+.026),h*.5,(j-2)*d*.129),(.016,h*.605,.059),'steel',.003)
                for x in (-w*.29,w*.29):g.box((x,h*.87,s*(d*.5+.045)),(.084,h*.194,.054),'yellow',.008)
            else:
                for x in (-.439,.439):g.box((x,.491,s*.534),(.093,.858,.074),'bark',0)
                for j in range(6):g.box((s*.508,.506,(j-2.5)*.165),(.023,.806,.014),'bark',0)
                for y in (.09,.905):g.box((s*.515,y,0),(.096,.14,d+.044),'bark',0)
                g.beam((s*.528,.19,-.437),(s*.528,.817,.437),.112,'bark',bevel=0)
        for s in (-1,1):
            if metal:
                for x in (-w*.43,w*.43):g.box((x,h/2,s*(d/2+.01)),(.08,h,.055),'steel')
                g.box((0,h*.57,s*(d/2+.04)),(.3,.1,.07),'ink')
            else:
                for y in (.09,h-.09):g.box((0,y,s*(d/2+.02)),(w,.14,.065),'bark')
                g.beam((-w*.4,h*.2,s*(d/2+.02)),(w*.4,h*.8,s*(d/2+.02)),.12,'bark',.04)
        g.moving_part('lid',(0,h,-d/2),'hinge',(1,0,0))
        g.box((0,h+.049,0),(w+.04,.1,d+.04),paint)
        for j in range(5):g.box((0,h+.102,(j-2)*d*.176),(w*.945,.013,.043 if metal else .012),'steel' if metal else 'bark',0)
        if metal:
            for x in (-w*.299,w*.299):g.box((x,h+.067,0),(.086,.119,d+.076),'ink',.01)
        g.part='body'
    elif n in ('barrel-wood','barrel-metal'):
        wood=n.endswith('wood')
        g.cylinder((0,.08,0),(0,.9,0),.37,'wood' if wood else 'red',sides=14)
        for y in (.1,.28,.72,.91):g.ring((0,y,0),.37,.035,'steel',segments=14)
        g.cylinder((0,.91,0),(0,.94,0),.35,'bark' if wood else 'red',sides=14)
        g.cylinder((.17,.94,0),(.17,.96,0),.06,'ink',sides=8)
        if wood:
            for i in range(14):
                a=i*tau/14;g.beam((.373*cos(a),.13,.373*sin(a)),(.373*cos(a),.88,.373*sin(a)),.012,'bark',bevel=.001)
    elif n=='pallet':
        for x in (-.5,0,.5):g.box((x,.1,0),(.12,.2,1),'bark')
        for j in range(6):g.box((0,.23,-.46+j*.184),(1.2,.08,.14),'wood',.007)
    elif n=='container':
        # Open interior with separate hinged end doors.
        for x in (-1.22,1.22):
            g.box((x,1.3,0),(.08,2.6,6.06),'blue',.02)
            for j in range(18):g.box((x,1.3,-2.9+j*.34),(.15,2.38,.045),'steel',.008)
        for y in (.05,2.55):g.box((0,y,0),(2.44,.1,6.06),'blue')
        for j in range(15):g.box((0,2.611,-2.8+j*.4),(2.213,.036,.047),'navy',0)
        for x in (-1.209,1.209):
            for z in (-2.991,2.991):g.box((x,1.3,z),(.177,2.62,.157),'navy',.013)
        g.box((0,1.3,-3),(2.44,2.6,.08),'blue')
        for s in (-1,1):
            g.moving_part('door_'+str(s),(s*1.2,0,3.04),'hinge')
            g.box((s*.6,1.3,3.04),(1.17,2.45,.07),'blue')
            g.beam((s*.6,.1,3.1),(s*.6,2.5,3.1),.045,'silver')
            for x in (.184,.921):
                g.box((s*x,1.28,3.099),(.058,2.301,.078),'silver',.012)
                g.box((s*x,.759,3.181),(.177,.066,.071),'yellow',.011)
        g.part='body'
        for at,size in [((-1.22,1.3,0),(.08,2.6,6.06)),((1.22,1.3,0),(.08,2.6,6.06)),((0,.05,0),(2.44,.1,6.06)),((0,2.55,0),(2.44,.1,6.06)),((0,1.3,-3),(2.44,2.6,.08))]:
            g.colliders.append(dict(type='box',center=list(at),size=list(size)))
    elif n=='fuel-tank':
        g.cylinder((0,1,-1.6),(0,1,1.6),.85,'ivory',sides=14)
        for z in (-1.4,1.4):
            g.ellipsoid((0,1,z),(.85,.85,.3),'ivory',14,7)
            g.box((0,.2,z),(1.7,.4,.4),'steel')
        for z in (-1.35,0,1.35):g.ring((0,1,z),.856,.047,'steel','Z',14)
        for s in (-1,1):
            g.box((s*.854,1,0),(.056,.179,2.77),'orange',.01)
        g.cylinder((0,1.7,0),(0,2.06,0),.18,'steel');g.ring((0,2.06,0),.22,.04,'red',segments=12)
        g.cylinder((0,1,1.67),(0,1,1.783),.33,'navy',sides=10)
        g.cylinder((0,1,1.779),(0,1,1.802),.253,'steel',sides=10)
    elif n=='street-lamp':
        g.cylinder((0,0,0),(0,4,0),.08,'navy',.05,10)
        g.beam((0,4,0),(.7,4,0),.09,'navy');g.box((.75,3.96,0),(.55,.12,.28),'steel')
        g.box((.75,3.89,0),(.45,.025,.23),'cream',.01,material=3);g.box((0,.12,0),(.3,.24,.3),'stone')
        g.cylinder((0,.229,0),(0,.793,0),.129,'steel',.106,9)
        g.beam((0,3.565,0),(.461,4,0),.066,'steel',bevel=0)
        g.box((.764,4.016,0),(.63,.174,.349),'navy')
        g.socket('light',(.75,3.85,0))
    elif n=='bench':
        for x in (-.65,.65):
            for z in (-.22,.22):g.beam((x,0,z),(x,.46,z),.07,'steel')
        for j in range(4):g.box((0,.46,-.23+j*.155),(1.7,.065,.13),'wood',.01)
        for j in range(3):g.box((0,.65+j*.13,-.28),(1.7,.1,.07),'wood',.01)
        for s in (-1,1):
            g.socket('seat_'+str(s),(s*.45,.5,0))
            g.beam((s*.65,.383,-.317),(s*.65,.967,-.317),.069,'ink',bevel=0)
            g.beam((s*.65,.426,-.31),(s*.65,.426,.276),.068,'ink',bevel=0)
            g.box((s*.694,.622,.19),(.052,.274,.07),'ink')
            g.box((s*.689,.752,0),(.069,.048,.5),'bark')
    elif n=='bin':
        g.cylinder((0,0,0),(0,.85,0),.28,'teal',.34,12)
        g.ring((0,.85,0),.34,.05,'steel',segments=12);g.box((0,.94,-.12),(.6,.07,.4),'steel')
        for j in range(12):
            a=tau*j/12
            g.beam((.276*cos(a),.044,.276*sin(a)),(.34*cos(a),.77,.34*sin(a)),.021,'navy',bevel=0)
        for x in (-.245,.245):g.box((x,.873,-.117),(.038,.182,.056),'ink')
    elif n=='hydrant':
        g.cylinder((0,.05,0),(0,.85,0),.16,'red',sides=10)
        g.ellipsoid((0,.83,0),(.2,.17,.2),'red',10,6);g.cylinder((-.3,.55,0),(.3,.55,0),.1,'red',sides=10)
        for s in (-1,1):g.cylinder((s*.3,.55,0),(s*.34,.55,0),.13,'silver',sides=8)
        g.cylinder((0,.012,0),(0,.132,0),.251,'ink',sides=10)
        g.cylinder((0,.963,0),(0,1.034,0),.067,'steel',sides=6)
        g.cylinder((0,.524,.043),(0,.524,.219),.149,'red',sides=10)
        g.cylinder((0,.524,.208),(0,.524,.268),.126,'steel',sides=8)
        g.cylinder((0,.524,.241),(0,.524,.29),.076,'ink',sides=6)
        g.ring((0,.787,0),.175,.031,'red',segments=10)
    elif n=='cone':
        g.box((0,.04,0),(.5,.08,.5),'rubber',.025)
        g.cylinder((0,.08,0),(0,.7,0),.21,'orange',.035,12);g.cylinder((0,.34,0),(0,.46,0),.145,'white',.11,12)
    elif n=='barrier':
        for x in (-.8,.8):g.box((x,.25,0),(.15,.5,.5),'steel')
        g.box((0,.7,0),(2,.45,.16),'white')
        for x in (-.75,-.25,.25,.75):g.box((x,.7,.088),(.24,.44,.01),'orange',.002,Matrix.Rotation(-.4,3,'Z'))
    elif n=='sign':
        g.cylinder((0,0,0),(0,2.1,0),.04,'steel',sides=8);g.box((0,1.75,0),(1,.65,.08),'blue')
        for a,b in [((-.3,1.75,.05),(.25,1.75,.05)),((.1,1.9,.05),(.3,1.75,.05)),((.1,1.6,.05),(.3,1.75,.05))]:g.beam(a,b,.045,'white')
    elif n=='fence':
        for x in (-1,1):g.box((x,.7,0),(.12,1.4,.12),'bark')
        for j in range(9):g.box((-.9+j*.225,.7,0),(.14,1.15,.08),'wood',.02)
        for y in (.35,1.05):g.box((0,y,-.05),(2,.1,.08),'bark')
    elif n in ('table','computer-desk'):
        g.box((0,.76,0),(1.6,.08,.8),'wood')
        for x in (-.68,.68):
            for z in (-.3,.3):g.box((x,.37,z),(.07,.74,.07),'steel')
        for x in (-.68,.68):
            g.box((x,.185,0),(.068,.056,.635),'ink',0)
            g.box((x,.679,0),(.111,.087,.745),'bark',0)
        if n=='computer-desk':
            g.box((0,.95,-.15),(.08,.32,.08),'ink');g.box((0,1.15,-.18),(.74,.431,.05),'ink')
            g.box((0,1.15,-.148),(.676,.364,.008),'glass',0,material=2)
            for i in range(6):
                g.box((-.16+.026*(i%3),1.277-.046*i,-.139),(.24+.049*sin(4*i),.016,.008),'cyan' if i%2 else 'orange',0)
                g.box((.099+.037*i,1.075,-.141),(.018,.138+.078*cos(i),.006),'teal',0)
            g.box((0,.82,.14),(.48,.025,.18),'navy')
            for j in range(4):g.box((0,.835,.084+.039*j),(.416,.008,.021),'silver',0)
            g.ellipsoid((.389,.834,.177),(.046,.026,.067),'ink',8,5)
            g.box((-.554,.992,-.108),(.174,.379,.297),'ink')
            g.cylinder((-.554,.922,.038),(-.554,.922,.065),.059,'teal',sides=10)
        else:
            for j in range(4):g.box((0,.803,(j-1.5)*.2),(1.546,.012,.014),'bark',0)
            g.box((0,.679,0),(1.31,.119,.431),'bark')
    elif n=='chair':
        for x in (-.2,.2):
            for z in (-.2,.2):g.box((x,.23,z),(.055,.46,.055),'steel')
        g.box((0,.46,0),(.5,.07,.5),'wood')
        for x in (-.2,.2):g.beam((x,.45,-.21),(x,.95,-.21),.05,'steel')
        g.box((0,.83,-.21),(.5,.25,.065),'wood');g.socket('seat',(0,.5,0))
        for s in (-1,1):g.box((s*.2,.184,0),(.043,.047,.416),'ink',0)
        g.box((0,.49,.027),(.453,.049,.417),'teal')
    elif n=='sofa':
        g.box((0,.36,0),(2,.45,.85),'teal',.1);g.box((0,.73,-.35),(2,.6,.22),'teal',.08)
        for x in (-.87,.87):g.box((x,.6,0),(.25,.36,.9),'teal',.07)
        for x in (-.43,.43):g.box((x,.62,.06),(.8,.18,.67),'blue',.065)
        for x in (-.8,.8):
            for z in (-.28,.28):g.box((x,.08,z),(.1,.16,.1),'bark')
        for s in (-1,1):
            g.box((s*.427,.869,-.212),(.814,.408,.163),'blue',.046)
            g.box((s*.639,.827,-.036),(.342,.34,.175),'orange' if s==1 else 'cream',.041,Matrix.Rotation(s*.24,3,'Z'))
    elif n=='bed':
        g.box((0,.26,0),(1.5,.3,2.2),'wood');g.box((0,.5,0),(1.44,.24,2.12),'white',.09)
        g.box((0,.64,.4),(1.45,.08,1.25),'blue',.035)
        for x in (-.36,.36):g.ellipsoid((x,.68,-.67),(.32,.12,.23),'white',8,5)
        g.box((0,.62,-1.08),(1.55,.9,.12),'wood')
        g.box((0,.687,.758),(1.46,.034,.193),'teal',.011)
        for x in (-.684,.684):
            for z in (-.945,.942):g.box((x,.094,z),(.096,.166,.101),'bark',.012)
    elif n in ('locker','shelf','kitchen'):
        w=.6 if n=='locker' else 1.2;h=1 if n=='kitchen' else 1.9
        for x in (-w/2,w/2):g.box((x,h/2,0),(.06,h,.5),'steel' if n=='locker' else 'wood')
        g.box((0,h/2,-.23),(w,h,.055),'navy' if n=='locker' else 'wood')
        for y in (0,h*.33,h*.66,h):g.box((0,y+.03,0),(w,.06,.5),'silver' if n=='locker' else 'wood')
        if n!='shelf':
            g.moving_part('door',(-w/2,0,.27),'hinge');g.box((0,h/2,.27),(w-.03,h-.06,.05),'blue' if n=='locker' else 'ivory')
            g.box((w*.3,h*.55,.31),(.045,.16,.05),'steel')
            if n=='locker':
                for j in range(5):g.box((0,h*.8+j*.04,.3),(w*.6,.012,.005),'ink',.001)
            g.part='body'
        if n=='kitchen':
            g.box((0,1.081,0),(1.33,.092,.66),'stone')
            g.box((-.226,1.131,0),(.646,.034,.443),'steel')
            g.box((-.226,1.153,0),(.528,.017,.336),'glass')
            g.cylinder((-.219,1.115,-.236),(-.219,1.38,-.236),.023,'silver')
            g.beam((-.219,1.38,-.236),(-.219,1.38,.035),.044,'silver')
            g.cylinder((-.219,1.382,.023),(-.219,1.299,.023),.022,'silver')
            for z in (-.132,.132):g.cylinder((.399,1.125,z),(.399,1.151,z),.109,'ink',sides=12)
            g.part='door'
            for i in range(4):g.box((-.139,.15+i*.213,.304),(.772,.19,.037),'teal',.012)
            g.part='body'
        elif n=='shelf':
            for j in range(5):
                h=.318+.103*sin(j*4)
                g.box((-.448+.122*j,.697+h/2,.067),(.109,h,.242),['red','cream','green','teal','yellow'][j],.012)
        else:
            g.part='door';g.box((0,1.271,.305),(.227,.111,.022),'silver')
            g.box((0,1.274,.317),(.162,.048,.016),'ivory',0);g.part='body'
    elif n=='generator':
        g.box((0,.43,0),(1.6,.72,.85),'yellow',.065)
        for x in (-.65,.65):g.box((x,.06,0),(.18,.12,1),'ink')
        for j in range(8):g.box((-.805,.37,-.3+j*.085),(.025,.45,.035),'ink',.004)
        g.box((.81,.5,0),(.025,.33,.4),'navy')
        for z in (-.1,.1):g.cylinder((.83,.56,z),(.86,.56,z),.04,'cyan',sides=8,material=3)
        for x in (-.61,.61):
            for s in (-1,1):g.box((x,.455,s*.436),(.098,.757,.069),'ink',.016)
            g.box((x,.825,0),(.108,.083,.948),'ink')
        for i in range(9):g.box((-.45+i*.087,.422,.434),(.039,.378,.037),'navy',.004)
        g.cylinder((.332,.813,.057),(.332,.883,.057),.114,'red',sides=10)
    elif n in ('pipe','pipe-elbow'):
        points=[(0,0,0),(0,2,0)] if n=='pipe' else [(cos(i*pi/16),sin(i*pi/16),0) for i in range(9)]
        from forms import loft
        if n=='pipe':
            loft(g,[(y,r,r,0) for y,r in ((0,.248),(.11,.248),(.123,.18),(.259,.18),(.392,.18),(1.879,.18),(1.9,.248),(2,.248))],
                 ['ink','silver','steel','orange','steel','silver','ink'],12)
        else:
            for i in range(8):
                def pt(j,k):
                    r=1+.18*cos(tau*k/12)
                    return (r*cos(j*pi/16),r*sin(j*pi/16),.18*sin(tau*k/12))
                for j in range(12):
                    g.add([pt(i,j),pt(i,j+1),pt(i+1,j+1),pt(i+1,j)],[(0,1,2,3)],'steel')
            g.cylinder((1,0,0),(1,.104,0),.242,'navy',sides=12)
            g.cylinder((0,1,0),(.104,1,0),.242,'navy',sides=12)
    elif n=='valve':
        g.cylinder((-.5,.3,0),(.5,.3,0),.16,'steel',sides=10);g.cylinder((0,.3,0),(0,.7,0),.06,'steel')
        g.ring((0,.75,0),.28,.035,'red',segments=16)
        for i in range(4):g.beam((0,.75,0),(.28*cos(i*pi/2),.75,.28*sin(i*pi/2)),.035,'red')
        for s in (-1,1):
            g.cylinder((s*.37,.3,0),(s*.484,.3,0),.219,'ink',sides=12)
            for j in range(6):
                a=tau*j/6
                g.box((s*.49,.3+.183*cos(a),.183*sin(a)),(.036,.039,.039),'silver',0)
        g.ellipsoid((0,.314,0),(.213,.217,.202),'teal',10,5)
    elif n=='console':
        g.prism([(0,-.35),(0,.35),(.85,.35),(1.1,-.35)],1.2,'navy')
        g.box((0,.995,-.03),(.9,.035,.4),'cyan',.02,Matrix.Rotation(.34,3,'X'),3)
        for x in (-.4,-.2,0,.2,.4):g.box((x,.875,.29),(.07,.035,.07),'red' if x<0 else 'yellow',.012)
        for i in range(9):g.box((-.444+.11*i,.458,.359),(.061,.381,.036),'ink',.006)
        g.box((0,.784,.36),(1.157,.054,.047),'yellow',.008)
    elif n=='antenna':
        g.cylinder((0,0,0),(0,3,0),.08,'steel',.035,8)
        for y in (1.5,2.2,2.8):
            g.beam((-.7,y,0),(.7,y,0),.04,'silver')
            for x in (-.5,0,.5):g.beam((x,y,-.35),(x,y,.35),.035,'silver')
        for s in (-1,1):g.beam((0,1.5,0),(s*.75,0,0),.06,'steel')
    elif n=='chest':
        pirate=entry['id'].startswith('equipment-')
        metal='yellow' if pirate else 'steel'
        g.box((0,.055,0),(1,.11,.65),'bark',.013)
        for s in (-1,1):
            g.box((s*.454,.322,0),(.092,.556,.649),'bark')
            for j in range(4):g.box((0,.143+j*.131,s*.295),(.986,.124,.062),'#97512e' if pirate else 'wood',.007)
            for x in (-.363,.363):g.box((x,.306,s*.333),(.077,.604,.051),metal,.008)
        g.moving_part('lid',(0,.6,-.325),'hinge',(1,0,0))
        for j in range(10):
            a=j*pi/10;b=(j+1)*pi/10
            def arc(t,x,r):return (x,.602+r*.79*sin(t),-r*cos(t))
            for x,w,r,c in [(0,1,.329,'bark' if j%2 else 'wood'),(-.363,.083,.346,metal),(.363,.083,.346,metal)]:
                g.add([arc(a,x-w/2,r),arc(a,x+w/2,r),arc(b,x+w/2,r),arc(b,x-w/2,r)],[(0,1,2,3)],c)
            for s in (-.5,.5):g.add([(s,.6,0),arc(a,s,.329),arc(b,s,.329)],[(0,1,2)],'bark')
        g.part='body'
        g.box((0,.492,.339),(.183,.209,.057),metal)
        g.cylinder((0,.497,.368),(0,.497,.378),.041,'ink',sides=8)
    elif n=='keycard':
        g.box((0,.025,0),(.09,.008,.15),'white',.008);g.box((0,.03,-.04),(.08,.002,.025),'teal',.002)
        g.box((-.022,.03,.02),(.025,.002,.025),'yellow',.002,material=1)
        for j in range(5):g.box((.012,.03,-.007+j*.009),(.039,.002,.004),'navy',0)
        g.box((0,.03,.059),(.077,.002,.009),'orange',0)
    elif n=='crystal':
        for i in range(5):
            a=i*2.4;h=.48+i*.13
            p=(.276*cos(a),h,.276*sin(a))
            g.cylinder((.159*cos(a),0,.159*sin(a)),p,.173,'purple' if i%2 else 'teal',.15,6,2)
            g.cylinder(p,(.318*cos(a),h+.351,.318*sin(a)),.15,'#cb92fd' if i%2 else 'cyan',.004,6,2)
    elif n=='checkpoint':
        for x in (-3,3):
            g.box((x,2.2,0),(.35,4.4,.45),'navy');g.box((x,2.3,.235),(.12,3.6,.025),'cyan',.015,material=3)
        g.box((0,4.3,0),(6.3,.5,.45),'navy')
        for j in range(18):
            for i in range(2):
                g.box((-2.805+j*.33,4.186+.217*i,.24),(.321,.207,.04),'white' if (i+j)%2 else 'ink',0)
        for s in (-1,1):
            g.box((s*3,.419,0),(.676,.839,.797),'yellow')
            g.beam((s*3,3.177,0),(s*2.02,4.29,0),.157,'steel')
    elif n in ('jump-pad','teleporter'):
        g.cylinder((0,0,0),(0,.18,0),1.1,'navy',sides=12);g.ring((0,.21,0),.9,.055,'cyan',segments=24,material=3)
        for i in range(12):
            a=tau*i/12
            g.box((cos(a),.158,sin(a)),(.181,.153,.144),'steel',.02,Matrix.Rotation(-a,3,'Y'))
        if n=='teleporter':
            g.ring((0,1.336,0),1.012,.063,'purple','Z',28)
            for s in (-1,1):
                g.box((s*1.05,1.25,0),(.15,2.5,.4),'steel');g.box((s*.96,1.3,0),(.035,2,.27),'purple',.01,material=3)
        else:
            for z in (-.3,.2):
                g.beam((-.3,.22,z-.15),(0,.22,z+.15),.1,'yellow');g.beam((.3,.22,z-.15),(0,.22,z+.15),.1,'yellow')
    else:raise ValueError(n)
    return g
