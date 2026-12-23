// Light passes of the ray-traced Ultra level: sun and lamps, one diffuse and one
// specular ray, the resolve into linear light and the final composition.
import { common } from './gpu-common.js';
import { tracing, handTracing } from './gpu-trace.js';
import { fogWGSL } from './gpu-fog.js';
import { skyWGSL } from './gpu-sky.js';
import { leadedWGSL } from './gpu-leaded.js';

// Reading the G-buffer. Every pass that needs it binds these four first.
export const gbufferWGSL = /* wgsl */ `
@group(1) @binding(0) var gDepth: texture_depth_2d;
@group(1) @binding(1) var gNormal: texture_2d<f32>;
@group(1) @binding(2) var gAlbedo: texture_2d<f32>;
@group(1) @binding(3) var gParams: texture_2d<f32>;

// Voxel faces are axis aligned: recover the flat face under the fine relief.
fn faceNormal(n: vec3f) -> vec3f {
    let a=abs(n);
    if(max(a.x,max(a.y,a.z))<0.91){return n;}
    return sign(n)*step(vec3f(0.91),a);
}
// Depths above one half belong to what the player holds. It has a projection of
// its own and lives in camera space, but is lit at its place in the world.
const HELD: f32 = 0.5;
fn heldAt(uv: vec2f, z: f32) -> vec3f {
    let v=f.inverseHud*vec4f((uv-0.5)*vec2f(2,-2),(z-HELD)*2.,1);
    return v.xyz/v.w;
}
fn positionAt(px: vec2i, z: f32) -> vec3f {
    let uv=(vec2f(px)+0.5)/f.size.xy;
    if(z>HELD){return f.eye.xyz+(f.look*vec4f(heldAt(uv,z),0)).xyz;}
    return world(uv,z);
}
// Surface class: 0 surface, 1 water, 2 unlit.
fn classOf(a: f32) -> u32 { return u32(a*3.+0.5); }
`;

// The specular layer of a surface. A water film covers the material when wet.
export const layerWGSL = /* wgsl */ `
struct Layer { rough: f32, f0: vec3f }
fn layerOf(albedo: vec4f, params: vec4f, class_: u32) -> Layer {
    if(class_==1u){return Layer(0.035,vec3f(0.02));}
    let metal=params.x;
    let weight=params.y*2.;
    let wet=params.z;
    let dry=mix(vec3f(0.04*min(weight,1.5)),min(albedo.rgb*2.2+0.06,vec3f(1)),metal);
    // A little water already glosses the grain over.
    return Layer(mix(albedo.a,0.028,smoothstep(0.05,0.85,wet)),mix(dry,vec3f(0.022),wet));
}
// Rays are only spent on surfaces smooth enough to show something.
const TRACED_ROUGH: f32 = 0.6;
// GGX without the factor pi: radiance units here are irradiance / pi.
fn highlight(n: vec3f, v: vec3f, l: vec3f, rough: f32, f0: vec3f) -> vec3f {
    let h=normalize(v+l);
    let ndl=max(0.,dot(n,l)); let ndv=max(0.001,dot(n,v)); let ndh=max(0.,dot(n,h));
    let a=rough*rough; let a2=a*a;
    let d=ndh*ndh*(a2-1.)+1.;
    let k=a*0.5;
    let seen=0.25/((ndl*(1.-k)+k)*(ndv*(1.-k)+k));
    let fresnel=f0+(1.-f0)*pow(1.-clamp(dot(v,h),0.,1.),5.);
    return fresnel*(a2/(d*d)*seen*ndl);
}
`;

