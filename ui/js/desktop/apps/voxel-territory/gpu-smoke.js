// Fire, smoke, blasts and dust of the ray-traced path. The other levels
// keep gpu-mist.js.
//
// A small light grid per volume holds what reaches it: the sun through the
// geometry and the other clouds, the sky, lamps and fires, all ray traced.
// A full resolution march then adds the shape, the self shadow of the folds
// and the heat of the flames. The same pass darkens the ground under smoke.
import { common } from './gpu-common.js';
import { jetWGSL } from './flame-shader.js';
import { turbulenceTexture } from './smoke.js';
import { tracing, tracingView, traceLayouts } from './gpu-trace.js';

const MAX = 48, CELLS = 16, ACROSS = 8, DOWN = MAX / ACROSS;
const ATLAS = [ACROSS * CELLS, DOWN * CELLS, CELLS];

const shapes = /* wgsl */ `
const GRID = ${CELLS}.;
const TILES = vec2f(${ACROSS}.,${DOWN}.);
struct Info { count: vec4f }
@group(1) @binding(0) var<uniform> info: Info;
@group(1) @binding(1) var<uniform> bodies: array<Cloud,${MAX}>;
@group(1) @binding(4) var turbulence: texture_3d<f32>;
@group(1) @binding(5) var repeatNoise: sampler;
fn curl(q:vec3f) -> f32 { return textureSampleLevel(turbulence,repeatNoise,q,0.).r; }

// Use the same rising, sheared eddies for the light volume and the camera.
// The core stays dense while the outside separates into thin filaments.
struct Plume { q: vec3f, large: f32, small: f32 }
fn plume(p:vec3f, seed:vec3f, flow:vec3f) -> Plume {
    let q=p*0.82+seed+flow+vec3f(-0.28,0.,0.12)*p.y*p.y;
    let large=curl(q);
    let small=curl((p*1.63+flow*1.81).zxy+seed.yzx+vec3f(0.57,-0.41,0.3)*(large-0.5));
    return Plume(q,large,small);
}
fn smokeShape(p:vec3f, puff:Plume, erosion:f32) -> f32 {
    let radius=length(p);
    let edge=smoothstep(0.21,0.74,radius);
    // The top drifts downwind and spreads, the stem stays closer to the source.
    let lift=smoothstep(-0.45,0.92,p.y);
    let axis=p.xz-vec2f(0.21,-0.09)*lift;
    let shape=length(vec3f(axis*(1.17-0.29*lift),p.y*0.93));
    let noise=(puff.large-0.5)*1.58+(puff.small-0.5)*1.16+erosion;
    let mass=smoothstep(-0.18,0.32,0.78-shape+noise*(0.57+0.69*edge));
    let wisps=smoothstep(0.18,0.67,puff.small+erosion);
    return mass*(1.-smoothstep(0.68,1.18,radius))*mix(1.,0.13+0.87*wisps,edge);
}
fn drift() -> vec3f { return vec3f(0.047,-0.12,0.036)*f.eye.w; }
fn smokeFraction(c:Cloud) -> f32 {
    if(c.center.w==1.){return smoothstep(0.53,1.25,c.params.x);}
    return select(0.,1.,c.center.w==0. || c.center.w==4.);
}

// Extinction per metre at full density, as the other levels use it.
fn thickness(kind: i32, strength: f32) -> f32 {
    switch kind {
        case 0: { return 2.38*strength; }
        case 1: { return 1.7*strength; }
        case 2: { return 1.3*strength; }
        case 3: { return 0.72*strength; }
        case 4: { return 0.57*strength; }
        default: { return 0.95*strength; }
    }
}
// Optical depth of one cloud along a ray, as a plain ellipsoid.
fn bodyDepth(c: Cloud, p: vec3f, dir: vec3f) -> f32 {
    let kind=i32(c.center.w);
    if(kind==6){return 0.;}
    let o=(p-c.center.xyz)/c.extent.xyz;
    let d=dir/c.extent.xyz;
    let a=dot(d,d); let b=dot(o,d);
    let disc=b*b-a*(dot(o,o)-0.7);
    if(disc<=0.){return 0.;}
    let root=sqrt(disc);
    let t0=max((-b-root)/a,0.);
    let t1=(-b+root)/a;
    if(t1<=t0){return 0.;}
    // Thinner towards the rim of the chord.
    return (t1-t0)*thickness(kind,c.extent.w)*0.75*clamp(disc/(a*0.45),0.,1.);
}
`;

