(function () {
    'use strict';

    // GLSL of the Orbit scene (WebGL2, global AuraOrbitShaders). The slow picture: SKY is painted once per size, BACK (planet and
    // rings) in horizontal strips a few times per second. The fast picture per frame: BLIT cross-fades two finished backdrops,
    // GRAIN draws the ring particles near the camera, MESH the station, ship and ice, SPRITE lights and signals.
    // Colours are linear until tone(); nothing changes from frame to frame without moving (no film grain, no camera sway).
    const COMMON = `#version 300 es
precision highp float;precision highp int;
const float PI=3.14159265;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 tone(vec3 c){c=max(c,0.);c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2));}
vec3 decode(vec3 c){return pow(c,vec3(2.2));}
`;
    const NOISE = `
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p,int n){float s=0.,a=.5;for(int i=0;i<n;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.52;}return s;}
`;
    // The camera: a pixel of the picture becomes a ray.
    const RAY = `
uniform vec2 uSize,uCentre;uniform float uFocal;uniform vec3 uEye,uRight,uUp,uForward,uSun;
vec3 ray(vec2 px){vec2 d=px-uCentre;return normalize(uRight*d.x+uUp*d.y+uForward*uFocal);}
`;
    // Angular speed of a ring radius relative to the camera; the same formula as drift() in orbit-stage.js.
    const DRIFT = `
uniform vec2 uPace;float drift(float r){return uPace.x*(pow(r,-1.5)-uPace.y)/uPace.y+uPace.x*.16;}
`;
    const FULL = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;

    // Night sky: near black, the dusty band of the galaxy, and a small moon. Stars are drawn over it as points.
    const SKY = COMMON + NOISE + `
uniform vec2 uSize;uniform vec4 uMoon;uniform vec3 uSunView;out vec4 o;
float band(vec2 p){return p.y-(.02+.36*p.x)-.035*sin(p.x*7.);}
void main(){vec2 px=gl_FragCoord.xy;vec2 p=vec2(px.x,uSize.y-px.y)/uSize.y;vec2 s=vec2(px.x,uSize.y-px.y)/uSize;
 vec2 w=vec2(fbm(p*2.3+3.,5),fbm(p*2.3+17.,5))-.5;float d=band(s+w*.10),core=exp(-pow(d/.115,2.)),wide=exp(-pow(d/.27,2.));
 float clouds=fbm(p*4.6+w*2.2,7),dust=smoothstep(.40,.74,fbm(p*5.4+w*2.8+40.,8)+.20*exp(-pow((d-.006)/.036,2.))),veil=fbm(p*1.7+60.,5);
 vec3 c=vec3(.0011,.0016,.0032)*(1.+1.1*veil);
 float right=smoothstep(.16,.50,s.x);
 vec3 glow=mix(vec3(.046,.058,.098),vec3(.118,.086,.066),smoothstep(.36,.66,clouds+w.x*.7));
 c+=(glow*core*pow(clouds,1.6)*1.9+vec3(.012,.017,.034)*wide*clouds)*(1.-.93*dust)*right;
 c+=vec3(.050,.017,.012)*core*smoothstep(.5,.85,fbm(p*3.+90.,5))*dust*right*.45;
 c+=vec3(.0025,.0045,.0095)*smoothstep(.45,.8,veil)*(1.-s.x)*.6;
 vec2 fine=floor(px/max(1.,uSize.y/1100.));float speck=hash(fine+.5);c+=mix(vec3(.55,.66,1.),vec3(1.,.80,.60),hash(fine+9.))*pow(max(0.,speck-.93)/.07,5.)*(core*(1.-.80*dust)*right*.30+wide*.045);
 vec2 m=(vec2(px.x,uSize.y-px.y)-uMoon.xy)/uMoon.z;float r2=dot(m,m);
 if(r2<1.35){vec3 n=vec3(m.x,-m.y,sqrt(max(0.,1.-r2)));vec2 q=n.xy*3.1/(1.+n.z)+uMoon.w;float hgt=fbm(q*2.6,6);vec2 e=vec2(.03,0.);
  vec3 b=normalize(n+vec3(hgt-fbm((q+e)*2.6,6),hgt-fbm((q+e.yx)*2.6,6),0.)*2.6);float l=max(0.,dot(b,uSunView)*1.1);
  vec3 moon=vec3(.34,.32,.31)*(.45+.95*fbm(q*1.3+5.,5))*l+vec3(.0035,.003,.0026);float a=smoothstep(1.+2.2/uMoon.z,1.-.4/uMoon.z,sqrt(r2));c=mix(c,moon,a);}
 o=vec4(tone(c*1.15)+(hash(px)-.5)/255.,1.);}`;

    const STAR_VS = `#version 300 es
precision highp float;layout(location=0) in vec4 aStar;layout(location=1) in vec4 aTint;uniform vec2 uSize;uniform float uScale;out vec3 vC;out float vS;
void main(){vec2 p=aStar.xy;gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0.,1.);float s=aStar.z*uScale;vS=max(3.,s*7.);gl_PointSize=vS;vC=aTint.rgb*aTint.a*min(1.,s);}`;
    const STAR = `#version 300 es
precision highp float;in vec3 vC;in float vS;uniform float uScale;out vec4 o;
void main(){vec2 p=(gl_PointCoord-.5)*vS/uScale;float d=dot(p,p);vec2 a=abs(p);float g=exp(-d*2.4)+.045*exp(-d*.42)+.05*(exp(-a.x*1.1-a.y*a.y*26.)+exp(-a.y*1.1-a.x*a.x*26.))*smoothstep(1.,2.4,vS/uScale/7.);o=vec4(vC*g,0.);}`;

    // Planet and rings. uTurn: turns of the cloud map per second, cycles of the cloud flow per second.
    const BACK = COMMON + RAY + DRIFT + `
uniform sampler2D uSky,uPlanet,uFlow,uRings,uSpeck;uniform float uTime,uIn,uOut;uniform vec2 uLat,uTurn;out vec4 o;
const vec3 FLAT=vec3(1.,1.055,1.);                                  // the planet is a little flattened: space is squeezed along its pole
vec4 ringAt(float r,float width){float u=(r-uIn)/(uOut-uIn);if(u<=0.||u>=1.)return vec4(0);return textureLod(uRings,vec2(u,.5),log2(max(1.,width/(uOut-uIn)*4096.)));}
vec3 clouds(vec3 n,out float relief){
 float lat=asin(clamp(n.y,-1.,1.)),lon=atan(n.x,n.z);vec2 uv=vec2(lon/PI-uTime*uTurn.x,(uLat.y-lat)/(uLat.y-uLat.x));
 vec2 f=(texture(uFlow,uv).rg-.5)*vec2(.0105,-.0105);float k=uTime*uTurn.y,a=fract(k),b=fract(k+.5),m=abs(a*2.-1.);
 vec2 ua=uv-f*(a-.5),ub=uv-f*(b-.5);vec3 c=mix(texture(uPlanet,ua).rgb,texture(uPlanet,ub).rgb,m);
 vec2 da=ua*vec2(9.,26.),db=ub*vec2(9.,26.)+.37;float d=mix(texture(uSpeck,da).g,texture(uSpeck,db).g,m)-.5,e=mix(texture(uSpeck,da*2.7).b,texture(uSpeck,db*2.7).b,m)-.5;
 float g=dot(c,vec3(.33));relief=(d*.6+e*.5)*(.25+.75*smoothstep(.95,.35,g));c=decode(c);c=mix(vec3(dot(c,vec3(.30,.55,.15))),c,.97);return c*(1.+relief*.70);}
void main(){vec2 px=gl_FragCoord.xy;vec3 d=ray(px),c=decode(texelFetch(uSky,ivec2(px),0).rgb)*.92;
 vec3 e=uEye*FLAT,v=d*FLAT;float vv=dot(v,v),m=dot(e,v)/vv,disc=m*m-(dot(e,e)-1.)/vv,tp=1e9;
 float close=sqrt(max(0.,dot(e,e)-m*m*vv));vec3 side=normalize(e-v*m);float sideLit=smoothstep(-.32,.30,dot(side,uSun));
 if(disc>0.){tp=-m-sqrt(disc);vec3 p=e+v*tp,n=normalize(p*FLAT);float nl=dot(n,uSun),nv=max(0.,-dot(n,d)),relief;vec3 albedo=clouds(p,relief);
  float day=smoothstep(-.045,.62,nl+relief*.10*smoothstep(.55,.0,nl));vec3 sun=mix(vec3(1.25,.52,.22),vec3(1.06,1.,.93),smoothstep(.0,.34,nl))*day;
  vec3 w=p/FLAT;float t=-w.y/uSun.y;if(t>0.){vec3 h=w+uSun*t;vec4 s=ringAt(length(h.xz),.012);sun*=1.-.80*s.a*smoothstep(0.,.05,t);}
  float edge=1.-nv;vec3 lit=albedo*sun*(1.22*mix(1.,pow(nv,.45),.55));
  vec3 haze=mix(vec3(.62,.72,.92),vec3(.98,.74,.52),smoothstep(.42,.02,nl));lit=mix(lit,haze*day*.80,pow(edge,4.2)*.62);
  lit+=albedo*vec3(.0045,.0055,.0085);c=mix(c,lit,clamp(sqrt(disc)*uFocal*.55,0.,1.));}
 else{float h=max(0.,close-1.);c+=vec3(.30,.47,.86)*sideLit*(exp(-h/.0030)*.36+exp(-h/.011)*.055);}
 float t=d.y<0.?-uEye.y/d.y:1e9;vec3 h=uEye+d*min(t,40.);float r=length(h.xz),foot=max(1e-5,length(vec2(dFdx(r),dFdy(r)))),area=max(length(dFdx(h.xz)),length(dFdy(h.xz)));
 if(t<tp&&t<40.&&r>uIn&&r<uOut){vec4 s=ringAt(r,foot);
  float th=atan(h.x,h.z)-drift(r)*uTime,fine=textureLod(uRings,vec2(fract(r*5.3),.5),log2(max(1.,foot*5.3*4096.))).a;s.a=clamp(s.a*(.74+.52*fine),0.,1.);
  vec2 g=vec2(th*9.,r*74.);float l0=log2(max(1.,max(area*9.,foot*74.)*512.)),streak=textureLod(uSpeck,g,l0).r-.5,grit=textureLod(uSpeck,g*vec2(6.,2.6)+.3,l0+2.2).b-.5,near=smoothstep(1.75,.62,t);
  s.rgb=mix(s.rgb,vec3(dot(s.rgb,vec3(.30,.55,.15))),.34);s.a=clamp(s.a*(1.-.45*near)*(1.+(streak*.8+grit*1.5)*near),0.,1.);s.rgb*=1.+(streak*.4+grit*.9)*near;
  float along=dot(h,uSun),off=length(h-uSun*along),shade=along<0.?smoothstep(.985,1.03,off):1.;
  float open=1.-exp(-3.5*s.a/(1.+2.2*abs(d.y)));vec3 light=decode(s.rgb)*vec3(1.02,.99,.95)*(.86*shade)*(1.-.64*near);
  light+=decode(s.rgb)*vec3(.050,.036,.026)*smoothstep(1.7,1.2,r)*(1.-shade*.5);
  c=mix(c,light,open*smoothstep(.02,.18,t));}
 o=vec4(tone(c)+(hash(px+.5)-.5)/255.,1.);}`;

    const BLIT = `#version 300 es
precision highp float;uniform sampler2D uA,uB;uniform float uMix;out vec4 o;void main(){ivec2 p=ivec2(gl_FragCoord.xy);o=vec4(mix(texelFetch(uA,p,0).rgb,texelFetch(uB,p,0).rgb,uMix),1.);}`;

    // Ring ice near the camera; every piece keeps its own orbital speed. Small ones are dots, larger ones turn through the
    // pictures of the ice atlas (4 shapes, 32 steps each, 16 x 8 cells), which are lit by the same sun.
    const GRAIN_VS = COMMON + DRIFT + `
layout(location=0) in vec4 aPlace;layout(location=1) in float aSeed;out vec2 vQ;flat out vec4 vCell;flat out float vStep;
uniform vec2 uSize,uCentre;uniform float uFocal,uTime,uWedge,uMid,uIn,uOut;uniform vec3 uEye,uRight,uUp,uForward,uSun,uWave;uniform sampler2D uRings;out vec4 vC;
void main(){float r=aPlace.x,a=mod(aPlace.y+drift(r)*uTime+uWedge,2.*uWedge)-uWedge+uMid;vec3 p=vec3(r*sin(a),aPlace.z,r*cos(a)),q=p-uEye;float z=dot(q,uForward),dist=length(q),size=aPlace.w*uFocal/max(z,.02)*2.*smoothstep(2.0,1.25,dist)*smoothstep(.10,.24,dist);
 vec4 ring=textureLod(uRings,vec2((r-uIn)/(uOut-uIn),.5),3.);
 float along=dot(p,uSun),off=length(p-uSun*along),shade=along<0.?smoothstep(.985,1.03,off):1.,big=smoothstep(3.,6.,size),glint=pow(.5+.5*sin(aSeed*91.+uTime*(.4+aSeed*1.7)),18.);
 vec3 c=mix(decode(ring.rgb),vec3(.66,.63,.60),.55)*mix((.30+1.5*pow(fract(aSeed*17.3),2.))*(1.+glint*2.6),1.25,big)*shade;
 if(uWave.z>0.){float w=length(p.xz-uWave.xy)-uWave.z;c+=vec3(.5,.75,1.)*exp(-w*w*1400.)*exp(-uWave.z*2.2)*1.4;}
 float k=clamp(size*size,0.,1.)*mix(step(fract(aSeed*7.7)*.7,ring.a),1.,big);vC=vec4(tone(c)*k,k);
 float turn=fract(aSeed*53.)+uTime*(fract(aSeed*29.)-.5)*.045,f=fract(turn)*32.,row=floor(aSeed*3.999)*32.;vec2 one=vec2(row+floor(f),row+mod(floor(f)+1.,32.));vCell=vec4(mod(one.x,16.),floor(one.x/16.),mod(one.y,16.),floor(one.y/16.));vStep=big>0.?fract(f):-1.;
 vec2 e=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vQ=e;float px=max(.9,size*.5+.5)*mix(1.,1.28,big);
 gl_Position=z<.05||k<.012?vec4(2.,2.,2.,1.):vec4((uCentre.x+uFocal*dot(q,uRight)/z+e.x*px)/uSize.x*2.-1.,(uCentre.y+uFocal*dot(q,uUp)/z+e.y*px)/uSize.y*2.-1.,0.,1.);}`;
    const GRAIN = `#version 300 es
precision highp float;in vec4 vC;in vec2 vQ;flat in vec4 vCell;flat in float vStep;uniform sampler2D uIce;out vec4 o;
void main(){vec2 q=vec2(vQ.x,-vQ.y)*.5+.5;vec2 dx=dFdx(q)/vec2(16.,8.),dy=dFdy(q)/vec2(16.,8.);
 if(vStep<0.){o=vC*smoothstep(1.,.45,dot(vQ,vQ));return;}
 vec2 a=(vCell.xy+q)/vec2(16.,8.),b=(vCell.zw+q)/vec2(16.,8.);a.y=1.-a.y;b.y=1.-b.y;dx.y=-dx.y;dy.y=-dy.y;
 vec4 s=mix(textureGrad(uIce,a,dx,dy),textureGrad(uIce,b,dx,dy),vStep);o=vec4(s.rgb*vC.rgb*1.35,s.a*vC.a);}`;

    // Solid things. A model has its own small camera; light and shadow come from the same sun as the planet.
    const MESH_VS = COMMON + `
layout(location=0) in vec3 aPos;layout(location=1) in float aOpen;layout(location=2) in vec3 aNormal;layout(location=3) in float aMaterial;layout(location=4) in vec2 aUV;
uniform mat4 uModel,uProj,uShadowM;uniform float uSpin;uniform int uCopies;out vec3 vP,vN;out vec4 vS;out vec2 vUV;out float vO;flat out int vM;
void main(){float a=uSpin+float(gl_InstanceID)*2.*PI/float(uCopies),c=cos(a),s=sin(a);mat3 r=mat3(c,0,-s,0,1,0,s,0,c);
 vec4 p=uModel*vec4(r*aPos,1.);vP=p.xyz;vN=mat3(uModel)*(r*aNormal);vUV=aUV*64.;vO=aOpen;vM=int(aMaterial+.5);vS=uShadowM*p;gl_Position=uProj*p;}`;
    const DEPTH = `#version 300 es
precision mediump float;void main(){}`;
    const MESH = COMMON + `
in vec3 vP,vN;in vec4 vS;in vec2 vUV;in float vO;flat in int vM;uniform vec3 uSun,uShine,uTint;uniform highp sampler2DShadow uShadow;uniform float uShadowOn,uGlow,uBlink,uPower,uGain;out vec4 o;
// Plates with dark joints; id is a random number per plate. The joints fade out before they get finer than a pixel.
float plates(vec2 p,vec2 cell,out float id){vec2 q=p/cell,f=fract(q)*cell,w=fwidth(p)+1e-5;id=hash(floor(q)+17.);vec2 g=smoothstep(vec2(.0012),vec2(.0012)+w,min(f,cell-f));float fade=clamp(.35*min(cell.x/w.x,cell.y/w.y)-.4,0.,1.);id=mix(.5,id,fade);return mix(1.,mix(.66,1.,g.x*g.y),fade);}
void main(){vec3 n=normalize(vN),v=normalize(-vP),base=vec3(.60,.59,.57),glow=vec3(0);float id=.5,line=1.,rough=.5,metal=0.;
 if(vM==0){float small;line=plates(vUV,vec2(.0654,.050),id);line*=mix(1.,plates(vUV,vec2(.0218,.0125),small),step(.72,id));base=vec3(.74,.73,.705)*(.86+.18*id);base=mix(base,vec3(.44,.45,.47),step(.90,fract(id*7.7)));base=mix(base,vec3(.62,.36,.20),step(.965,fract(id*31.7)));}
 else if(vM==1){line=plates(vUV,vec2(.026,.020),id);base=vec3(.120,.124,.135)*(.7+.6*id);rough=.38;}
 else if(vM==11){line=plates(vUV,vec2(.040,.030),id);base=vec3(.30,.30,.31)*(.8+.4*id);}
 else if(vM==2){base=vec3(.80,.52,.18);rough=.30;metal=.8;}
 else if(vM==5){float w=fwidth(vUV.y),s=smoothstep(0.,.003+w,abs(fract(vUV.y*46.)-.5)/46.);base=vec3(.78,.79,.80)*mix(.8,1.,s);rough=.35;}
 else if(vM==3){vec2 q=fract(vUV),w=fwidth(vUV),e=min(q,1.-q);float g=smoothstep(.02,.02+w.x,e.x)*smoothstep(.02,.02+w.y,e.y);g=mix(.86,g,clamp(.5/max(w.x,w.y)-.4,0.,1.));id=hash(floor(vUV));base=mix(vec3(.24,.24,.25),vec3(.022,.040,.125)*(.75+.5*id),g);rough=.42;metal=.15;}
 else if(vM==4){id=hash(floor(vUV)+3.);glow=mix(vec3(1.,.56,.22),vec3(1.,.74,.44),fract(id*5.3))*(.22+.62*fract(id*13.7))*step(.20,id)*uGlow;base=vec3(.03,.035,.045);rough=.12;}
 else if(vM==6){glow=vec3(3.2,.16,.08)*uBlink;base=vec3(.2,.03,.02);}
 else if(vM==7){glow=vec3(.12,2.2,.75)*(.35+.65*uBlink);base=vec3(.02,.2,.08);}
 else if(vM==8){base=vec3(.55,.50,.44);glow=vec3(1.0,.60,.28)*.55*uGlow;}
 else if(vM==9){glow=vec3(.55,.95,1.6)*(.3+3.*uPower);base=vec3(.02);}
 else{base=uTint;rough=.62;}
 float lit=max(dot(n,uSun),0.);if(uShadowOn>0.&&lit>0.){vec3 s=vS.xyz*.5+.5;s.z-=.0016+.0030*(1.-lit);vec2 px=vec2(1./1024.);float k=0.;for(int i=0;i<4;i++)k+=texture(uShadow,vec3(s.xy+vec2(i&1,i>>1)*px-px*.5,s.z));lit*=k*.25;}
 float open=mix(.22,1.,vO);vec3 h=normalize(uSun+v);float nh=max(dot(n,h),0.),nv=max(dot(n,v),.02),al=rough*rough,a2=al*al,dd=nh*nh*(a2-1.)+1.,D=a2/(PI*dd*dd),f0=mix(.04,.6,metal),F=f0+(1.-f0)*pow(1.-max(dot(h,v),0.),5.);
 vec3 spec=mix(vec3(1.),base*1.6,metal)*D*F*.25/(nv*.6+.4)*lit*(vM==3?.22:1.);
 vec3 shine=vec3(.115,.082,.058)*pow(max(0.,dot(n,uShine)*.5+.5),1.6)*open,sky=vec3(.0085,.0125,.022)*open*(.7+.5*n.y);
 vec3 c=base*line*(lit*vec3(2.35,2.21,2.02)*mix(.55,1.,open)+shine+sky)+spec*vec3(1.5,1.42,1.3)+glow;
 o=vec4(tone(c*uGain),1.);}`;

    // Camera-facing quads: lights, engine trails, signals. kind 0 soft light, 1 star light, 2 trail, 3 circle, 4 wave: only on the
    // rings and not behind the planet (uAxes: right and away in the ring plane, uWave: centre and half size).
    const SPRITE_VS = `#version 300 es
precision highp float;layout(location=0) in vec4 aBox;layout(location=1) in vec4 aColour;layout(location=2) in vec2 aKind;uniform vec2 uSize;out vec2 vP;out vec4 vC;out float vR;flat out int vK;
void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vP=q;vC=aColour;vK=int(aKind.y+.5);vR=aBox.z;float c=cos(aKind.x),s=sin(aKind.x);vec2 p=aBox.xy+mat2(c,s,-s,c)*(q*aBox.zw);gl_Position=vec4(p.x/uSize.x*2.-1.,1.-p.y/uSize.y*2.,0.,1.);}`;
    const SPRITE = `#version 300 es
precision highp float;in vec2 vP;in vec4 vC;in float vR;flat in int vK;uniform vec4 uAxes;uniform vec3 uWave;out vec4 o;
void main(){float d=dot(vP,vP),g=0.;if(vK==0)g=exp(-d*5.5)*(1.-smoothstep(.7,1.,d));
 else if(vK==1){vec2 a=abs(vP);g=(exp(-d*34.)+.28*exp(-d*7.)+.55*(exp(-a.x*5.-a.y*a.y*2600.)+exp(-a.y*7.-a.x*a.x*2600.)))*(1.-smoothstep(.6,1.,d));}
 else if(vK==2){float x=vP.x*.5+.5;g=x*x*exp(-vP.y*vP.y*6.)*(1.-smoothstep(.96,1.,x))*(1.-smoothstep(.7,1.,abs(vP.y)));}
 else if(vK==4){float r=sqrt(d);g=exp(-pow((r-.80)/.10,2.))*(1.-smoothstep(.92,1.,r))+.22*r*smoothstep(.82,.74,r);
  vec2 at=uWave.xy+(uAxes.xy*vP.x-uAxes.zw*vP.y)*uWave.z;float far=length(at),away=dot(at,uAxes.zw),side=abs(dot(at,uAxes.xy));g*=smoothstep(1.27,1.36,far)*(1.-smoothstep(2.62,2.74,far))*(1.-smoothstep(1.03,.99,side)*step(0.,away));}
 else{float r=sqrt(d),w=1.6/vR;g=smoothstep(w*2.4,0.,abs(r-.94))+.16*smoothstep(.55,.94,r)*step(r,.94);}
 o=vec4(vC.rgb*g,0.);}`;
    // A finished picture of a model onto the screen (premultiplied).
    const COPY_VS = `#version 300 es
precision highp float;uniform vec4 uBox;uniform vec2 uPart;out vec2 vT;void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);vT=q*uPart;gl_Position=vec4(mix(uBox.xy,uBox.zw,q),0.,1.);}`;
    const COPY = `#version 300 es
precision highp float;in vec2 vT;uniform sampler2D uMap;out vec4 o;void main(){o=texture(uMap,vT);}`;

    window.AuraOrbitShaders = Object.freeze({ FULL, SKY, STAR_VS, STAR, BACK, BLIT, GRAIN_VS, GRAIN, MESH_VS, MESH, DEPTH, SPRITE_VS, SPRITE, COPY_VS, COPY });
}());
