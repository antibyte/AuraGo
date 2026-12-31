(function () {
    'use strict';

    // Shaders of the Night Sketchbook. PAPER is the sheet itself: indigo drafting paper with fibres, folds and a printed
    // grid, the ink picture on top and the light of the bulb flower. SPRITE draws the cut-out drawings and the few computed
    // things (rope, water, moon phase, glow) in one batch. All colours are plain screen colours: this is a drawing.

    const FULL = `#version 300 es
void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }`;

    const PAPER = `#version 300 es
precision highp float;
uniform sampler2D uGrain,uInk,uMoments;
uniform vec2 uRes,uFold;
uniform vec3 uBase,uPointer;
uniform vec4 uBulb;
uniform float uUnit,uDpr,uReveal,uGrid;
out vec4 o;
float rule(float v,float cell){ float d=abs(fract(v/cell+.5)-.5)*cell*uUnit; return 1.-smoothstep(.30,1.05,d); }
float fold(float d,float n){ return exp(-abs(d)/10.)*(d>0.?.055:-.060)+exp(-d*d*2.4)*.085*(.35+n); }
void main(){
  vec2 p=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y),q=p/uUnit;
  vec3 g=texture(uGrain,p/(512.*max(1.,floor(uDpr+.01)))).rgb;
  float broad=texture(uGrain,q/2300.+.13).r-.5,worn=texture(uGrain,q/760.+.4).r;
  float value=1.+broad*.30+(g.r-.5)*.05+(g.b-.5)*.17;
  vec3 c=uBase*value+vec3(.020,.032,.052)*g.g*1.35;
  float print=.72+.56*g.b;
  c+=vec3(.42,.62,1.)*(max(rule(q.x,13.),rule(q.y,13.))*.058+max(rule(q.x,65.),rule(q.y,65.))*.060)*print*uGrid;
  float bend=sin(q.y*.013)*1.1+sin(q.x*.017)*.9;
  float f=fold(q.x-uFold.x+bend,worn)+fold(q.y-uFold.y+bend,worn)+fold(q.x-uFold.x*2.+bend,worn);
  c*=1.+f*2.1;
  vec2 e=min(p,uRes-p)/uUnit;
  c*=mix(.76,1.,smoothstep(-40.,260.,e.x))*mix(.80,1.,smoothstep(-40.,230.,e.y));
  float desk=exp(-dot(q-uPointer.xy,q-uPointer.xy)/90000.)*uPointer.z;
  c*=1.+desk*.20;
  vec2 b=q-uBulb.xy; float r=length(b);
  float light=uBulb.z*(exp(-r*r/(uBulb.w*uBulb.w*.16))*.55+exp(-r*r/(uBulb.w*uBulb.w))*.38);
  c+=vec3(.86,.55,.20)*light*(.62+.38*g.b);
  vec4 ink=texture(uInk,p/uRes);
  float m=texture(uMoments,p/uRes).r,shown=uReveal>=1.?1.:smoothstep(m,m+.012,uReveal);
  float fresh=uReveal>=1.?0.:shown*(1.-smoothstep(0.,.10,uReveal-m));
  ink*=shown*(.90+.16*g.b);
  c=c*(1.-ink.a)+ink.rgb*(1.+fresh*.35)*mix(vec3(1.),vec3(1.12,1.04,.90),min(light*1.6,1.));
  o=vec4(c+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.,1.);
}`;

    const SPRITE_VS = `#version 300 es
layout(location=0) in vec2 aAt; layout(location=1) in vec2 aUv; layout(location=2) in vec4 aCol; layout(location=3) in float aKind;
uniform vec2 uSize;
out vec2 vUv; out vec4 vCol; flat out int vKind;
void main(){ vUv=aUv; vCol=aCol; vKind=int(aKind+.5); vec2 p=aAt/uSize*2.-1.; gl_Position=vec4(p.x,-p.y,0.,1.); }`;

    // Kinds: 0 drawing, 1 label, 2 glow, 3 glint, 4 stroke, 5 rope, 6 water, 7 moon, 8 dot.
    const SPRITE = `#version 300 es
precision highp float;
uniform sampler2D uAtlas,uTags;
uniform vec2 uNight;
uniform vec3 uLight;
in vec2 vUv; in vec4 vCol; flat in int vKind;
out vec4 o;
void main(){
  vec2 uv=vUv; vec4 v=vCol; vec2 w=fwidth(uv);
  if(vKind==0){ o=texture(uAtlas,uv); o.rgb*=v.rgb*uLight; o*=v.a; }
  else if(vKind==1){ o=texture(uTags,uv)*v.a; o.rgb*=v.rgb; }
  else if(vKind==2){ float d=dot(uv,uv),a=max(0.,exp(-d*3.4)-.0334)*v.a; o=vec4(v.rgb*a,0.); }
  else if(vKind==3){ vec2 a=abs(uv); float s=pow(a.x,.5)+pow(a.y,.5); o=vec4(v.rgb,0.)*(1.-smoothstep(.80,1.,s))*v.a; }
  else if(vKind==4){ float a=(1.-smoothstep(1.-w.x*1.4,1.,abs(uv.x)))*(1.-smoothstep(1.-w.y*1.4,1.,abs(uv.y)))*v.a; o=vec4(v.rgb*a,a); }
  else if(vKind==5){
    float s=fract(uv.y/6.4+uv.x*.42),strand=smoothstep(0.,.22,s)*(1.-smoothstep(.74,1.,s)),side=1.-uv.x*uv.x*.45;
    vec3 c=mix(vec3(.38,.25,.10),vec3(.98,.87,.63),strand)*side; float edge=1.-smoothstep(1.-w.x*1.4,1.,abs(uv.x));
    c=mix(c,vec3(.02,.10,.29),smoothstep(.70,.86,abs(uv.x))); o=vec4(c*uLight,1.)*edge*v.a;
  }
  else if(vKind==6){
    float top=1.-v.r+sin(uv.x*7.+v.g)*.018+sin(uv.x*13.-v.g*1.4)*.010,in_=smoothstep(top-w.y,top+w.y,uv.y);
    float crest=1.-smoothstep(.018,.018+w.y*1.5,abs(uv.y-top)),wave=smoothstep(.80,.95,sin((uv.y-top)*46.+sin(uv.x*9.+v.g)*1.6))*smoothstep(top+.06,top+.14,uv.y);
    vec3 c=mix(vec3(.31,.51,.79),vec3(.52,.71,.92),wave*.8); float a=in_*.86; o=vec4(c*a,a); o=mix(o,vec4(.96,.92,.80,1.),crest*.95); o*=v.a;
  }
  else if(vKind==7){
    vec4 lit=texture(uAtlas,uv),dark=texture(uAtlas,uv+uNight);
    float chord=sqrt(max(0.,1.-v.g*v.g)),k=cos(v.b*6.28318),edge=v.b<.5?v.r-k*chord:-k*chord-v.r;
    float hatch=sin((v.r+v.g)*105.)*.5+.5,m=smoothstep(-.045,.045,edge+(hatch-.5)*.075);
    o=mix(dark,lit,m); o.rgb*=uLight; o*=v.a;
  }
  else { float d=length(uv),a=(1.-smoothstep(1.-fwidth(d)*1.4,1.,d))*v.a; o=vec4(v.rgb*a,a); }
}`;

    window.AuraNightSketchbookShaders = { FULL, PAPER, SPRITE_VS, SPRITE };
})();