const gridShader = common + tracing + shapes + /* wgsl */ `
@group(1) @binding(2) var atlas: texture_storage_3d<rgba16float, write>;

@compute @workgroup_size(4,4,4) fn light(@builtin(global_invocation_id) id: vec3u) {
    let tile=id.xy/u32(GRID);
    let index=tile.x+tile.y*u32(TILES.x);
    if(index>=u32(info.count.x)){return;}
    let c=bodies[index];
    let cell=vec3u(id.xy%u32(GRID),id.z);
    let local=((vec3f(cell)+0.5)/GRID*2.-1.)*1.18;
    var p=c.center.xyz+local*c.extent.xyz;
    // Clouds that lie on the ground must not be lit from inside it.
    if(c.center.y>0.){p.y=max(p.y,0.08);}

    var tau=0.;
    // Sample folds at grid resolution, not on every camera step. Other
    // clouds still cast cheap analytical shadows through this volume.
    let smoke=smokeFraction(c);
    for(var i=0u;i<u32(info.count.x);i++){
        if(i!=index){tau+=bodyDepth(bodies[i],p,f.sun.xyz);}
    }
    if(smoke<1.){tau+=bodyDepth(c,p,f.sun.xyz)*(1.-smoke);}
    var sun=0.;
    var sky=0.;
    if(p.y>-0.3){
        if(!blocked(p,f.sun.xyz,200.)){
            if(smoke>0.){
                let dir=f.sun.xyz/c.extent.xyz;
                let step=0.31/length(dir);
                let sigma=thickness(i32(c.center.w),c.extent.w);
                for(var j=0;j<4;j++){
                    let at=local+dir*step*(f32(j)+0.55);
                    if(dot(at,at)>1.3924){continue;}
                    tau+=smokeShape(at,plume(at,c.center.xyz*0.073,drift()),0.)*step*sigma*smoke;
                }
            }
            sun=exp(-tau);
        }
        sky=select(1.,0.,blocked(p,normalize(vec3f(local.x*0.4,1.,local.z*0.4)),60.));
    }
    var lamps=vec3f(0);
    var strongest=vec3f(0);
    var best=0.;
    var from_=vec3f(0);
    // Only the lamps that can reach this point.
    let mask=rayLampMask(p);
    var word=0u;
    var bits=mask.x;
    loop {
        while(bits==0u && word<3u){word++; bits=mask[word];}
        if(bits==0u){break;}
        let i=32u*word+countTrailingZeros(bits);
        bits&=bits-1u;
        if(i>=u32(f.ray.y)){break;}
        let a=rayLights[2u*i];
        let delta=a.xyz-p;
        if(dot(delta,delta)>=a.w*a.w){continue;}
        let glow=rayLights[2u*i+1u].rgb*attenuation(delta,a.w);
        let w=dot(glow,vec3f(0.2126,0.7152,0.0722));
        lamps+=glow;
        if(w>best){best=w; strongest=glow; from_=delta;}
    }
    if(best>0.003){
        let span=length(from_);
        if(blocked(p,from_/max(span,0.0001),max(0.,span-0.5))){lamps-=strongest;}
    }
    let open=mix(0.12,1.,sky)*mix(0.5,1.,smoothstep(-1.,-0.2,local.y));
    let fill=(skyLight(vec3f(0,1,0),4.)*0.75+skyLight(normalize(vec3f(1,0.2,0.3)),4.)*0.25)*open;
    textureStore(atlas,id,vec4f(max(lamps*0.7+fill,vec3f(0)),sun));
}
`;

