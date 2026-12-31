import { common } from './gpu-common.js';
import { smokeField, fireField } from './gpu-plumes.js';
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
${smokeField}
${fireField}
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
    let chimney=kind==4;
    let gust=kind==5;
    let speed=select(0.12,0.26,blast);
    let flow=select(vec3f(0.047,-speed,0.036),vec3f(-0.19,-0.032,0.021),gust)*f.eye.w;
    var steps=select(7,select(14,22,smoke || hot),f.counts.y>=2.);
    if(dust || gust || chimney || near>31.){steps=select(4,8,f.counts.y>=2.);}
    let ds=(end-near)/f32(steps);
    let jitter=fract(52.982919*fract(dot(floor(v.pos.xy),vec2f(0.06711056,0.00583715))));
    var trans=1.;
    var total=vec3f(0.);
    let sv=clamp(dot(ray,f.sun.xyz),0.,1.);
    let probe=grid(c.center.xyz);
    var lighting=1.;
    if(inGrid(probe) && f.counts.y>=2.){lighting=0.37+0.63*textureSampleLevel(probes,clampLight,probe,0.).y;}
    let illumination=mix(vec3f(0.37,0.42,0.5),f.sunTint.rgb,0.49)*lighting*mix(1.,0.46,f.sky.w);
    // Approximate the local lighting gradient across the volume once
    // per ray, so nearby lamps tint the facing side of a cloud.
    let lightNear=incidentFlux(f.eye.xyz+ray*near);
    let lightFar=incidentFlux(f.eye.xyz+ray*end);
    let lightDir=normalize(f.sun.xyz/extent);
    let rim=pow(sv,8.);
    let flash=select(0.,1.-smoothstep(0.1,0.76,age),blast);
    let cooling=1.-smoothstep(0.07,0.92+0.23*c.params.w,age);
    let cool=smoothstep(0.43,1.2,age);
    let roll=0.6*(1.-exp(-max(0.,age)*2.4))*(1.-cool);
    for(var i=0;i<steps;i++){
        let p=o+d*(near+(f32(i)+0.22+0.56*jitter)*ds);
        if(fire){
            let gas=burning(p,seed,c.params.w);
            if(gas.mass<0.003){continue;}
            let h=gas.heat;
            let soot=gas.soot;
            let black=vec3f(0.016,0.016,0.017)+illumination*(0.31*gas.fold+0.07*p.y)*(1.-0.58*c.params.w);
            let reflected=vec3f(0.69,0.081,0.006)*max(0.,0.34-p.y)*gas.roll*c.params.z;
            let core=vec3f(6.7,0.73,0.016)*h+vec3f(3.3,4.2,1.38)*h*h*h*h;
            let emit=core*mix(0.59,1.36,gas.fold)*c.params.z;
            let opacity=1.-exp(-gas.mass*strength*ds*(0.43+soot*(0.94+0.69*c.params.w)+h*1.49));
            total+=trans*opacity*(black+reflected+emit);
            trans*=1.-opacity;
            if(trans<0.007){break;}
            continue;
        }
        let radius=length(p);
        var q:vec3f;
        var billow:f32;
        var eddy:f32;
        var noise:f32;
        var density:f32;
        if(smoke || chimney){
            let puff=plume(p,seed,drift());
            q=puff.q;
            billow=puff.large;
            eddy=puff.small;
            let erosion=(curl(q.yzx*4.76+vec3f(0.46,-0.28,0.63)*eddy)-0.5)*0.63;
            if(chimney){density=driftingAsh(p,billow,eddy,erosion);}
            else{density=smokeShape(p,puff,erosion);}
            noise=erosion;
        }else{
            // The core rises faster than the shoulders of the fireball.
            var base=p;
            if(blast){
                // Ease out radial expansion before the rising smoke stretches into a cone.
                base+=vec3f(p.x*p.y,(dot(p.xz,p.xz)-0.31)*1.32,p.z*p.y)*roll;
                base.x-=cool*0.22*p.y;
            }
            q=base*0.7+seed+flow;
            billow=curl(q);
            eddy=curl(base*1.52+flow*1.71+0.62*billow+seed.zxy);
            let fine=curl(base*3.6+flow*2.7+vec3f(eddy*0.5));
            noise=(billow-0.5)*1.27+(eddy-0.5)*0.89+(fine-0.5)*0.36;
            density=smoothstep(-0.15,0.39,0.88-radius+noise)*(1.-smoothstep(0.81,1.18,radius));
            if(blast && cool>0.){density=mix(density,driftingAsh(p,billow,eddy,fine-0.5),cool);}
        }
        if(gust){
            density=smoothstep(-0.19,0.44,0.66-radius+noise-0.21*p.y)*(1.-smoothstep(0.64,1.,radius));
        }
        if(density<0.003){continue;}
        let sky=curl(q+lightDir*0.17);
        var transmission=1.;
        if(f.counts.y>=2. && (smoke || blast)){
            // Two coarse steps towards the sun. Denser folds cast a soft
            // shadow into the plume without paying for a second full march.
            let first=0.86-length(p+lightDir*0.24)+(sky-0.5)*1.5;
            let second=0.86-length(p+lightDir*0.55)+(curl(q+lightDir*0.385)-0.5)*1.5;
            transmission=exp(-0.88*select(1.,strength,smoke)*(smoothstep(-0.1,0.4,first)+smoothstep(-0.1,0.4,second)));
        }
        let local=mix(lightNear,lightFar,(f32(i)+0.5)/f32(steps));
        let tint=local/(1.+local*0.37);
        let scatter=clamp(0.43+p.y*0.33+1.6*(billow-sky)+0.62*(eddy-0.5)+0.23*(1.-density),0.05,1.);
        let silver=rim*(1.-density);
        var colour=vec3f(0.032,0.037,0.046)+illumination*(scatter*scatter*(0.39+0.93*transmission)+silver*0.42)+tint*0.16;
        var sigma=select(0.95,2.38,smoke);
        if(smoke || chimney){
            let fold=clamp(scatter+noise*1.32+0.76*(billow-sky),0.,1.);
            let soft=(0.098+0.46*fold+0.12*p.y)*(0.36+0.62*transmission);
            let sun=(0.41+0.66*fold+0.76*silver)*transmission;
            colour=vec3f(0.034,0.039,0.048)+illumination*(soft+sun)+tint*0.14;
            if(smoke){sigma*=mix(0.38+1.24*eddy,1.,strength);}
        }
        if(dust){colour*=vec3f(1.13,0.86,0.61);sigma=0.72;}
        if(gust){
            colour=c.params.rgb*(0.34+illumination*(0.66+0.69*scatter+0.36*silver))+tint*0.19;
        }
        if(chimney){colour*=select(0.19,1.34,c.params.y>0.5);sigma=0.57;}
        if(blast){
            let shape=length(p.xz)+abs(p.y+0.05)*0.63;
            let soot=smoothstep(0.46,0.73,eddy+0.43*(radius-0.61))*smoothstep(0.03,0.35,age);
            let heat=clamp(1.06+0.08*flash-shape+noise*1.38+0.69*(eddy-0.5),0.,1.)*cooling*(1.-0.84*soot);
            let ember=vec3f(9.2,1.58,0.081)*heat*heat+vec3f(5.,3.2,0.65)*pow(heat,6.);
            let light=vec3f(6.,3.2,0.85)*exp(-age*12.)*smoothstep(0.04,0.76,heat+noise);
            let ash=colour*vec3f(0.63,0.59,0.55)*(1.-0.51*soot);
            // Cooler outer lobes stay orange even at the peak of the flash.
            let core=pow(heat,5.)*(1.-smoothstep(0.03,0.35,age));
            let shell=mix(vec3f(1.),vec3f(1.,0.24,0.045),flash*(1.-core));
            colour=(ash+(ember+light)*c.params.z)*shell;
            sigma=mix(1.42,0.27,flash)+heat*2.4;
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