const head = common + tracing + handTracing + gbufferWGSL + layerWGSL + /* wgsl */ `
fn traced(o: vec3f, d: vec3f, reach: f32, held: bool) -> Hit {
    if(held){return nearestHand(o,d,reach);}
    return nearest(o,d,reach);
}
fn shaded(o: vec3f, d: vec3f, reach: f32, held: bool) -> bool {
    if(held){return blockedHand(o,d,reach);}
    return blockedAll(o,d,reach);
}
fn seedAt(px: vec2u, stream: u32) -> u32 {
    var s=px.x*1973u+px.y*9277u+(u32(f.ray.x)&65535u)*26699u+stream*104729u;
    s=s*747796405u+2891336453u;
    s=((s>>((s>>28u)+4u))^s)*277803737u;
    return (s>>22u)^s;
}
// Lift the ray origin off its own face. The error of the depth buffer grows
// with distance.
fn lift(p: vec3f, gn: vec3f, held: bool) -> vec3f {
    return p+gn*select(0.0025+0.00025*distance(p,f.eye.xyz),0.0008,held);
}
`;

// Visibility of the sun's disc and one resampled lamp.
export const directShader = head + leadedWGSL + /* wgsl */ `
@group(1) @binding(4) var outLamp: texture_storage_2d<rgba16float,write>;
@group(1) @binding(5) var outShine: texture_storage_2d<rgba16float,write>;

@compute @workgroup_size(8,8) fn direct(@builtin(global_invocation_id) id: vec3u) {
    let size=textureDimensions(outLamp);
    if(any(id.xy>=size)){return;}
    let px=vec2i(id.xy);
    let z=textureLoad(gDepth,px,0);
    let stored=textureLoad(gNormal,px,0);
    let class_=classOf(stored.a);
    if(z<=0. || class_==2u){
        textureStore(outLamp,px,vec4f(0));
        textureStore(outShine,px,vec4f(0));
        return;
    }
    let p=positionAt(px,z);
    let n=normalize(stored.xyz*2.-1.);
    let gn=faceNormal(n);
    let held=z>HELD;
    let start=lift(p,gn,held);
    var seed=seedAt(id.xy,1u);
    let noise2=blue(id.xy,0u);
    var sun=0.;
    var diffuse=vec3f(0);
    var shine=vec3f(0);
    if(dot(gn,f.sun.xyz)>0.){
        let r=sqrt(noise2.x)*f.glow.w;
        let a=6.2831853*noise2.y;
        let dir=normalize(rayTangent(f.sun.xyz)*vec3f(r*cos(a),r*sin(a),1.));
        if(!shaded(start,dir,300.,held)){sun=1.;}
        else{
            // Sunlight through a church window lands in the colours of its glass.
            let glass=throughGlass(start,dir);
            if(glass.near>0. && !shaded(start,dir,glass.near,held) && !blockedAll(start+dir*glass.far,dir,300.)){
                diffuse=f.glow.rgb*max(0.,dot(n,f.sun.xyz))*glass.colour;
            }
        }
    }
    let lamp=sampleLamp(start,n,&seed);
    let facing=dot(n,lamp.dir);
    if(facing>0. && dot(gn,lamp.dir)>0. && lamp.dist>0. && !shaded(start,lamp.dir,lamp.dist,held)){
        diffuse+=lamp.light*facing;
        let layer=layerOf(textureLoad(gAlbedo,px,0),textureLoad(gParams,px,0),class_);
        let view=normalize(f.eye.xyz-p);
        // Smooth surfaces find the lamp itself with their mirror ray; a sampled
        // highlight would show it twice, as noisy blocks.
        shine=min(highlight(n,view,lamp.dir,max(layer.rough,0.09),layer.f0)*lamp.light,vec3f(30))
            *mix(1.,smoothstep(0.1,0.32,layer.rough),f.rt.y);
    }
    textureStore(outLamp,px,vec4f(min(diffuse,vec3f(24)),sun));
    textureStore(outShine,px,vec4f(shine,0));
}
`;

