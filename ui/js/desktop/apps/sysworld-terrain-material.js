import * as THREE from 'three';
// Ground of the island: three's standard material (lights, shadows, environment) with albedo, normal, roughness and
// occlusion computed from the shared material sets. World space, metres, sea level y = 0.
// SW_Q 0..3 = low..ultra. SW_BOULDER: loose rocks, which take their normal from the mesh and are rock everywhere.

const VERTEX_PARS = `
attribute vec4 swShade;
varying vec3 vSwPos;varying vec3 vSwNormal;varying vec4 vSwShade;`;

const VERTEX_MAIN = `
#include <begin_vertex>
{
  vec4 swWorld=vec4(position,1.0);vec3 swNormal=normal;
  #ifdef USE_INSTANCING
  swWorld=instanceMatrix*swWorld;swNormal=mat3(instanceMatrix)*swNormal;
  #endif
  vSwPos=(modelMatrix*swWorld).xyz;vSwNormal=mat3(modelMatrix)*swNormal;vSwShade=swShade;
}`;

const PARS = `
varying vec3 vSwPos;varying vec3 vSwNormal;varying vec4 vSwShade;
uniform highp sampler2DArray swColor;uniform highp sampler2DArray swDetail;
uniform sampler2D swNoise,swSurface,swMasks,swAux;
uniform vec3 swXf;uniform float swTime;
uniform int swAxes;   // always 3; a bound the compiler does not know keeps it from unrolling the loop over the planes
vec3 swAlbedo,swN,swBase;float swRough,swAO;
vec3 swDx,swDy;

struct SwTex{vec3 col;float h;vec2 n;float rough;float ao;};

SwTex swFetch(float layer,vec2 uv,vec2 dx,vec2 dy){
  vec4 c=textureGrad(swColor,vec3(uv,layer),dx,dy),d=textureGrad(swDetail,vec3(uv,layer),dx,dy);
  return SwTex(c.rgb,c.a,d.xy*2.0-1.0,d.z,d.w);
}
vec4 swNoiseAt(vec2 p,float scale){return textureGrad(swNoise,p*scale,swDx.xz*scale,swDy.xz*scale);}
// Two copies of a set at random offsets, chosen by a slow noise: no repetition, crisp hand-over along the relief.
SwTex swRand(float layer,vec2 uv,vec2 dx,vec2 dy){
#if SW_Q==0
  return swFetch(layer,uv,dx,dy);
#else
  float k=textureGrad(swNoise,uv*0.043,dx*0.043,dy*0.043).r*9.0,i=floor(k),f=k-i;
  vec2 a=fract(sin(vec2(3.0,7.0)*(i+1.0))*43.7),b=fract(sin(vec2(3.0,7.0)*(i+2.0))*43.7);
  // This is inlined into the shader a few dozen times: every fetch less here saves seconds of compiling.
  SwTex s=swFetch(layer,uv+(f>0.7?b:a),dx,dy);
  if(f<0.3||f>0.7)return s;
  SwTex t=swFetch(layer,uv+b,dx,dy);
  float m=smoothstep(0.38,0.62,f+(t.h-s.h)*0.45);
  return SwTex(mix(s.col,t.col,m),mix(s.h,t.h,m),mix(s.n,t.n,m),mix(s.rough,t.rough,m),mix(s.ao,t.ao,m));
#endif
}
float swLum(vec3 c){return dot(c,vec3(0.2126,0.7152,0.0722));}
vec3 swMean(float layer){return textureLod(swColor,vec3(0.5,0.5,layer),16.0).rgb;}

// A set projected from the three axes; bump is the world-space normal offset.
struct SwRock{vec3 col;float h;float rough;float ao;vec3 bump;};
void swPlane(inout SwRock r,int axis,float w,float layer,vec3 p,float tile){
  vec2 uv,dx,dy;
  if(axis==0){uv=vec2(p.z,-p.y);dx=vec2(swDx.z,-swDx.y);dy=vec2(swDy.z,-swDy.y);}
  else if(axis==1){uv=p.xz;dx=swDx.xz;dy=swDy.xz;}
  else{uv=vec2(p.x+7.3,-p.y);dx=vec2(swDx.x,-swDx.y);dy=vec2(swDy.x,-swDy.y);}
  SwTex t=swRand(layer,uv/tile,dx/tile,dy/tile);
  r.col+=t.col*w;r.h+=t.h*w;r.rough+=t.rough*w;r.ao+=t.ao*w;
  r.bump+=(axis==0?vec3(0.0,t.n.y,t.n.x):axis==1?vec3(t.n.x,0.0,-t.n.y):vec3(t.n.x,t.n.y,0.0))*w;
}
SwRock swTri(float layer,vec3 p,float tile,vec3 w){
  SwRock r=SwRock(vec3(0.0),0.0,0.0,0.0,vec3(0.0));
  for(int i=0;i<swAxes;i++)if(w[i]>0.0)swPlane(r,i,w[i],layer,p,tile);
  return r;
}
vec3 swWeights(vec3 n){
  vec3 w=abs(n);w*=w;w*=w;w/=w.x+w.y+w.z;
  w=max(w-0.09,0.0);return w/(w.x+w.y+w.z);
}

void swSurfaceShade(){
  vec3 p=vSwPos;swDx=dFdx(p);swDy=dFdy(p);
  float dist=length(cameraPosition-p);
  vec2 uv=(p.xz-swXf.xy)*swXf.z+0.5;
#ifdef SW_BOULDER
  vec3 N=normalize(vSwNormal);
  vec3 masks=vec3(1.0,0.0,0.0),surf=vec3(0.5,0.5,0.85),aux=vec3(0.0);float crev=0.0;
#else
  vec2 ragged=(vec2(texture(swNoise,p.xz*0.021).r,texture(swNoise,p.xz*0.021+0.41).g)-0.5)*7.0+(texture(swNoise,p.xz*0.11).rg-0.5)*1.6;
  vec3 surf=texture(swSurface,uv).rgb,masks=texture(swMasks,uv+ragged*swXf.z).rgb,aux=texture(swAux,uv).rgb;
  vec2 nxz=surf.rg*2.0-1.0;
  vec3 N=normalize(vec3(nxz.x,sqrt(max(1.0-dot(nxz,nxz),0.02)),nxz.y)+vSwShade.xyz*2.0);
  // Faces take their direction from the mesh that carries the rock forms, flats from the finer baked map.
  vec3 Ng=normalize(vSwNormal);
  N=normalize(mix(N,Ng,smoothstep(0.12,0.45,1.0-Ng.y)));
  float crev=vSwShade.w;
#endif
  vec4 nBig=swNoiseAt(p.xz,0.0041),nMid=swNoiseAt(p.xz+31.0,0.019),nFine=swNoiseAt(p.xz+p.y*0.63,0.117);
#ifdef SW_BOULDER
  vec3 Ng=N;
#endif
  float slope=1.0-N.y,line=p.y+(nFine.r-0.5)*0.55+(nMid.r-0.5)*0.4;

  // How much of each ground there is, before their relief decides the outline.
  float sea=smoothstep(0.12,-0.5,line-0.05);
  float shore=smoothstep(1.9,0.7,line)*(1.0-smoothstep(0.05,0.28,masks.b));
  float rockW=max(smoothstep(0.17,0.34,slope+(nMid.g-0.5)*0.22+(nFine.g-0.5)*0.1),smoothstep(0.35,0.75,masks.r+(nFine.r-0.5)*0.5));
  rockW=max(rockW,shore*(1.0-sea));
  // a beach is sand up to its rim, not a mixture that thins out over metres
  float sandW=smoothstep(0.03,0.26,masks.b+(nFine.r-0.5)*0.12)*(1.0-smoothstep(0.1,0.3,slope))*smoothstep(2.7,1.9,line);
  float soilW=(1.0-sandW)*clamp(smoothstep(0.60,0.76,nMid.r+(nFine.g-0.5)*0.4)*0.75+(1.0-masks.g)*0.18+smoothstep(0.12,0.25,slope)*0.25,0.0,1.0);
  float grassW=(1.0-sandW)*clamp(0.55+masks.g*0.6+(nMid.g-0.5)*0.5,0.0,1.0);

  vec3 col=vec3(0.0),bump=vec3(0.0);float rough=0.9,ao=1.0;

  // ---- limestone ----
  float rockScore=-9.0;vec3 rockCol=vec3(0.0),rockBump=vec3(0.0);float rockRough=0.9,rockAo=1.0,ledge=0.0;
  if(rockW>0.01){
    vec3 wq=p;
    // The projection follows the triangle that is really there, so no face is ever seen edge-on by its texture.
    vec3 face=normalize(cross(swDx,swDy));
    vec3 tw=swWeights(normalize(mix(face,Ng,0.2)));
    float setB=smoothstep(0.47,0.55,nBig.r+(nMid.a*0.0+nMid.r-0.5)*0.35);
    setB=max(setB,smoothstep(1.9,0.6,line));
    SwRock a=SwRock(vec3(0.0),0.0,0.0,0.0,vec3(0.0)),b=a;
    if(setB<0.99)a=swTri(0.0,wq,4.6,tw);
    if(setB>0.01)b=swTri(1.0,wq,3.4,tw);
    float m=setB<0.01?0.0:setB>0.99?1.0:smoothstep(0.4,0.6,setB+(b.h-a.h)*0.6);
    rockCol=mix(a.col,b.col,m);float h=mix(a.h,b.h,m);
    // The grain calms down with distance: seen from afar the big forms draw the face, not the texture.
    float calm=smoothstep(6.0,48.0,dist);
    rockBump=mix(a.bump,b.bump*0.45,m)*mix(0.9,0.2,calm);rockRough=max(mix(a.rough,b.rough,m),0.78);rockAo=mix(a.ao,b.ao,m);
    // Big fractures and ledges: the same stone, several times larger. This is what reads from far away.
    // Pressed flat, so the fractures lie along the beds instead of covering the face with knobs.
    vec3 fullX=swDx,fullY=swDy;swDx.y*=2.1;swDy.y*=2.1;
    SwRock big=swTri(0.0,p*vec3(1.0,2.1,1.0)+vec3(13.0,5.0,29.0),29.0,tw);
    swDx=fullX;swDy=fullY;
    float grain=swLum(big.col)/max(swLum(swMean(0.0)),0.01);
    rockCol*=mix(1.0,clamp(grain,0.4,1.5),0.75);
    rockBump+=big.bump*vec3(0.8,1.25,0.8)*mix(1.3,0.95,calm);rockAo*=mix(1.0,big.ao,0.8);h=mix(h,big.h,0.35);
#if SW_Q>=2
    float close=1.0-smoothstep(5.0,14.0,dist);
    if(close>0.0){
      SwRock fine=swTri(1.0,p,0.83,tw);
      rockBump+=fine.bump*0.5*close;
      rockCol*=mix(1.0,clamp(swLum(fine.col)/max(swLum(swMean(1.0)),0.01),0.6,1.35),0.55*close);
      rockAo*=mix(1.0,fine.ao,0.6*close);
    }
#endif
    // Pale limestone: the palette is set here, the texture gives the variation around it.
    vec3 tone=rockCol/max(swMean(0.0),vec3(0.02));
    rockCol=vec3(0.67,0.535,0.345)*pow(mix(vec3(swLum(tone)),tone,0.85),vec3(1.12));
    float bed=textureGrad(swNoise,vec2((p.x+p.z)*0.004,p.y*0.052+nMid.r*0.05),swDx.xy*0.05,swDy.xy*0.05).g;
    rockCol*=mix(vec3(1.10,1.08,1.03),vec3(0.84,0.85,0.90),smoothstep(0.38,0.68,bed));
    // Strata: thin and thick beds with a lit lip and a shadowed underside, and the joints that break them.
    float steep=smoothstep(0.8,0.45,Ng.y),tilted=p.y+p.x*0.13+p.z*0.07+(nMid.r-0.5)*4.0+(nFine.r-0.5)*0.55;
    float spanY=abs(swDx.y)+abs(swDy.y)+0.001;
    for(int k=0;k<2;k++){
      float thick=k==0?1.35:4.3,t=(tilted+float(k)*0.7)/thick,id=floor(t),f=t-id;
      float str=smoothstep(0.35,0.95,fract(sin(id*91.7+float(k)*7.1)*437.5))*steep*(1.0-smoothstep(0.12,0.4,spanY/thick));
      str*=smoothstep(0.3,0.55,textureLod(swNoise,vec2((p.x-p.z)*0.011,id*0.137),0.0).g);
      float lip=smoothstep(0.7,0.9,f)*(1.0-smoothstep(0.93,1.0,f)),under=1.0-smoothstep(0.02,0.17,f);
      rockBump.y+=(lip*1.3-under*1.1)*str;
      rockCol*=1.0+lip*str*0.22-under*str*0.4;
    }
    vec2 ju=vec2(p.x+p.z*0.8+nFine.g*1.2,p.y*0.42+nMid.g*2.0);
    float joint=smoothstep(0.66,0.88,textureGrad(swNoise,ju*0.019,(swDx.xy+swDx.zz)*0.019,(swDy.xy+swDy.zz)*0.019).b)*steep*smoothstep(0.42,0.62,nFine.r);
    rockCol*=1.0-joint*0.32;rockAo*=1.0-joint*0.2;
    float ochre=smoothstep(0.6,0.82,nMid.g+(nBig.g-0.5)*0.6)*smoothstep(0.75,0.35,N.y);
    rockCol*=mix(vec3(1.0),vec3(1.12,0.86,0.58),ochre*0.65);
    // Water streaks run down the faces from the ledges.
    vec2 st=vec2((p.x-p.z)*0.047,p.y*0.0035);
    float streak=textureGrad(swNoise,st,vec2((swDx.x-swDx.z)*0.047,swDx.y*0.0035),vec2((swDy.x-swDy.z)*0.047,swDy.y*0.0035)).r;
    float wetFace=smoothstep(0.55,0.78,streak+(nFine.g-0.5)*0.25+aux.g*0.3)*smoothstep(0.75,0.3,N.y);
    rockCol*=mix(vec3(1.0),vec3(0.66,0.64,0.62),wetFace*0.6);
    rockCol*=1.0+aux.r*0.2+(h-0.5)*0.28;
    vec3 Nr=normalize(N+rockBump);
    // Green only where soil can lie: flat ledges and the floors of gullies, judged by the shape, not the grain.
    float gully=smoothstep(0.12,0.5,aux.g);
    ledge=smoothstep(0.66,0.84,N.y+(Nr.y-N.y)*0.3)*smoothstep(0.40,0.56,nFine.g*0.6+nMid.r*0.55-0.06)*smoothstep(1.7,2.8,line);
    float moss=smoothstep(0.52,0.68,nFine.r*0.5+nMid.g*0.5)*max(smoothstep(0.55,0.72,N.y),gully*smoothstep(0.42,0.62,N.y))*smoothstep(1.6,3.0,line);
    rockCol=mix(rockCol,mix(vec3(0.055,0.105,0.018),vec3(0.16,0.20,0.045),nFine.g)*(0.45+h),moss*0.85);
    rockScore=rockW+h*0.45-ledge*0.55;
  }

  // ---- meadow, soil, sand on the flat ----
  float grassScore=-9.0,soilScore=-9.0,sandScore=-9.0;
  float bare=1.0-smoothstep(0.05,0.6,rockW);
  grassW=max(grassW*bare,ledge);soilW*=bare;
  vec2 gdx=swDx.xz,gdy=swDy.xz,gp=p.xz+vec2(nFine.r-0.5,nFine.g-0.5)*0.35;
  SwTex grass,soil,sand;
  if(grassW>0.01){grass=swRand(3.0,gp/2.3,gdx/2.3,gdy/2.3);grassScore=grassW+grass.h*0.55;}
  if(soilW>0.01){soil=swRand(4.0,gp/2.1,gdx/2.1,gdy/2.1);soilScore=soilW+soil.h*0.55-0.12;}
  if(sandW>0.01&&sea<0.99){
    // The wind ripples run along the shore.
    vec2 sp=mat2(0.82,0.57,-0.57,0.82)*gp;
    sand=swRand(2.0,sp/2.7,mat2(0.82,0.57,-0.57,0.82)*gdx/2.7,mat2(0.82,0.57,-0.57,0.82)*gdy/2.7);
    sand.n=mat2(0.82,-0.57,0.57,0.82)*sand.n;
    sandScore=sandW*1.6+sand.h*0.25;
  }
  float top=max(max(rockScore,grassScore),max(soilScore,sandScore));
  float cut=top-0.16;
  float wr=max(rockScore-cut,0.0),wg=max(grassScore-cut,0.0),wo=max(soilScore-cut,0.0),ws=max(sandScore-cut,0.0);
  float sum=wr+wg+wo+ws;
  if(sum>0.0){
    wr/=sum;wg/=sum;wo/=sum;ws/=sum;rough=0.0;ao=0.0;
    if(wr>0.0){col+=rockCol*wr;bump+=rockBump*wr;rough+=rockRough*wr;ao+=rockAo*wr;}
    if(wg>0.0){
      float wide=swLum(textureGrad(swColor,vec3(gp/13.0,3.0),gdx/13.0,gdy/13.0).rgb)/max(swLum(swMean(3.0)),0.01);
      // Fresh spring green with sun-bleached and deep patches; the texture carries the blades.
      float blade=clamp(swLum(grass.col)/max(swLum(swMean(3.0)),0.01),0.25,2.4);
      float hue=clamp((grass.col.r-grass.col.g*0.55)/max(grass.col.g,0.02)*1.6,0.0,1.0);
      vec3 g=mix(vec3(0.108,0.192,0.030),vec3(0.36,0.31,0.085),hue*0.7)*pow(blade,0.85)*mix(1.0,wide,0.55);
      float dry=smoothstep(0.54,0.74,nMid.r*0.45+nBig.g*0.55+(nFine.r-0.5)*0.35);
      g=mix(g,vec3(0.40,0.33,0.11)*blade,dry*0.6);
      float deep=smoothstep(0.48,0.72,nBig.r*0.5+nMid.g*0.5);
      g=mix(g,vec3(0.043,0.105,0.028)*blade,deep*0.75);
      // Flower drifts: single blooms near, their colour further off.
      float drift=smoothstep(0.62,0.76,swNoiseAt(p.xz+77.0,0.043).g+(nFine.g-0.5)*0.3);
      if(drift>0.0){
        vec4 cell=swNoiseAt(p.xz,0.42);
        float pick=swNoiseAt(p.xz+13.0,0.021).a;
        vec3 bloom=pick<0.3?vec3(0.85,0.82,0.7):pick<0.55?vec3(0.9,0.58,0.03):pick<0.8?vec3(0.34,0.13,0.55):vec3(0.62,0.04,0.22);
        float near=1.0-smoothstep(25.0,80.0,dist);
        float dot_=smoothstep(0.30,0.18,cell.b+(grass.h-0.5)*0.35)*step(cell.a,0.6);
        g=mix(g,bloom,drift*mix(0.09,dot_,near));
      }
      col+=g*wg;bump+=vec3(grass.n.x,0.0,-grass.n.y)*0.9*wg;rough+=grass.rough*wg;ao+=mix(1.0,grass.ao,0.8)*wg;
    }
    if(wo>0.0){col+=mix(vec3(swLum(soil.col)),soil.col,0.6)*vec3(1.9,1.75,1.25)*wo;bump+=vec3(soil.n.x,0.0,-soil.n.y)*0.8*wo;rough+=soil.rough*wo;ao+=soil.ao*wo;}
    if(ws>0.0){
      vec3 s=vec3(0.84,0.66,0.38)*pow(sand.col/max(swMean(2.0),vec3(0.02)),vec3(0.95))*mix(0.93,1.07,nMid.r);
      col+=s*ws;bump+=vec3(sand.n.x,0.0,-sand.n.y)*mix(0.5,0.2,smoothstep(3.0,16.0,dist))*ws;rough+=sand.rough*ws;ao+=sand.ao*ws;
    }
  }

  // ---- sea floor: rippled sand, grass beds, coral on the reef ----
  if(sea>0.0){
    float depth=-p.y;
    SwTex bed=swRand(5.0,p.xz/6.5,gdx/6.5,gdy/6.5),rip=swRand(2.0,p.xz/3.6,gdx/3.6,gdy/3.6);
    float frag=smoothstep(0.45,0.66,swNoiseAt(p.xz+5.0,0.031).r);
    vec3 s=mix(rip.col*vec3(1.05,1.25,1.30),bed.col*vec3(0.98,1.06,1.02),frag);
    vec2 bn=mix(rip.n,bed.n,frag);
    float meadows=smoothstep(0.60,0.74,swNoiseAt(p.xz,0.011).g*0.75+nFine.r*0.25+(bed.h-0.5)*0.25)*smoothstep(0.5,1.4,depth);
    s=mix(s,mix(vec3(0.018,0.050,0.012),vec3(0.085,0.135,0.028),grassTone(p.xz)),meadows*0.8);
    float reef=clamp(smoothstep(0.52,0.66,swNoiseAt(p.xz+51.0,0.011).r)+aux.b*1.5,0.0,1.0)*smoothstep(0.6,1.4,depth)*(1.0-smoothstep(9.0,16.0,depth));
    float coral=0.0;
    if(reef>0.01){
      // Heads of very different size on a dark reef base; each one a single colour, bright on top, shaded at its foot.
      vec2 q=p.xz+(vec2(nFine.r,nFine.g)-0.5)*1.6;
      float base_=reef*smoothstep(0.35,0.6,swNoiseAt(q,0.022).r+(nFine.g-0.5)*0.4);
      SwTex pit=swFetch(1.0,p.xz/1.7,gdx/1.7,gdy/1.7);
      s=mix(s,vec3(0.16,0.12,0.06)*(0.5+pit.h),base_*0.92);bn=mix(bn,pit.n,base_);
      for(int k=0;k<2;k++){
        float scale=k==0?0.021:0.052;
        vec2 at=q*scale+float(k)*0.37;
        vec4 cell=textureLod(swNoise,at,0.0);
        float size=fract(cell.a*7.31),r=cell.b/(0.28+0.34*size)+(pit.h-0.5)*0.16;
        float on=reef*step(0.42,fract(cell.a*3.17));
        float head=on*(1.0-smoothstep(0.86,1.06,r));
        s*=1.0-on*0.5*(1.0-smoothstep(1.05,1.5,r))*(1.0-head);
        float kind=fract(cell.a*5.3);
        vec3 hue=kind<0.34?vec3(0.26,0.18,0.06):kind<0.62?vec3(0.46,0.29,0.09):kind<0.80?vec3(0.09,0.20,0.13):kind<0.93?vec3(0.44,0.15,0.12):vec3(0.30,0.16,0.34);
        hue=mix(hue,vec3(0.22,0.17,0.08),0.25+0.3*fract(cell.a*11.7));
        float dome=sqrt(max(1.0-r*r*0.8,0.0));
        s=mix(s,hue*(0.15+1.15*pit.h)*(0.2+0.85*dome),head);
        bn=mix(bn,pit.n*2.0,head);coral=max(coral,head);
      }
    }
    if(rockW>0.4){
      float weed=smoothstep(0.35,0.65,nFine.g+(nMid.r-0.5)*0.5);
      vec3 under=mix(rockCol*vec3(0.55,0.58,0.45),vec3(0.05,0.075,0.02),weed);
      float u=smoothstep(0.4,0.8,rockW);
      s=mix(s,under,u);bn=mix(bn,vec2(rockBump.x,-rockBump.z),u);
    }
    col=mix(col,s,sea);bump=mix(bump,vec3(bn.x,0.0,-bn.y),sea);
    rough=mix(rough,0.85,sea);ao=mix(ao,mix(1.0,bed.ao,0.5)*(1.0-meadows*0.25),sea);
  }

  // ---- shore: tide marks and wet ground ----
  float rocky=smoothstep(0.2,0.5,rockW);
  float algae=rocky*smoothstep(1.0,0.45,line)*smoothstep(-0.9,-0.05,line);
  col=mix(col,vec3(0.060,0.070,0.018)*(0.6+nFine.g),algae*0.85);
  col*=mix(vec3(1.0),vec3(0.66,0.66,0.68),rocky*smoothstep(2.1,1.2,line)*smoothstep(0.7,1.0,line));
#ifdef SW_WET
  float wet=p.y<2.0?wetness(p.xz,swTime)*smoothstep(1.7,0.9,p.y):0.0;
#else
  float wet=smoothstep(0.55,0.2,line);
#endif
  wet*=smoothstep(-0.5,-0.05,p.y);
  col*=mix(vec3(1.0),vec3(0.52,0.50,0.48),wet);
  rough=mix(rough,0.14,wet*0.85);

  float open=mix(1.0,surf.b,0.85);
  ao=clamp(ao*open*(1.0-crev*0.62)*(1.0-aux.g*0.18),0.0,1.0);
  swAlbedo=min(col,vec3(0.86));
  swBase=N;swN=normalize(N+bump);
  // Relief smaller than a pixel widens the highlight instead of glittering (Kaplanyan 2016); wet film keeps a little.
  vec3 nx=dFdx(swN),ny=dFdy(swN);
  float spread=min(0.5*(dot(nx,nx)+dot(ny,ny)),0.35),alpha=rough*rough;
  swRough=pow(min(alpha*alpha+spread,1.0),0.25);
  swAO=ao;
}`;

