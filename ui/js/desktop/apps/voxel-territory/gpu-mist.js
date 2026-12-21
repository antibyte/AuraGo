import { common } from './gpu-common.js';
import { jetWGSL } from './flame-shader.js';

// A conservative rectangle limits work to the projected volume. March only
// the visible part of each ellipsoid or tapered jet up to the nearest solid.
export const mist = common + /* wgsl */ `
@group(1) @binding(0) var zmap: texture_depth_2d;
@group(1) @binding(1) var turbulence: texture_3d<f32>;
@group(1) @binding(2) var repeatNoise: sampler;
@group(1) @binding(3) var probes: texture_3d<f32>;
@group(1) @binding(4) var clampLight: sampler;
struct Rect {
    @builtin(position) pos: vec4f,
    @location(0) uv: vec2f,
    @location(1) @interpolate(flat) index: u32
}
fn corner(i:u32) -> vec2f {
    return vec2f(f32(i&1u),f32(i>>1u))*2.-1.;
}
fn curl(q:vec3f) -> f32 { return textureSampleLevel(turbulence,repeatNoise,q,0.).r; }
${jetWGSL}
@vertex fn bounds(@builtin(vertex_index) i:u32,@builtin(instance_index) index:u32) -> Rect {
    let c=clouds[index];
    if(c.center.w==6.){
        let pos=jetBounds(c,corner(i));
        return Rect(vec4f(pos,0,1),pos*vec2f(.5,-.5)+.5,index);
    }
    let h=f.vp*vec4f(c.center.xyz,1);
    // Project the ellipsoid, including the 1.18 density envelope. A
    // bounding sphere around flat dust used to shade most of the screen.
    let extent=c.extent.xyz*1.19;
    let rows=transpose(f.vp);
    let x=rows[0].xyz*extent;
    let y=rows[1].xyz*extent;
    let w=rows[3].xyz*extent;
    let rw=length(w);
    let xy=corner(i);
    var ndc=xy;
    if(h.w>rw+0.001){
        // Tangent planes in clip space solve |x - u*w|² = (h.x - u*h.w)².
        let a=h.w*h.w-dot(w,w);
        let b=h.xy*h.w-vec2f(dot(x,w),dot(y,w));
        let d=h.xy*h.xy-vec2f(dot(x,x),dot(y,y));
        ndc=clamp((b+xy*sqrt(max(vec2f(0.),b*b-a*d)))/a,vec2f(-1),vec2f(1));
    }else if(h.w< -rw){ndc=vec2f(-1);}
    return Rect(vec4f(ndc,0,1),ndc*vec2f(0.5,-0.5)+0.5,index);
}
@fragment fn integrate(v:Rect) -> @location(0) vec4f {
    let c=clouds[v.index];
    let kind=i32(c.center.w);
    let extent=c.extent.xyz;
    let ray=normalize(world(v.uv,0.)-f.eye.xyz);
    if(kind==6){
        let depth=textureLoad(zmap,vec2i(v.uv*f.size.xy),0);
        return integrateJet(c,ray,distance(f.eye.xyz,world(v.uv,depth)),v.pos.xy);
    }
    let o=(f.eye.xyz-c.center.xyz)/extent;
    let d=ray/extent;
    let a=dot(d,d); let b=dot(o,d);
    let disc=b*b-a*(dot(o,o)-1.3924);
    if(disc<=0.){discard;}
    let near=max(0.032,(-b-sqrt(disc))/a);
    let depth=textureLoad(zmap,vec2i(v.uv*f.size.xy),0);
    let limit=distance(f.eye.xyz,world(v.uv,depth));
    let end=min(limit,(-b+sqrt(disc))/a);
    if(end<=near){discard;}
    let age=c.params.x;
    let strength=c.extent.w;
    let seed=c.center.xyz*0.073;
    let hot=kind==1 || kind==2;
    let blast=kind==1;
    let fire=kind==2;
    let smoke=kind==0;
    let dust=kind==3;
    let drift=kind==5;
    let speed=select(0.12,0.52,hot);
    let flow=select(vec3f(0.047,-speed,0.036),vec3f(-0.19,-0.032,0.021),drift)*f.eye.w;
    var steps=select(7,select(14,22,smoke || hot),f.counts.y>=2.);
    if(dust || drift || kind==4 || near>31.){steps=select(4,8,f.counts.y>=2.);}
    let ds=(end-near)/f32(steps);
    let jitter=hash(vec3f(floor(v.pos.xy),2.));
    var trans=1.;
    var total=vec3f(0.);
    let sv=clamp(dot(ray,f.sun.xyz),0.,1.);
    let probe=grid(c.center.xyz);
    var lighting=1.;
    if(inGrid(probe) && f.counts.y>=2.){lighting=0.37+0.63*textureSampleLevel(probes,clampLight,probe,0.).y;}
    let illumination=mix(vec3f(0.37,0.42,0.5),f.sunTint.rgb,0.49)*lighting*mix(1.,0.46,f.sky.w);
    // Approximate the local lighting gradient across the volume once
    // per ray, so nearby lamps tint the facing side of a cloud.
    var lightNear=vec3f(0.);
    var lightFar=vec3f(0.);
    for(var i=0u;i<u32(f.counts.x);i++){
        let lamp=f.lights[i];
        let toLamp=lamp.p.xyz-f.eye.xyz;
        lightNear+=lamp.rgb.rgb*attenuation(toLamp-ray*near,lamp.p.w);
        lightFar+=lamp.rgb.rgb*attenuation(toLamp-ray*end,lamp.p.w);
    }
    let lightDir=normalize(f.sun.xyz/extent);
    for(var i=0;i<steps;i++){
        let p=o+d*(near+(f32(i)+0.22+0.56*jitter)*ds);
        let q=p*0.7+seed+flow;
        let billow=curl(q);
        let eddy=curl(p*1.52+flow*1.71+0.62*billow+seed.zxy);
        let fine=curl(p*3.6+flow*2.7+vec3f(eddy*0.5));
        let noise=(billow-0.5)*1.27+(eddy-0.5)*0.89+(fine-0.5)*0.36;
        let radius=length(p);
        var density=smoothstep(-0.15,0.39,0.88-radius+noise)*(1.-smoothstep(0.81,1.18,radius));
        if(drift){
            density=smoothstep(-0.19,0.44,0.66-radius+noise-0.21*p.y)*(1.-smoothstep(0.64,1.,radius));
        }
        if(density<0.003){continue;}
        let sky=curl(q+lightDir*0.17);
        var transmission=1.;
        if(f.counts.y>=2. && (smoke || hot)){
            // Two coarse steps towards the sun. Denser folds cast a soft
            // shadow into the plume without paying for a second full march.
            let first=0.86-length(p+lightDir*0.24)+(sky-0.5)*1.5;
            let second=0.86-length(p+lightDir*0.55)+(curl(q+lightDir*0.385)-0.5)*1.5;
            transmission=exp(-0.88*select(1.,strength,smoke)*(smoothstep(-0.1,0.4,first)+smoothstep(-0.1,0.4,second)));
        }
        let local=mix(lightNear,lightFar,(f32(i)+0.5)/f32(steps));
        let tint=local/(1.+local*0.37);
        let scatter=clamp(0.43+p.y*0.33+1.6*(billow-sky)+0.62*(eddy-0.5)+0.23*(1.-density),0.05,1.);
        let silver=pow(sv,8.)*(1.-density);
        var colour=vec3f(0.032,0.037,0.046)+illumination*(scatter*scatter*(0.39+0.93*transmission)+silver*0.42)+tint*0.16;
        var sigma=select(0.95,2.38,smoke);
        if(smoke){sigma*=mix(0.38+1.24*eddy,1.,strength);}
        if(dust){colour*=vec3f(1.13,0.86,0.61);sigma=0.72;}
        if(drift){
            colour=c.params.rgb*(0.34+illumination*(0.66+0.69*scatter+0.36*silver))+tint*0.19;
        }
        if(kind==4){colour*=select(vec3f(0.41),vec3f(1.34),c.params.y>0.5);sigma=0.57;}
        if(hot){
            let taper=select(0.,max(0.,p.y+0.78)*0.29,fire);
            let shape=length(p.xz)*(1.+taper)+abs(p.y+select(0.05,0.53,fire))*0.63;
            // The first expanding shell transmits light from the core.
            // Otherwise metres of cold soot hide the flash on large blasts.
            let flame=select(0.,1.-smoothstep(0.10,0.76,age),blast);
            let heat=clamp(1.03+0.13*flame-shape+noise*1.2,0.,1.)*select(1.,1.-smoothstep(0.07,0.87,age),blast);
            let ember=vec3f(7.7,1.63,0.12)*heat*heat+vec3f(4.5,4.7,1.8)*pow(heat,5.);
            let flash=select(0.,5.4*exp(-age*10.)*smoothstep(0.02,0.86,heat+noise),blast);
            // Cool the surface before the centre. Preserve orange folds
            // through the bright part of the HDR curve.
            let core=pow(heat,5.)*(1.-smoothstep(0.03,0.35,age));
            let shell=mix(vec3f(1.),vec3f(1.,0.24,0.045),flame*(1.-core));
            colour=(colour*vec3f(0.48,0.41,0.35)+(ember+vec3f(1.,0.5,0.12)*flash)*c.params.z)*shell;
            sigma=mix(1.42,0.27,flame)+heat*2.4;
            if(fire){density*=1.-smoothstep(0.38,1.08,p.y);}
        }
        let opacity=1.-exp(-density*sigma*strength*ds);
        total+=trans*opacity*colour;
        trans*=1.-opacity;
        if(trans<0.007){break;}
    }
    let air=exp(-pow(f.fog.w*near,2.));
    return vec4f(mix(f.fog.rgb*(1.-trans),total,air),1.-trans);
}
`;

// Expand the existing point clouds into screen-facing quads, including the
// small weather particles. Offset in clip space so they keep their depth.
export const sprites = common + /* wgsl */ `
struct Sprite { @builtin(position) pos: vec4f, @location(0) xy: vec2f, @location(1) rgba: vec4f }
@vertex fn sprite(@builtin(vertex_index) i:u32,@builtin(instance_index) index:u32) -> Sprite {
    let o=objects[index];
    let xy=vec2f(f32(i&1u),f32(i>>1u))*2.-1.;
    var pos=select(f.vp*o.model[3],f.hud*o.model[3],o.params.w>0.);
    let size=max(vec2f(1.25),o.params.x*f.size.zw*f.size.xy/max(pos.w,0.01));
    pos=vec4f(pos.xy+xy*min(vec2f(280.),size)*pos.w/f.size.xy,pos.zw);
    return Sprite(pos,xy,o.tint);
}
@fragment fn glow(s:Sprite)->@location(0) vec4f{
    let t=max(0.,1.-dot(s.xy,s.xy));
    return vec4f(s.rgba.rgb,t*t*s.rgba.a);
}
`;