// Cosine-weighted rays: sky light and bounces. The pixels take turns in
// staggered rows, the temporal filter fills in the others. Open water has
// no diffuse surface: its ray goes on below and finds hulls, walls and the bed.
export const diffuseShader = head + /* wgsl */ `
@group(1) @binding(4) var outRay: texture_storage_2d<rgba16float,write>;

// The step of 'blue' from frame to frame.
const GOLDEN = vec2f(0.75487767,0.56984029);
const BED: f32 = -3.6;
// Light gathers below the folds of a moving surface.
fn caustics(q: vec2f) -> f32 {
    let t=f.eye.w;
    let bend=vec2f(noise(q*0.9+vec2f(t*0.21,0.)),noise(q*0.9+vec2f(7.,-t*0.17)))*1.3;
    let a=1.-abs(2.*noise(q*1.5+bend+vec2f(t*0.13,t*0.09))-1.);
    let b=1.-abs(2.*noise(q.yx*1.9-bend+vec2f(-t*0.11,t*0.15)+31.)-1.);
    return min(3.,4.*pow(a*b,2.6));
}
fn underwater(p: vec3f, n: vec3f, seed: ptr<function, u32>) -> vec3f {
    let dir=refract(normalize(p-f.eye.xyz),n,1./1.33);
    let start=p-vec3f(0,0.004,0);
    let bed=(start.y-BED)/max(0.05,-dir.y);
    let up=vec3f(0,1,0);
    let sky=skyLight(up,4.);
    var sun=vec3f(0);
    if(f.sun.y>0. && !blockedAll(p+vec3f(0,0.01,0),raySun(seed),300.)){sun=f.glow.rgb*f.sun.y;}
    let h=nearest(start,dir,bed);
    var seen: vec3f;
    var way=bed;
    var foam=0.;
    if(h.id!=NONE){
        way=h.t;
        let q=start+dir*way;
        seen=hitRadiance(h,start,dir,seed,true);
        // The light net plays on walls and hulls too.
        seen*=1.+0.4*(caustics(q.xz+q.y)-0.6)*step(0.001,sun.g);
        // A thin line of lather where the water meets a wall.
        foam=(1.-smoothstep(0.03,0.2,way))*smoothstep(0.35,0.7,noise(q.xz*7.+vec2f(f.eye.w*0.3,0.)));
    }else{
        // Silt with stones and weed.
        let q=start+dir*way;
        let weed=smoothstep(0.42,0.7,noise(q.xz*0.55));
        let soil=mix(vec3f(0.24,0.2,0.14),vec3f(0.06,0.085,0.045),weed)*(0.6+0.8*hash(floor(q.xzz*5.)));
        // The deeper the bed, the softer the net of light.
        seen=soil*(sun*mix(0.3+0.85*caustics(q.xz),0.8,0.55)+sky*0.6);
    }
    // The light came down through the water before it went back up.
    let deep=max(0.,-dir.y*way);
    let clear=exp(-(way+deep*0.9)*vec3f(0.62,0.3,0.33));
    let body=vec3f(0.011,0.042,0.05)*(sky*1.1+sun*0.6);
    var light=seen*clear+body*(1.-clear);
    light+=vec3f(0.55)*(sky+sun)*foam;
    return light;
}

// Without GI, keep the view through water. No other pixel will read this target.
@compute @workgroup_size(8,8) fn submerged(@builtin(global_invocation_id) id: vec3u) {
    let at=id.xy;
    if(any(at>=textureDimensions(outRay))){return;}
    let px=vec2i(at);
    let stored=textureLoad(gNormal,px,0);
    if(classOf(stored.a)!=1u){return;}
    let z=textureLoad(gDepth,px,0);
    if(z<=0.){return;}
    var seed=seedAt(at,2u);
    let light=underwater(positionAt(px,z),normalize(stored.xyz*2.-1.),&seed);
    textureStore(outRay,at,vec4f(min(light,vec3f(24)),-1));
}

// One ray per two or four pixels. Offset alternate rows by half a period
// so every waiting pixel has a sample one step away along an axis.
override STRIDE: u32 = 2u;
@compute @workgroup_size(8,8) fn diffuse(@builtin(global_invocation_id) id: vec3u) {
    let size=textureDimensions(outRay);
    let turn=u32(f.ray.x);
    let first=(id.y*(STRIDE/2u)+turn)&(STRIDE-1u);
    for(var k=0u;k<STRIDE;k++){
        let at=vec2u(id.x*STRIDE+((first+k)&(STRIDE-1u)),id.y);
        if(any(at>=size)){continue;}
        let px=vec2i(at);
        let z=textureLoad(gDepth,px,0);
        let stored=textureLoad(gNormal,px,0);
        if(z<=0. || classOf(stored.a)==2u){
            textureStore(outRay,at,vec4f(0));
            continue;
        }
        let water=classOf(stored.a)==1u;
        if(k!=0u && !water){
            textureStore(outRay,at,vec4f(0,0,0,-2));
            continue;
        }
        let p=positionAt(px,z);
        let n=normalize(stored.xyz*2.-1.);
        var seed=seedAt(at,2u);
        if(water){
            // Sharp, and without noise worth a filter: the negative distance keeps
            // it out of the statistics of the quay next to it.
            textureStore(outRay,at,vec4f(min(underwater(p,n,&seed),vec3f(24)),-1));
            continue;
        }
        let gn=faceNormal(n);
        let held=z>HELD;
        let start=lift(p,gn,held);
        // Every pixel walks through the whole noise sequence, one step per turn.
        let u=fract(blue(at,1u)-f32(turn&1023u)*GOLDEN+f32((turn&1023u)/STRIDE)*GOLDEN);
        let r=sqrt(u.x);
        let a=6.2831853*u.y;
        var dir=rayTangent(n)*vec3f(r*cos(a),r*sin(a),sqrt(max(0.,1.-u.x)));
        if(dot(dir,gn)<0.){dir=reflect(dir,gn);}
        let h=traced(start,dir,200.,held);
        var light=hitRadiance(h,start,dir,&seed,false);
        light*=min(1.,10./max(max(light.r,max(light.g,light.b)),0.0001));
        textureStore(outRay,at,vec4f(light,h.t));
    }
}
`;