const marchShader = common + tracingView + shapes + /* wgsl */ `
@group(1) @binding(2) var atlas: texture_3d<f32>;
@group(1) @binding(3) var linearClamp: sampler;
@group(1) @binding(6) var zmap: texture_depth_2d;

struct Rect {
    @builtin(position) pos: vec4f,
    @location(0) uv: vec2f,
    @location(1) @interpolate(flat) index: u32
}
fn corner(i:u32) -> vec2f {
    return vec2f(f32(i&1u),f32(i>>1u))*2.-1.;
}
${jetWGSL}
fn luminance(c: vec3f) -> f32 { return dot(c,vec3f(0.2126,0.7152,0.0722)); }
fn surface(pixel: vec2i) -> vec3f {
    let z=textureLoad(zmap,clamp(pixel,vec2i(0),vec2i(f.size.xy)-1),0);
    return world((vec2f(pixel)+0.5)/f.size.xy,z);
}
// Smoke shadow: how much of the light on this surface the clouds take away.
@fragment fn shade(v: Quad) -> @location(0) vec4f {
    let pixel=vec2i(v.pos.xy);
    let z=textureLoad(zmap,pixel,0);
    // Depth above one half is the weapon in the hands: no smoke, no shadow.
    if(z<=0. || z>0.5){discard;}
    let p=world(v.uv,z);
    var tau=0.;
    for(var i=0u;i<u32(info.count.x);i++){
        let c=bodies[i];
        // Inside the cloud the march itself covers the surface.
        var amount=bodyDepth(c,p+f.sun.xyz*0.06,f.sun.xyz);
        if(amount>0. && smokeFraction(c)>0.){
            // Feather the projected shadow with the folds along the chord.
            let o=(p-c.center.xyz)/c.extent.xyz;
            let dir=normalize(f.sun.xyz/c.extent.xyz);
            let at=o-dir*min(0.,dot(o,dir));
            let mass=smokeShape(at,plume(at,c.center.xyz*0.073,drift()),0.);
            amount*=mix(1.,0.12+0.88*mass,smokeFraction(c));
        }
        tau+=amount;
    }
    if(tau<0.02){discard;}
    // The normal from the neighbours that lie on the same surface.
    var dx=surface(pixel+vec2i(1,0))-p;
    let left=p-surface(pixel-vec2i(1,0));
    if(dot(left,left)<dot(dx,dx)){dx=left;}
    var dy=surface(pixel+vec2i(0,1))-p;
    let above=p-surface(pixel-vec2i(0,1));
    if(dot(above,above)<dot(dy,dy)){dy=above;}
    var n=normalize(cross(dy,dx));
    if(dot(n,f.eye.xyz-p)<0.){n=-n;}
    let facing=dot(n,f.sun.xyz);
    if(facing<=0.02 || blocked(p+n*0.04,f.sun.xyz,200.)){discard;}
    let direct=luminance(f.glow.rgb)*facing;
    let share=direct/(direct+0.35*luminance(f.sky.rgb)+0.03);
    return vec4f(0,0,0,(1.-exp(-tau))*share);
}

@vertex fn bounds(@builtin(vertex_index) i:u32,@builtin(instance_index) index:u32) -> Rect {
    let c=bodies[index];
    if(c.center.w==6.){
        let pos=jetBounds(c,corner(i));
        return Rect(vec4f(pos,0,1),pos*vec2f(.5,-.5)+.5,index);
    }
    let h=f.vp*vec4f(c.center.xyz,1);
    let extent=c.extent.xyz*1.19;
    let rows=transpose(f.vp);
    let x=rows[0].xyz*extent;
    let y=rows[1].xyz*extent;
    let w=rows[3].xyz*extent;
    let rw=length(w);
    let xy=corner(i);
    var ndc=xy;
    if(h.w>rw+0.001){
        let a=h.w*h.w-dot(w,w);
        let b=h.xy*h.w-vec2f(dot(x,w),dot(y,w));
        let d=h.xy*h.xy-vec2f(dot(x,x),dot(y,y));
        ndc=clamp((b+xy*sqrt(max(vec2f(0.),b*b-a*d)))/a,vec2f(-1),vec2f(1));
    }else if(h.w< -rw){ndc=vec2f(-1);}
    return Rect(vec4f(ndc,0,1),ndc*vec2f(0.5,-0.5)+0.5,index);
}

// Light reaching a point of this volume: rgb from lamps and sky, a = sun.
fn lit(index: u32, local: vec3f) -> vec4f {
    let tile=vec2f(f32(index%u32(TILES.x)),f32(index/u32(TILES.x)));
    let q=clamp(local/1.18*0.5+0.5,vec3f(0.5/GRID),vec3f(1.-0.5/GRID));
    return textureSampleLevel(atlas,linearClamp,vec3f((tile+q.xy)/TILES,q.z),0.);
}
// Black body glow of burning gas, t from dull red to white hot.
fn blaze(t: f32) -> vec3f {
    var c=mix(vec3f(0),vec3f(0.55,0.035,0.002),smoothstep(0.04,0.24,t));
    c=mix(c,vec3f(2.8,0.42,0.015),smoothstep(0.22,0.46,t));
    c=mix(c,vec3f(8.5,2.5,0.16),smoothstep(0.44,0.66,t));
    c=mix(c,vec3f(17.,8.5,1.6),smoothstep(0.64,0.83,t));
    return mix(c,vec3f(30.,24.,15.),smoothstep(0.82,1.,t));
}
struct Matter { density: f32, heat: f32, soot: f32, folds: f32, q: vec3f, billow: f32, noise: f32 }
fn smokeMatter(c:Cloud, p:vec3f, detail:bool) -> Matter {
    let flow=drift();
    let puff=plume(p,c.center.xyz*0.073,flow);
    let fine=curl(p*3.85+flow*2.7+vec3f(0.46,-0.28,0.63)*puff.small);
    var erosion=(fine-0.5)*0.52;
    if(detail){erosion+=(curl(p*8.3+flow*5.+vec3f(fine*0.45))-0.5)*0.22;}
    let density=smokeShape(p,puff,erosion);
    return Matter(density,0.,0.,puff.small,puff.q,puff.large,erosion);
}
// Density and temperature at a point of the unit ellipsoid.
fn matter(c: Cloud, kind: i32, p: vec3f, detail: bool) -> Matter {
    let age=c.params.x;
    let seed=c.center.xyz*0.073;
    var base=p;
    var flow=drift();
    if(kind==1){
        // The fireball rolls outwards and down around a rising core.
        let r=length(p.xz);
        let around=vec2f(r-0.5,p.y-0.05);
        let angle=(1.-exp(-age*2.4))*1.9*exp(-dot(around,around)*1.4);
        let turned=mat2x2f(cos(angle),sin(angle),-sin(angle),cos(angle))*around;
        let radial=select(vec2f(1,0),p.xz/r,r>0.001);
        base=vec3f(radial.x*(turned.x+0.5),turned.y+0.05,radial.y*(turned.x+0.5));
        // Integrate the decaying updraft over the blast's own lifetime.
        flow=vec3f(0.03,-0.1,0.02)*f.eye.w-vec3f(0.,0.25*(1.-exp(-age)),0.);
    }
    if(kind==2){flow=vec3f(0.047,-0.62,0.036)*f.eye.w;}
    if(kind==5){flow=vec3f(-0.19,-0.032,0.021)*f.eye.w;}
    let q=base*0.7+seed+flow;
    let billow=curl(q);
    let eddy=curl(base*1.52+seed.zxy+flow*1.71+0.62*billow);
    let fine=curl(base*3.6+flow*2.7+vec3f(eddy*0.5));
    var noise=(billow-0.5)*1.27+(eddy-0.5)*0.89+(fine-0.5)*0.36;
    var grain=0.5;
    if(detail){
        grain=curl(base*8.3+flow*5.+vec3f(fine*0.45));
        noise+=(grain-0.5)*0.17;
    }
    let radius=length(p);
    var m=Matter(0.,0.,0.,eddy,q,billow,noise);
    m.density=smoothstep(-0.15,0.39,0.88-radius+noise)*(1.-smoothstep(0.81,1.18,radius));
    if(kind==5){m.density=smoothstep(-0.19,0.44,0.66-radius+noise-0.21*p.y)*(1.-smoothstep(0.64,1.,radius));}
    // Thrown dust is torn into clumps.
    if(kind==3){m.density*=smoothstep(0.28,0.68,fine+(grain-0.5)*0.7+(0.6-radius)*0.35)*1.7;}
    if(kind==1){
        let flame=1.-smoothstep(0.1,0.76,age);
        let shape=length(p.xz)+abs(p.y+0.05)*0.63;
        let heat=clamp(1.03+0.13*flame-shape+noise*1.25,0.,1.)*(1.-smoothstep(0.07,0.95,age));
        // Cold soot folds cut through the flame and roll over it.
        let fold=curl(base*2.3+seed.yzx+flow*1.3+billow*0.8);
        m.soot=smoothstep(0.5,0.66,fold+(grain-0.5)*0.4+(radius-0.62)*0.4)*smoothstep(0.04,0.4,age);
        m.heat=clamp(heat*(1.06+(fine-0.5)*1.1+(grain-0.5)*0.7),0.,1.)*(1.-0.93*m.soot);
    }
    if(kind==2){
        // Tongues: hot and narrow at the base, breaking up into soot above.
        let tongue=curl(vec3f(p.x*2.1,p.y*0.72,p.z*2.1)+seed+vec3f(0,-1.15,0)*f.eye.w);
        let lick=curl(vec3f(p.x*4.7,p.y*1.9,p.z*4.7)+seed.yzx+vec3f(0,-2.2,0)*f.eye.w);
        let taper=max(0.,p.y+0.78)*0.42;
        let shape=length(p.xz)*(1.+taper)+abs(p.y+0.55)*0.55;
        let body=0.9-shape+(tongue-0.5)*3.+(lick-0.5)*1.7+noise*0.45;
        m.heat=clamp(body,0.,1.)*0.69*(1.-smoothstep(0.35,0.95,p.y));
        m.soot=smoothstep(-0.25,0.55,p.y+(billow-0.5)*1.4)*(1.-m.heat);
        m.density*=1.-smoothstep(0.55,1.08,p.y);
    }
    return m;
}

// Flame jets have their own exact march.
@fragment fn jet(v:Rect) -> @location(0) vec4f {
    let c=bodies[v.index];
    let ray=normalize(world(v.uv,0.)-f.eye.xyz);
    let depth=textureLoad(zmap,vec2i(v.uv*f.size.xy),0);
    if(depth>0.5){discard;}
    let limit=select(1000.,distance(f.eye.xyz,world(v.uv,depth)),depth>0.);
    let flame=integrateJet(c,ray,limit,v.pos.xy);
    return vec4f(flame.rgb/max(f.air.x,0.01),flame.a);
}
@group(1) @binding(7) var picture: texture_storage_2d<rgba16float, write>;

// All volumes of one pixel, nearest first: once nothing shows through, the
// ones behind are never marched.
@compute @workgroup_size(8,8) fn integrate(@builtin(global_invocation_id) id: vec3u) {
    if(any(vec2f(id.xy)>=f.size.xy)){return;}
    let uv=(vec2f(id.xy)+0.5)/f.size.xy;
    let ray=normalize(world(uv,0.)-f.eye.xyz);
    let depth=textureLoad(zmap,vec2i(id.xy),0);
    if(depth>0.5){
        textureStore(picture,id.xy,vec4f(0));
        return;
    }
    let limit=select(1000.,distance(f.eye.xyz,world(uv,depth)),depth>0.);
    let jitter=fract(fract(52.982919*fract(dot(vec2f(id.xy),vec2f(0.06711056,0.00583715))))+f32(u32(f.ray.x)%64u)*0.61803399);
    let mu=dot(ray,f.sun.xyz);
    let forward=(1.-0.2025)/pow(1.2025-0.9*mu,1.5);
    let sun=f.glow.rgb*(0.55+0.4*forward);
    var trans=1.;
    var total=vec3f(0.);
    for(var n=i32(info.count.x)-1;n>=0;n--){
        let c=bodies[n];
        let kind=i32(c.center.w);
        if(kind==6){continue;}
        let extent=c.extent.xyz;
        let o=(f.eye.xyz-c.center.xyz)/extent;
        let d=ray/extent;
        let a=dot(d,d); let b=dot(o,d);
        let disc=b*b-a*(dot(o,o)-1.3924);
        if(disc<=0.){continue;}
        let near=max(0.032,(-b-sqrt(disc))/a);
        let end=min(limit,(-b+sqrt(disc))/a);
        if(end<=near){continue;}
        let age=c.params.x;
        let strength=c.extent.w;
        let hot=kind==1 || kind==2;
        let smoke=smokeFraction(c);
        let haze=1.-exp(-min(near,90.)*f.fog.w*f.air.y*mix(0.28,0.17,f.sky.w));
        // Steps follow the size on screen: a far cloud needs fewer.
        let wide=max(extent.x,max(extent.y,extent.z))*f.size.w*f.size.y/max(near,1.);
        let steps=clamp(wide*0.12,14.,select(44.,56.,hot));
        let ds=(end-near)/floor(steps);
        let sigma=thickness(kind,strength);
        let toSun=normalize(f.sun.xyz/extent);
        var albedo=vec3f(0.62,0.64,0.66);
        if(kind==1){albedo=vec3f(0.055,0.046,0.04);}
        if(kind==2){albedo=vec3f(0.07,0.062,0.056);}
        if(kind==3){albedo=vec3f(0.27,0.2,0.13);}
        if(kind==4){albedo=select(vec3f(0.14,0.135,0.135),vec3f(0.7,0.72,0.75),c.params.y>0.5);}
        if(kind==5){albedo=c.params.rgb*0.75;}
        // Glow of the flames on the smoke around them.
        var fire=vec3f(0);
        if(kind==1){fire=vec3f(9.,3.,0.5)*(1.-smoothstep(0.05,0.9,age))*c.params.z;}
        if(kind==2){fire=vec3f(5.,1.55,0.25)*(0.85+0.3*curl(vec3f(f.eye.w*1.7,c.center.x,c.center.z)));}

        var t=near+jitter*ds;
        for(var i=0;i<56 && t<end;i++){
            let p=o+d*t;
            // Crossfade both density and lighting as the blast cools.
            var m:Matter;
            var cold:Matter;
            if(smoke<1.){m=matter(c,kind,p,t<28.);}
            if(smoke>0.){
                cold=smokeMatter(c,p,t<28.);
                m.density=mix(m.density,cold.density,smoke);
            }
            // Fade out where the cloud meets geometry.
            m.density*=smoothstep(0.,0.45,limit-t);
            if(m.density<0.004 && m.heat<0.004){
                // Empty air is crossed in longer strides.
                t+=ds*mix(1.6,1.18,smoke);
                continue;
            }
            // Deep inside, detail hardly shows: longer strides.
            let stride=ds*(1.+0.8*(1.-trans));
            var extinction=m.density*sigma;
            if(kind==1){extinction*=mix(0.5,3.6,max(m.soot,smoothstep(0.3,1.,age)));}
            // A torch burns clean, only a thin veil of soot leaves its tips.
            if(kind==2){extinction*=select(mix(0.35,1.9,m.soot),0.09,c.params.y>0.5);}
            let opacity=1.-exp(-extinction*stride);
            if(opacity*trans>0.00015){
                let light=lit(u32(n),p);
                var source=vec3f(0.);
                if(smoke>0.){
                    // Soft sky fill inside the cloud, directional detail in
                    // the folds and a narrow silver lining in backlight.
                    let slope=cold.billow-curl(cold.q+toSun*0.105);
                    let fold=clamp(0.5+2.42*slope+1.12*(cold.folds-0.5)+cold.noise,0.,1.);
                    let diffuse=mix(0.4,1.45,fold)+0.16*p.y;
                    let rim=0.11*forward*(1.-m.density);
                    let scatter=(0.24+0.43*fold+rim)*light.a;
                    let fill=light.rgb*diffuse+f.ambient.rgb*(0.12+0.25*fold);
                    source=albedo*(fill+f.glow.rgb*scatter);
                }
                if(smoke<1.){
                    var shadow=1.;
                    if(light.a>0.02){
                        let ahead=m.noise+(curl(m.q+toSun*0.22)-m.billow)*1.6;
                        shadow=exp(-smoothstep(-0.15,0.39,0.88-length(p+toSun*0.32)+ahead)*sigma*0.55);
                    }
                    let crease=0.55+0.45*smoothstep(0.25,0.75,m.folds)+0.25*clamp(p.y,-0.6,0.8);
                    source=mix(albedo*(sun*light.a*shadow+light.rgb*crease),source,smoke);
                }
                source=mix(source,f.fog.rgb,haze);
                if(hot){source+=albedo*fire*exp(-dot(p,p)*2.6)*0.5;}
                total+=trans*opacity*source;
            }
            if(m.heat>0.004){
                var glow=blaze(m.heat);
                if(kind==1){glow=glow*c.params.z+vec3f(24.,17.,9.)*exp(-age*18.)*smoothstep(0.2,0.9,m.heat);}
                let rate=select(1.15,5.,kind==1);
                total+=trans*glow*(1.-exp(-stride*rate*m.density*strength*(0.25+m.heat)));
            }
            trans*=1.-opacity;
            if(trans<0.015){break;}
            t+=stride;
        }
        if(trans<0.015){trans=0.; break;}
    }
    // The composite scales the clouds with the sky.
    textureStore(picture,id.xy,vec4f(total/max(f.air.x,0.01),1.-trans));
}
`;

