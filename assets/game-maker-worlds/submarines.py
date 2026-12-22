"""Submarines of the maritime pack (MIT)."""
from math import sin, cos, pi
from mathutils import Matrix
from geometry import Mesh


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
