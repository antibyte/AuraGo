(function () {
    'use strict';

    // Programs of the paper theatre: one for the printed backdrop, one for the cut-outs in front of it.
    // Kinds of a cut-out quad: 0 picture, 1 its shadow, 2 pupil and lid of a blank eye, 3 plain ellipse, 4 rope, 5 light beam.

    const FULL = `#version 300 es
    void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); gl_Position=vec4(p,0.,1.); }`;

    const BACKDROP = `#version 300 es
    precision highp float;
    uniform vec2 uRes; uniform float uUnit,uTime,uSweep,uFloor,uSeed; uniform vec2 uCentre; uniform vec4 uMode; uniform vec3 uPink,uYellow,uBlue,uRed; uniform sampler2D uGrain;
    out vec4 o;
    const float TAU=6.2831853; const vec3 INK=vec3(.086,.062,.055),PAPER=vec3(.985,.957,.894);
    float px;
    float hash(float n){ return fract(sin(n*127.1+uSeed)*43758.5453); }
    mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
    // Printed halftone: how much of this place the dots of a screen cover.
    float dots(vec2 p,float cell,float turn,float cover){ vec2 g=fract(rot(turn)*p/cell)-.5; float r=sqrt(clamp(cover,0.,1.))*.70,w=px/cell; return cover<=.004?0.:smoothstep(w,-w,length(g)-r); }
    float band(float x,float w){ float f=fract(x); return clamp(min((f-.5)/w,(1.-f)/w)+.5,0.,1.)*step(.25,f)+clamp(.5-f/w,0.,1.)*step(f,.25); }

    vec3 rays(vec2 p,float t){
        vec2 d=p-uCentre; float r=length(d),N=15.,a=atan(d.y,d.x)/TAU*N+t*.055,w=px*N/(TAU*max(r,1.)),b=band(a,w),i=floor(a-.25);   // one number per pink ray, changed in the middle of the yellow one
        float shift=hash(mod(i,N))*2.,ring=floor(r/240.+shift),turquoise=step(.74,hash(mod(i,N)*3.7+ring*1.3))*step(200.,(ring-shift)*240.);
        vec3 warm=mix(uYellow,uRed,dots(p,9.,.32,smoothstep(520.,40.,r)*.72+.03));
        vec3 cold=mix(mix(uPink,uBlue,turquoise),INK,dots(p,8.,.78,.05+.10*smoothstep(200.,1200.,r))*.55);
        return mix(warm,cold,b);
    }
    vec3 swirl(vec2 p,float t){
        vec2 d=p-uCentre; float r=length(d)+1.,a=atan(d.y,d.x)/TAU*6.+log(r)*1.55-t*.10,w=px*6./(TAU*r)+px*1.6/r,b=band(a,w),f=fract(a);
        vec3 one=mix(uBlue,INK,dots(p,8.,.5,(1.-smoothstep(.0,.42,f))*.42)*.8),two=mix(uRed,uYellow,dots(p,10.,.2,smoothstep(.5,1.,f)*.85));
        return mix(one,two,b);
    }
    vec3 waves(vec2 p,float t){
        float y=p.y+24.*sin(p.x/96.+t*.35)+9.*sin(p.x/37.-t*.2),b=band(y/148.,px/148.); vec2 g=vec2(p.x+t*9.,p.y); float row=floor(g.y/150.); g.x+=mod(row,2.)*80.;
        vec2 q=(fract(g/vec2(160.,150.))-.5)*vec2(160.,150.); float ball=smoothstep(px,-px,length(q)-38.),shade=smoothstep(px,-px,length(q-vec2(8.,10.))-38.);
        vec3 c=mix(uYellow,mix(uPink,uYellow,dots(p,9.,.4,.12)),b);
        c=mix(c,INK,shade*(1.-ball)*band((p.x+p.y)/7.,px/7.)*.85);
        return mix(c,mix(uBlue,PAPER,dots(p,8.,.6,smoothstep(26.,-26.,q.x+q.y)*.55)),ball);
    }
    vec3 tunnel(vec2 p,float t){
        vec2 d=p-uCentre; float r=length(d)+.5,u=atan(d.y,d.x)/TAU*22.+.35*sin(log(r)*3.-t*.3),v=log(r)*3.5-t*.16,wu=px*22./(TAU*r),wv=px*3.5/r,a=band(u*.5,wu*.5),b=band(v*.5,wv*.5),k=a+b-2.*a*b;
        vec3 light=mix(uYellow,uRed,dots(p,9.,.3,fract(v)*.5)),dark=mix(uPink,INK,dots(p,8.,.7,.08+.30*(1.-fract(v)))*.7);
        return mix(light,dark,k);
    }
    vec3 scene(float m,vec2 p){ return m<.5?rays(p,uTime):m<1.5?waves(p,uTime):m<2.5?swirl(p,uTime):tunnel(p,uTime); }

    void main(){
        px=1./uUnit; vec2 p=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)*px,size=uRes*px; vec3 g=texture(uGrain,p/190.).rgb,g2=texture(uGrain,p/71.+.37).rgb; vec3 c;
        if(uSweep<=0.) c=scene(uMode.x,p); else {                       // the next backdrop is pushed in, its edge is torn
            float e=mix(-70.,size.x+70.,uSweep)+20.*sin(p.y/83.+uMode.z*9.)+9.*sin(p.y/23.)+(g2.r-.5)*26.,d=p.x-e;
            if(d<0.) c=scene(uMode.y,p); else { c=scene(uMode.x,p); if(d<13.+(g.b-.5)*9.) c=PAPER*(.93+.07*g.r); else c=mix(c,INK,.42*smoothstep(46.,13.,d)); }
        }
        float corner=length((p-size*.5)/size*vec2(1.,1.1))*1.5; c=mix(c,INK,dots(p,7.,.9,smoothstep(.62,1.35,corner)*.34)*.8);
        float ground=uFloor-26.+4.*sin(p.x/61.)+2.5*sin(p.x/17.+1.)+(g2.r-.5)*5.;    // the boards are a torn strip of newspaper
        if(p.y>ground-9.){ float d=p.y-ground; vec3 news=PAPER*(.95+.05*g.r); float line=floor(d/6.5),column=floor(p.x/118.),gap=step(8.,mod(p.x,118.)),word=step(.24,hash(floor(p.x/9.)+line*31.+column));
            news=mix(news,INK,step(.42,fract(d/6.5))*step(fract(d/6.5),.42+.36)*gap*word*step(3.,d)*.62); c=d<0.?mix(c,INK,.34*smoothstep(-9.,0.,d)):d<2.2?PAPER:news; }
        c=mix(c,PAPER,g.g*.13); c*=1.+(g.b-.5)*.10+(g.r-.5)*.06; o=vec4(c,1.);
    }`;

    const SPRITE_VS = `#version 300 es
    layout(location=0) in vec2 aPos; layout(location=1) in vec2 aUv; layout(location=2) in vec4 aColour; layout(location=3) in vec3 aMore;
    uniform vec2 uSize; out vec2 vUv; out vec4 vColour; out vec2 vPlace; flat out int vKind;
    void main(){ gl_Position=vec4(aPos.x/uSize.x*2.-1.,1.-aPos.y/uSize.y*2.,0.,1.); vUv=aUv; vColour=aColour; vPlace=aMore.yz; vKind=int(aMore.x+.5); }`;

    const SPRITE = `#version 300 es
    precision highp float;
    uniform sampler2D uAtlas; uniform vec3 uLight; uniform float uTime; in vec2 vUv; in vec4 vColour; in vec2 vPlace; flat in int vKind; out vec4 o;
    const vec3 INK=vec3(.086,.062,.055),PAPER=vec3(.985,.957,.894);
    void main(){
        if(vKind==0){ vec4 c=texture(uAtlas,vUv,-.35); o=vec4(c.rgb*vColour.rgb*uLight,c.a)*vColour.a; return; }
        if(vKind==1){ float a=texture(uAtlas,vUv,2.4).a*vColour.a; o=vec4(INK*a*.6,a); return; }
        if(vKind==2){                                                    // vColour: gaze x, gaze y, lid 0..1, size of the iris; vPlace: 1 = half width of the eye
            vec4 c=texture(uAtlas,vUv); float white=smoothstep(.945,.99,c.b/max(c.a,.01))*c.a,w=fwidth(vPlace.x)*1.2; vec2 d=vPlace-vColour.xy; float r=length(d)/vColour.a,a=atan(d.y,d.x);
            float iris=smoothstep(1.+w/vColour.a,1.-w/vColour.a,r),fibre=.5+.5*sin(a*26.+sin(a*7.)*2.),pupil=smoothstep(.52+w,.52-w,r),rim=smoothstep(.72,1.,r);
            vec3 k=mix(vec3(.62,.60,.57),vec3(.30,.28,.27),fibre*.75); k=mix(k,INK,rim*.9); k=mix(k,INK,pupil); k=mix(k,vec3(1.),smoothstep(.24+w,.24-w,length(d/vColour.a-vec2(-.34,-.36))));
            float lid=vColour.z*1.5-.72,at=vPlace.y-lid+.22*vPlace.x*vPlace.x,shut=vColour.z>.01?smoothstep(w,-w,at):0.,line=smoothstep(.085+w,.085-w,abs(at))*step(.01,vColour.z);
            vec3 skin=mix(PAPER*.93,INK,.34*smoothstep(.35,.65,.5+.5*sin(vPlace.y*52.+vPlace.x*vPlace.x*14.))*smoothstep(-.9,.1,at+.5));
            vec3 q=mix(k,skin,shut); q=mix(q,INK,line); float alpha=white*max(iris,max(shut,line)); o=vec4(q*uLight*alpha,alpha)*1.; return; }
        if(vKind==3){ float r=length(vPlace),w=fwidth(r),a=smoothstep(1.+w*.5,1.-w,r)*vColour.a; o=vec4(vColour.rgb*uLight*a,a); return; }
        if(vKind==4){                                                    // twisted rope with the paper edge of a cut-out
            float v=vPlace.x,w=fwidth(v),t=fract(vPlace.y/9.+v*.42),edge=smoothstep(1.,1.-w*1.5,abs(v)),core=smoothstep(.62+w,.62-w,abs(v));
            vec3 c=mix(PAPER*.86,INK,max(smoothstep(.16,.04,t),smoothstep(.9,.98,t))); c=mix(c,INK,smoothstep(.1,.62,v)*.42); c=mix(PAPER,c,core); c=mix(c,INK,smoothstep(.10,.0,abs(abs(v)-.62))*.8); o=vec4(c*uLight,1.)*edge*vColour.a; return; }
        float v=abs(vPlace.x),w=fwidth(vPlace.x),edge=smoothstep(1.,1.-w*2.,v),stripe=step(.5,fract(vPlace.y*7.-uTime*1.6)); vec3 c=mix(vColour.rgb,PAPER,stripe*.55); c=mix(c,INK,smoothstep(.93-w,.93,v)*.9); o=vec4(c,1.)*edge*vColour.a;
    }`;

    window.AuraPaperTheatreShaders = Object.freeze({ FULL, BACKDROP, SPRITE_VS, SPRITE });
})();