// encode() draws into its own full resolution target (premultiplied, like the
// classic smoke target); volumes is the draw list, sorted back to front.
export function createSmoke(device, frameLayout) {
    const { COMPUTE, VERTEX, FRAGMENT } = GPUShaderStage;
    const info = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const bodies = device.createBuffer({ label: 'Smoke volumes', size: MAX * 48,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const atlasTexture = device.createTexture({ label: 'Smoke light', size: ATLAS, dimension: '3d', format: 'rgba16float',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING });
    const atlas = atlasTexture.createView();
    const field = turbulenceTexture();
    const { width: nw, height: nh, depth: nd, data } = field.image;
    const noise = device.createTexture({ label: 'Smoke noise', size: [nw, nh, nd], dimension: '3d', format: 'r8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    device.queue.writeTexture({ texture: noise }, data, { bytesPerRow: nw, rowsPerImage: nh }, [nw, nh, nd]);
    field.dispose();
    const noiseView = noise.createView();
    const clamped = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
    const repeat = device.createSampler({ minFilter: 'linear', magFilter: 'linear',
        addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });
    const all = VERTEX | FRAGMENT;
    const gridLayout = device.createBindGroupLayout({ entries: [
        { binding: 0, visibility: COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: COMPUTE, buffer: { type: 'uniform' } },
        { binding: 2, visibility: COMPUTE, storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } },
        { binding: 4, visibility: COMPUTE, texture: { viewDimension: '3d' } },
        { binding: 5, visibility: COMPUTE, sampler: {} },
    ] });
    const marchLayout = device.createBindGroupLayout({ entries: [
        { binding: 0, visibility: all, buffer: { type: 'uniform' } },
        { binding: 1, visibility: all, buffer: { type: 'uniform' } },
        { binding: 2, visibility: FRAGMENT, texture: { viewDimension: '3d' } },
        { binding: 3, visibility: FRAGMENT, sampler: {} },
        { binding: 4, visibility: FRAGMENT, texture: { viewDimension: '3d' } },
        { binding: 5, visibility: FRAGMENT, sampler: {} },
        { binding: 6, visibility: FRAGMENT, texture: { sampleType: 'depth' } },
    ] });
    const rayLayout = device.createBindGroupLayout({ entries: [
        { binding: 0, visibility: COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: COMPUTE, buffer: { type: 'uniform' } },
        { binding: 2, visibility: COMPUTE, texture: { viewDimension: '3d' } },
        { binding: 3, visibility: COMPUTE, sampler: {} },
        { binding: 4, visibility: COMPUTE, texture: { viewDimension: '3d' } },
        { binding: 5, visibility: COMPUTE, sampler: {} },
        { binding: 6, visibility: COMPUTE, texture: { sampleType: 'depth' } },
        { binding: 7, visibility: COMPUTE, storageTexture: { access: 'write-only', format: 'rgba16float' } },
    ] });
    const entries = resources => resources.map((resource, binding) => ({ binding, resource }));
    const gridGroup = device.createBindGroup({ layout: gridLayout,
        entries: [...entries([{ buffer: info }, { buffer: bodies }, atlas]),
            { binding: 4, resource: noiseView }, { binding: 5, resource: repeat }] });
    const layouts = traceLayouts(device);
    const gridModule = device.createShaderModule({ label: 'Smoke light', code: gridShader });
    const marchModule = device.createShaderModule({ label: 'Smoke', code: marchShader });
    const marchPipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [frameLayout, marchLayout, layouts.view] });
    // The shadow goes under the clouds, the flame jets over them.
    const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
    const under = { srcFactor: 'one-minus-dst-alpha', dstFactor: 'one' };
    const draw = (vertex, fragment, topology, keep) => device.createRenderPipelineAsync({
        layout: marchPipelineLayout,
        vertex: { module: marchModule, entryPoint: vertex },
        fragment: { module: marchModule, entryPoint: fragment,
            targets: [{ format: 'rgba16float', blend: { color: keep, alpha: keep } }] },
        primitive: { topology },
    });
    let grid, shade, march, jets, target = null, view = null, width = 0, height = 0;
    const groups = new Map();
    const ready = Promise.all([
        device.createComputePipelineAsync({
            layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout, gridLayout, layouts.compute] }),
            compute: { module: gridModule, entryPoint: 'light' } }),
        device.createComputePipelineAsync({
            layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout, rayLayout] }),
            compute: { module: marchModule, entryPoint: 'integrate' } }),
        draw('fullscreen', 'shade', 'triangle-list', under),
        draw('bounds', 'jet', 'triangle-strip', over),
    ]).then(([a, b, c, d]) => { grid = a; march = b; shade = c; jets = d; });

    const upload = new Float32Array(MAX * 12);
    const counts = new Float32Array(4);
    function resize(w, h) {
        if (w === width && h === height) return;
        target?.destroy();
        width = w;
        height = h;
        target = device.createTexture({ label: 'Ultra smoke', size: [w, h], format: 'rgba16float',
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT |
                GPUTextureUsage.STORAGE_BINDING });
        view = target.createView();
        groups.clear();
    }
    // computeGroup and viewGroup: rays.group('compute'|'view', ...). depth: the
    // full resolution scene depth. volumes: items.volumes.
    function encode(encoder, { frameGroup, computeGroup, viewGroup, depth, volumes, timing }) {
        if (!march || !view) return false;
        // Keep the nearest, which are last in the list.
        const count = Math.min(MAX, volumes.length), first = volumes.length - count;
        for (let i = 0; i < count; i++) upload.set(volumes[first + i], i * 12);
        // The two depth buffers take turns: one pair of groups for each.
        let bound = groups.get(depth);
        if (!bound) {
            bound = {
                march: device.createBindGroup({ layout: marchLayout,
                    entries: entries([{ buffer: info }, { buffer: bodies }, atlas, clamped, noiseView, repeat, depth]) }),
                rays: device.createBindGroup({ layout: rayLayout,
                    entries: entries([{ buffer: info }, { buffer: bodies }, atlas, clamped, noiseView, repeat, depth, view]) }),
            };
            groups.set(depth, bound);
        }
        if (count) {
            counts[0] = count;
            device.queue.writeBuffer(info, 0, counts);
            device.queue.writeBuffer(bodies, 0, upload, 0, count * 12);
            const pass = encoder.beginComputePass({ label: 'Ultra smoke light', ...(timing && { timestampWrites: timing(0) }) });
            pass.setPipeline(grid);
            pass.setBindGroup(0, frameGroup);
            pass.setBindGroup(1, gridGroup);
            pass.setBindGroup(2, computeGroup);
            pass.dispatchWorkgroups(ATLAS[0] / 4, Math.ceil(count / ACROSS) * CELLS / 4, CELLS / 4);
            pass.end();
        }
        let jetting = false;
        for (let i = 0; i < count; i++) jetting ||= upload[i * 12 + 3] === 6;
        if (count) {
            const rays = encoder.beginComputePass({ label: 'Ultra smoke march',
                ...(timing && { timestampWrites: timing(1) }) });
            rays.setPipeline(march);
            rays.setBindGroup(0, frameGroup);
            rays.setBindGroup(1, bound.rays);
            rays.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
            rays.end();
        }
        // Without volumes this only clears the target.
        const pass = encoder.beginRenderPass({ label: 'Ultra smoke',
            colorAttachments: [{ view, loadOp: count ? 'load' : 'clear', storeOp: 'store' }],
            timestampWrites: timing ? timing(2) : undefined });
        if (count) {
            pass.setBindGroup(0, frameGroup);
            pass.setBindGroup(1, bound.march);
            pass.setBindGroup(2, viewGroup);
            pass.setPipeline(shade);
            pass.draw(3);
            if (jetting) {
                pass.setPipeline(jets);
                for (let i = 0; i < count; i++) if (upload[i * 12 + 3] === 6) pass.draw(4, 1, 0, i);
            }
        }
        pass.end();
        return true;
    }
    function dispose() {
        target?.destroy();
        atlasTexture.destroy();
        noise.destroy();
        info.destroy();
        bodies.destroy();
        width = height = 0;
    }
    return { ready, resize, encode, dispose, get view() { return view; } };
}