// Relief cannot catch the sun where the face itself turns away from it: caps how far a grain may lean to the light.
const GROUND_NORMAL = `normal=normalize((viewMatrix*vec4(swN,0.0)).xyz);
#if NUM_SUN_LIGHTS > 0
{
  vec3 swSun=sunLights[0].direction;
  float swFace=dot(normalize((viewMatrix*vec4(swBase,0.0)).xyz),swSun),swOver=dot(normal,swSun)-swFace-0.32*smoothstep(-0.1,0.4,swFace);
  if(swOver>0.0)normal=normalize(normal-swSun*swOver);
}
#endif`;

const GRASS_TONE = `float grassTone(vec2 p){return smoothstep(0.3,0.7,textureLod(swNoise,p*0.37,0.0).r);}\n`;

export function createTerrainMaterial({ sets, noise, surface, masks, aux, meta, quality = 'high', sea = null, time, boulder = false }) {
  const level = { low: 0, medium: 1, high: 2, ultra: 3 }[quality] ?? 2;
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 1 });
  material.name = boulder ? 'sysworld-boulders' : 'sysworld-terrain';
  material.defines = { ...material.defines, SW_WORLD: '', SW_Q: level };
  if (boulder) material.defines.SW_BOULDER = '';
  if (sea?.wetnessGLSL) material.defines.SW_WET = '';
  material.userData.world = true;
  const uniforms = {
    swColor: { value: sets.color }, swDetail: { value: sets.detail }, swNoise: { value: noise },
    swSurface: { value: surface }, swMasks: { value: masks }, swAux: { value: aux },
    swXf: { value: new THREE.Vector3(meta.centre[0], meta.centre[1], 1 / meta.size) }, swTime: time, swAxes: { value: 3 },
  };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms, sea?.uniforms || {});
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>' + VERTEX_PARS)
      .replace('#include <begin_vertex>', VERTEX_MAIN);
    const pars = PARS.replace('void swSurfaceShade(){', GRASS_TONE + 'void swSurfaceShade(){');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + (sea?.wetnessGLSL || '') + pars)
      .replace('#include <map_fragment>', 'swSurfaceShade();diffuseColor.rgb=swAlbedo;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=swRough;')
      .replace('#include <normal_fragment_maps>', GROUND_NORMAL)
      .replace('#include <aomap_fragment>', 'float swSky=dot(reflectedLight.indirectDiffuse,vec3(0.2126,0.7152,0.0722));reflectedLight.indirectDiffuse=mix(vec3(1.05,1.0,0.94)*swSky,reflectedLight.indirectDiffuse,0.62);reflectedLight.indirectDiffuse*=swAO;reflectedLight.indirectSpecular*=swAO*swAO;reflectedLight.directDiffuse*=mix(1.0,swAO,0.35);reflectedLight.directSpecular*=swAO;');
  };
  material.customProgramCacheKey = () => material.name + level + (sea?.wetnessGLSL ? 'w' : '');
  return material;
}