// One ray from the visible-normal distribution for smooth and wet surfaces.
export const specularShader = head + /* wgsl */ `
@group(1) @binding(4) var lastLit: texture_2d<f32>;
@group(1) @binding(5) var lastDepth: texture_depth_2d;
@group(1) @binding(6) var outRay: texture_storage_2d<rgba16float,write>;

// Sampling the normals of GGX that the viewer can see (Heitz 2018).
fn visibleNormal(v: vec3f, a: f32, u: vec2f) -> vec3f {
    let s=normalize(vec3f(a*v.x,a*v.y,v.z));
    let l=s.x*s.x+s.y*s.y;
    var t1=vec3f(1,0,0);
    if(l>0.){t1=vec3f(-s.y,s.x,0)/sqrt(l);}
    let t2=cross(s,t1);
    let r=sqrt(u.x);
    let phi=6.2831853*u.y;
    let x=r*cos(phi);
    var y=r*sin(phi);
    y=mix(sqrt(max(0.,1.-x*x)),y,0.5*(1.+s.z));
    let h=x*t1+y*t2+sqrt(max(0.,1.-x*x-y*y))*s;
    return normalize(vec3f(a*h.x,a*h.y,max(0.000001,h.z)));
}

@compute @workgroup_size(8,8) fn specular(@builtin(global_invocation_id) id: vec3u) {
    let size=textureDimensions(outRay);
    if(any(id.xy>=size)){return;}
    let px=vec2i(id.xy);
    let z=textureLoad(gDepth,px,0);
    let stored=textureLoad(gNormal,px,0);
    let class_=classOf(stored.a);
    if(z<=0. || class_==2u){
        textureStore(outRay,px,vec4f(0));
        return;
    }
    let layer=layerOf(textureLoad(gAlbedo,px,0),textureLoad(gParams,px,0),class_);
    if(layer.rough>=TRACED_ROUGH){
        textureStore(outRay,px,vec4f(0));
        return;
    }
    let p=positionAt(px,z);
    let n=normalize(stored.xyz*2.-1.);
    let gn=faceNormal(n);
    let held=z>HELD;
    let start=lift(p,gn,held);
    let view=normalize(f.eye.xyz-p);
    var seed=seedAt(id.xy,3u);
    let basis=rayTangent(n);
    var local=view*basis;
    local.z=max(local.z,0.02);
    local=normalize(local);
    let alpha=layer.rough*layer.rough;
    var u=blue(id.xy,2u);
    // Trim the far tail of the distribution: less noise for hardly any bias.
    u.x*=0.9;
    let half_=visibleNormal(local,alpha,u);
    let out=reflect(-local,half_);
    var dir=basis*out;
    if(dot(dir,gn)<0.){dir=reflect(dir,gn);}
    let h=traced(start,dir,200.,held);
    var light=hitRadiance(h,start,dir,&seed,true);
    if(h.id!=NONE && f.oldEye.w>0.){
        // What the last frame saw holds soldiers, posters and particles.
        let q=start+dir*h.t;
        let clipped=f.previous*vec4f(q,1);
        if(clipped.w>0.){
            let uv=screen(clipped);
            if(inside(uv)){
                let at=vec2i(uv*f.size.xy);
                let seen=textureLoad(lastDepth,at,0);
                let expected=clipped.z/clipped.w;
                if(seen>0. && abs(seen-expected)<0.015*(expected+0.0002)){
                    light=mix(light,textureLoad(lastLit,at,0).rgb,0.8);
                }
            }
        }
    }
    // A lamp housing shows itself in the mirror through the traced hit. Blasts,
    // muzzle flashes and torches have no box: the mirror ray meets them as
    // spheres. Their source radius tells them apart, see ray-scene.js.
    let sharp=1.-smoothstep(0.1,0.32,layer.rough);
    if(sharp>0.){
        let count=u32(f.ray.y);
        for(var i=0u;i<count;i++){
            let b=rayLights[2u*i+1u];
            if(b.w>0.11 && b.w<0.8){continue;}
            let a=rayLights[2u*i];
            let delta=a.xyz-start;
            let along=dot(delta,dir);
            if(along<=0. || along>h.t || dot(delta,delta)>=a.w*a.w){continue;}
            let wide=max(max(b.w,0.08),along*alpha*0.6);
            let miss=length(delta-dir*along)/wide;
            if(miss<1.){light+=b.rgb/(wide*wide)*2.*(1.-miss*miss)*sharp;}
        }
    }
    // Shadowing of the outgoing direction.
    let k=alpha*0.5;
    let lost=max(out.z,0.001)/(max(out.z,0.001)*(1.-k)+k);
    light=min(light*lost,vec3f(24));
    textureStore(outRay,px,vec4f(light,min(h.t,1000.)));
}
`;

