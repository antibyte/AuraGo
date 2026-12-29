import { common } from './gpu-common.js';

// Hybrid rays use the current screen for small and moving details, then
// walk the world volume for off-camera surfaces. No readback to the CPU.
export const rays = common + /* wgsl */ `
@group(1) @binding(0) var colour: texture_2d<f32>;
@group(1) @binding(1) var surface: texture_2d<f32>;
@group(1) @binding(2) var depth: texture_depth_2d;
@group(1) @binding(3) var voxels: texture_3d<f32>;
@group(1) @binding(4) var previous: texture_2d<f32>;
@group(1) @binding(5) var result: texture_storage_2d<rgba16float,write>;
@group(1) @binding(6) var smoke: texture_2d<f32>;
@group(1) @binding(7) var linearClamp: sampler;

// Ray hits also see fire and smoke in front of the reflecting scenery.
fn radianceAt(uv:vec2f) -> vec3f {
    let air=textureSampleLevel(smoke,linearClamp,uv,0.);
    return air.rgb+(1.-air.a)*textureSampleLevel(colour,linearClamp,uv,0.).rgb;
}

fn localLight(p: vec3f) -> vec3f {
    var flux=vec3f(0.);
    for(var i=0u;i<u32(f.counts.x);i++){
        let lamp=f.lights[i];
        flux+=lamp.rgb.rgb*attenuation(lamp.p.xyz-p,lamp.p.w);
    }
    return min(flux,vec3f(5.));
}

// Exact cell-boundary traversal, in X/Z/Y texel order. Bias the entry
// point past the originating face to avoid reflecting the same surface.
fn trace(origin: vec3f, direction: vec3f, budget: i32) -> vec4f {
    let dim=vec3i(textureDimensions(voxels));
    let start=grid(origin)*vec3f(dim);
    let r=direction.xzy;
    let signI=select(vec3i(-1),vec3i(1),r>=vec3f(0));
    let stride=1./max(abs(r),vec3f(0.00001));
    var cell=vec3i(floor(start));
    var side=(vec3f(cell)+max(vec3f(signI),vec3f(0))-start)*vec3f(signI)*stride;
    for(var i=0;i<budget;i++){
        let t=min(side.x,min(side.y,side.z));
        let axis=vec3i(side<=vec3f(t));
        cell+=axis*signI;
        side+=vec3f(axis)*stride;
        if(any(cell<vec3i(0)) || any(cell>=dim)){break;}
        let hit=textureLoad(voxels,cell,0);
        if(hit.a>0.5){
            let pos=origin+direction*(t/1.5);
            // Filter across neighbouring cells only after a solid hit.
            // Narrow emissive windows then fade at their true boundaries.
            let tint=textureSampleLevel(voxels,linearClamp,grid(pos+direction*0.23),0.).rgb*hit.rgb;
            let clipPos=f.vp*vec4f(pos,1);
            let uv=screen(clipPos);
            // Bright emissive cells contribute their own light. Multiplying
            // them by a nearby lamp again produces unstable bright outliers.
            let surface=1.-smoothstep(0.14,0.42,max(tint.r,max(tint.g,tint.b)));
            var light=tint*(2.25+1.85*surface*localLight(pos-direction*0.26));
            if(clipPos.w>0. && inside(uv)){
                let pixel=vec2i(uv*f.size.xy);
                let current=world(uv,textureLoad(depth,pixel,0));
                if(distance(pos,current)<0.92){
                    light=mix(light,radianceAt(uv),0.72);
                }
            }
            return vec4f(min(light,vec3f(4.5)),max(t/1.5,0.12));
        }
    }
    return vec4f(0.);
}

fn screenHit(p: vec3f,dir: vec3f,rough: f32) -> vec4f {
    // Keep the ray homogeneous until each sample's perspective divide.
    let origin=f.vp*vec4f(p,1);
    let direction=f.vp*vec4f(dir,0);
    var along=0.11;
    var stepSize=0.13;
    for(var i=0;i<20;i++){
        let start=along;
        along+=stepSize;
        stepSize*=1.18;
        let vp=origin+direction*along;
        let uv=screen(vp);
        if(vp.w<0.05 || !inside(uv)){break;}
        let pixel=vec2i(uv*f.size.xy);
        let z=textureLoad(depth,pixel,0);
        if(z<=0. || z<vp.z/vp.w){continue;}
        let hit=world(uv,z);
        let gap=distance(hit,p+dir*along);
        if(gap>0.14+stepSize*1.95){continue;}
        var a=start; var b=along;
        for(var j=0;j<4;j++){
            let mid=(a+b)*0.5;
            let v=origin+direction*mid;
            let surfaceZ=textureLoad(depth,vec2i(screen(v)*f.size.xy),0);
            if(surfaceZ<v.z/v.w){a=mid;}else{b=mid;}
        }
        let coords=screen(origin+direction*b);
        let ix=vec2i(coords*f.size.xy);
        let normal=textureLoad(surface,ix,0).xyz*2.-1.;
        let edge=1.-smoothstep(0.78,1.,2.*max(abs(coords.x-0.5),abs(coords.y-0.5)));
        let weight=edge*smoothstep(0.005,0.20,-dot(normal,dir))*(1.-rough*0.08);
        // The footprint of a reflection grows with roughness and path length.
        let width=(0.6+rough*min(10.,b*0.94))/f.size.xy;
        let dx=vec2f(width.x,0.);let dy=vec2f(0.,width.y);
        let blur=radianceAt(coords+dx)+radianceAt(coords-dx)+radianceAt(coords+dy)+radianceAt(coords-dy);
        return vec4f(mix(radianceAt(coords),blur*0.25,0.35+rough*0.57),weight);
    }
    return vec4f(0.);
}

@compute @workgroup_size(8,8)
fn transport(@builtin(global_invocation_id) id: vec3u){
    let size=textureDimensions(result);
    if(any(id.xy>=size)){return;}
    let dst=vec2i(id.xy);
    let px=vec2i((vec2f(id.xy)+0.5)/vec2f(size)*f.size.xy);
    let uv=(vec2f(px)+0.5)/f.size.xy;
    let z=textureLoad(depth,px,0);
    if(z<=0. || f.counts.y<2.){
        textureStore(result,dst,vec4f(0.));return;
    }
    let p=world(uv,z);
    let d=distance(p,f.eye.xyz);
    if(d>78.){textureStore(result,dst,vec4f(0.));return;}
    let view=(p-f.eye.xyz)/d;
    let mat=textureLoad(surface,px,0);
    let n=normalize(mat.xyz*2.-1.);
    let base=textureLoad(colour,px,0).rgb;
    let seed=hash(vec3f(vec2f(px),1.));
    let phase=fract(seed+f.counts.z*0.61803399)*6.283185;
    let t=normalize(cross(n,select(vec3f(0,1,0),vec3f(1,0,0),abs(n.y)>0.8)));
    let b=cross(n,t);
    let tangent=cos(phase)*t+sin(phase)*b;
    let start=p+n*0.43;
    let ray=normalize(n*0.68+tangent);
    let indirect=trace(start,ray,12);
    let hit=indirect.w>0.;
    let reach=select(0.,1./(1.+0.34*indirect.w),hit);
    // Gather current radiance, including emission and light from moving
    // sources. A close hit also blocks the corresponding part of the sky.
    let irradiance=indirect.rgb/(1.+1.28*max(indirect.r,max(indirect.g,indirect.b)));
    var delta=(sqrt(clamp(base,vec3f(0.009),vec3f(0.58)))*irradiance*0.38-
        min(base,vec3f(0.65))*0.23)*reach;
    if(mat.a>0.035){
        let water=mat.a>0.9;
        let ripple=vec2f(sin(p.z*8.7+f.eye.w*2.35+p.x),cos(p.x*7.9+f.eye.w*1.8+p.z));
        let bump=vec3f(ripple.x,0,ripple.y)*select(0.002,0.032,water);
        let rough=select(0.88-mat.a,0.085,water);
        let pores=vec2f(noise(p.xz*4.6),noise(p.zx*5.2))-0.5;
        let grain=vec3f(pores.x,0,pores.y)*rough*0.022;
        let dir=reflect(view,normalize(n+bump+grain+tangent*(0.001+0.006*rough)));
        let actual=screenHit(p+n*0.055,dir,rough);
        var outside=vec3f(0.);
        if(actual.a<0.99){
            let behind=trace(start,dir,select(24,46,f.counts.y>2.));
            // Limit bright outliers from coarser off-screen window cells.
            if(behind.w>0.){
                let peak=max(behind.r,max(behind.g,behind.b));
                outside=behind.rgb/(1.+peak*rough*2.7);
            }else{outside=atmosphere(dir)*0.79;}
            if(p.y< -0.75){outside*=0.12;}
        }
        let reflected=mix(outside,actual.rgb,actual.a);
        let fresnel=0.225+0.775*pow(1.-clamp(-dot(view,n),0.,1.),3.1);
        delta+=(min(reflected,vec3f(4.))-base)*mat.a*fresnel;
    }
    let old=f.previous*vec4f(p,1);
    let prevUV=screen(old);
    if(f.oldEye.w>0. && old.w>0. && inside(prevUV)){
        let prev=textureLoad(previous,vec2i(prevUV*vec2f(size)),0);
        let error=abs(prev.a-distance(p,f.oldEye.xyz));
        let trust=(1.-smoothstep(0.035,0.18+d*0.007,error))*(1.-smoothstep(0.01,0.12,distance(uv,prevUV)));
        // Limit history around bright moving lights and freshly exposed edges.
        let range=0.16+0.5*abs(delta);
        delta=mix(delta,clamp(prev.rgb,delta-range,delta+range),trust*mix(0.89,0.66,mat.a));
    }
    textureStore(result,dst,vec4f(delta,d));
}
`;