// Put the filtered light and the materials together.
export const resolveShader = common + gbufferWGSL + layerWGSL + /* wgsl */ `
@group(1) @binding(4) var gEmission: texture_2d<f32>;
@group(1) @binding(5) var lampLight: texture_2d<f32>;
@group(1) @binding(6) var lampShine: texture_2d<f32>;
@group(1) @binding(7) var bounce: texture_2d<f32>;
@group(1) @binding(8) var mirror: texture_2d<f32>;
@group(1) @binding(9) var outLit: texture_storage_2d<rgba16float,write>;
@group(1) @binding(10) var visibility: texture_3d<f32>;
@group(1) @binding(11) var linearClamp: sampler;

@compute @workgroup_size(8,8) fn resolve(@builtin(global_invocation_id) id: vec3u) {
    let size=vec2i(textureDimensions(outLit));
    let px=vec2i(id.xy);
    if(any(px>=size)){return;}
    let z=textureLoad(gDepth,px,0);
    if(z<=0.){textureStore(outLit,px,vec4f(0,0,0,1));return;}
    let stored=textureLoad(gNormal,px,0);
    let class_=classOf(stored.a);
    let emission=textureLoad(gEmission,px,0).rgb;
    if(class_==2u){textureStore(outLit,px,vec4f(emission,1));return;}
    let p=positionAt(px,z);
    var n=normalize(stored.xyz*2.-1.);
    let dist=distance(p,f.eye.xyz);
    let view=(f.eye.xyz-p)/max(dist,0.0001);
    let albedo=textureLoad(gAlbedo,px,0);
    let params=textureLoad(gParams,px,0);
    let lamp=textureLoad(lampLight,px,0);
    var shown=lamp.a;
    var ambient=vec3f(0);
    if(f.rt.x>=1. || class_==1u){
        ambient=textureLoad(bounce,px,0).rgb;
    }else{
        // Match the classic sky probes in doorways and beneath roofs.
        let coord=grid(p+n*0.41);
        ambient=f.ambient.rgb*(0.84+0.21*n.y);
        if(inGrid(coord)){ambient*=0.37+0.66*textureSampleLevel(visibility,linearClamp,coord,0.).g;}
        if(p.y< -0.5){ambient=vec3f(0.084,0.113,0.142);}
        if(f.rt.x>0.){ambient=mix(ambient,textureLoad(bounce,px,0).rgb,f.rt.x);}
    }
    // Voxel edges are rounded by about a centimetre: a convex neighbour within
    // that width turns the normal, so that edges catch sun and sky.
    var bevel=n;
    // The parts of a weapon are much finer than the blocks of a wall.
    let held=z>HELD;
    let pixelSize=dist*2./(f.size.y*select(f.size.w,f.hud[1].y,held));
    let width=select(0.012,0.0016,held)/pixelSize;
    if(dist<10. && width>0.6 && class_==0u){
        let reach=i32(clamp(width+0.5,1.,7.));
        var turn=vec3f(0);
        for(var i=0;i<4;i++){
            let o=select(vec2i(select(-1,1,i==1),0),vec2i(0,select(-1,1,i==3)),i>1);
            let q=clamp(px+o*reach,vec2i(0),size-1);
            let qz=textureLoad(gDepth,q,0);
            if(qz<=0. || (qz>HELD)!=held){continue;}
            let other=faceNormal(normalize(textureLoad(gNormal,q,0).xyz*2.-1.));
            let flat_=faceNormal(n);
            if(dot(other,flat_)>0.7){continue;}
            let shift=positionAt(q,qz)-p;
            if(length(shift)>pixelSize*f32(reach)*5.+select(0.02,0.002,held) ||
                dot(shift,flat_)>select(-0.0006,-0.0001,held)){continue;}
            turn+=other;
            shown=max(shown,textureLoad(lampLight,q,0).a*step(0.,dot(other,f.sun.xyz)));
        }
        if(dot(turn,turn)>0.){bevel=normalize(n+normalize(turn)*0.75);}
    }
    let layer=layerOf(albedo,params,class_);
    let metal=params.x*(1.-params.z);
    let diffuseColour=albedo.rgb*(1.-metal*0.85);
    let sun=f.glow.rgb*shown;
    let ndl=max(0.,dot(bevel,f.sun.xyz));
    var diffuse=diffuseColour*(sun*ndl+lamp.rgb+ambient);
    // For water the diffuse ray has already seen what lies below.
    if(class_==1u){diffuse=ambient;}
    let ndv=clamp(dot(bevel,view),0.,1.);
    let fresnel=layer.f0+(max(vec3f(1.-layer.rough),layer.f0)-layer.f0)*pow(1.-ndv,5.);
    // Rough surfaces see a blur of their surroundings: the diffuse light.
    var around=ambient;
    if(layer.rough<TRACED_ROUGH){
        if(class_==1u){around=f.fog.rgb*f.air.x;}
        if(f.rt.y>0.){
            let traced=mix(textureLoad(mirror,px,0).rgb,ambient,smoothstep(TRACED_ROUGH-0.18,TRACED_ROUGH,layer.rough));
            around=mix(around,traced,f.rt.y);
        }
    }
    let response=fresnel*(1.-0.45*layer.rough);
    var rgb=diffuse*(1.-response)+around*response;
    rgb+=highlight(bevel,view,f.sun.xyz,max(layer.rough,0.11),layer.f0)*sun;
    rgb+=textureLoad(lampShine,px,0).rgb;
    if(held && f.flash.r>0.){
        // The muzzle flash is an arm's length away and has no housing: the
        // light list only knows it as a lamp in the room.
        let q=heldAt((vec2f(px)+0.5)/f.size.xy,z);
        let delta=vec3f(0.23,0.05,-0.8)-q;
        let dir=(f.look*vec4f(normalize(delta),0)).xyz;
        let flicker=f.flash.rgb*attenuation(delta,2.);
        rgb+=flicker*(diffuseColour*max(0.,dot(bevel,dir))+highlight(bevel,view,dir,max(layer.rough,0.2),layer.f0));
    }
    textureStore(outLit,px,vec4f(rgb+emission,1));
}
`;

// Sky, lit surfaces, fog and smoke into one linear picture.
export const composeShader = common + skyWGSL + fogWGSL + /* wgsl */ `
@group(1) @binding(0) var zmap: texture_depth_2d;
@group(1) @binding(1) var lit: texture_2d<f32>;
@group(1) @binding(2) var smoke: texture_2d<f32>;
@group(1) @binding(3) var linearClamp: sampler;
@group(1) @binding(4) var fogVolume: texture_3d<f32>;
@group(1) @binding(5) var fogSampler: sampler;
const HELD: f32 = 0.5;

@fragment fn compose(v: Quad) -> @location(0) vec4f {
    let pixel=vec2i(v.pos.xy);
    let z=textureLoad(zmap,pixel,0);
    var rgb: vec3f;
    var reach=1000.;
    if(z<=0.){
        let dir=normalize(world(v.uv,0.000001)-f.eye.xyz);
        rgb=skyRadiance(dir,true)+sunDisc(dir)+textureLoad(lit,pixel,0).rgb;
    }else if(z>HELD){
        // No haze between the eye and the hand.
        return vec4f(textureLoad(lit,pixel,0).rgb,1);
    }else{
        rgb=textureLoad(lit,pixel,0).rgb;
        let p=world(v.uv,z);
        let dist=distance(p,f.eye.xyz);
        let dir=(p-f.eye.xyz)/max(dist,0.0001);
        reach=dist;
        // The froxels hold the near air; this veil fades the distance into
        // the sky and thins out above the roofs.
        let density=f.fog.w*f.air.y*(1.-0.55*smoothstep(14.,34.,p.y));
        let clear=exp(-pow(max(dist-30.,0.)*density,2.));
        if(clear<0.998){
            let flat_=normalize(vec3f(dir.x,max(dir.y,0.04),dir.z));
            rgb=mix(skyRadiance(flat_,false),rgb,clear);
        }
    }
    // Keep a distance haze when the volumetric lighting pass is asleep.
    let clear=exp(-min(reach,90.)*f.fog.w*f.air.y*mix(0.28,0.17,f.sky.w));
    var air=vec4f(f.fog.rgb*(1.-clear),clear);
    if(f.rt.z>0.){air=mix(air,fogAt(v.uv,reach),f.rt.z);}
    rgb=rgb*air.a+air.rgb;
    let cloud=textureSampleLevel(smoke,linearClamp,v.uv,0.);
    rgb=cloud.rgb*f.air.x+rgb*(1.-cloud.a);
    return vec4f(rgb,1);
}
`;
