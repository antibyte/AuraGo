import { fixtureSlots } from './fixture-grid.js';

// Camera matrices already include reversed WebGPU depth (near 1, far 0).
// Only the orthographic shadow map uses conventional depth. Texture Y points down.
export const common = /* wgsl */ `
struct Light { p: vec4f, rgb: vec4f }
struct Frame {
    vp: mat4x4f, inverse: mat4x4f, shadow: mat4x4f, previous: mat4x4f, hud: mat4x4f,
    eye: vec4f, oldEye: vec4f, sun: vec4f, sunTint: vec4f,
    fog: vec4f, sky: vec4f, ambient: vec4f, size: vec4f,
    weather: vec4f, counts: vec4f, flash: vec4f, lights: array<Light, 16>, inverseHud: mat4x4f,
    // Ray-traced Ultra. vp, inverse and previous carry the jitter of their frame; still and
    // oldStill do not. ray: frame index, ray lights, cache adaptation, seconds. lens: jitter
    // of this and the previous frame in pixels. glow: sun radiance and tangent of its radius.
    // air: sky scale, fog scale, exposure bias, saturation. look and oldLook: view to world.
    still: mat4x4f, oldStill: mat4x4f, look: mat4x4f,
    ray: vec4f, lens: vec4f, glow: vec4f, air: vec4f,
    // rt: indirect light, reflections, shafts, histories to restart (bit mask).
    oldInverse: mat4x4f, oldLook: mat4x4f, rt: vec4f,
    // mood.js. Shade tint and contrast, light tint and saturation, zenith and cloud
    // threshold, horizon opposite the light and beams, then veil and halo.
    mood: array<vec4f, 5>,
    fixtures: array<vec4f, ${fixtureSlots}>
}
// Moving lights come first. The remaining lights depend on the shaded point, never on the eye.
fn lightSpan(p:vec3f) -> vec3u {
    let tile=clamp(vec2i(floor(p.xz*0.125))+vec2i(8,6),vec2i(0),vec2i(15,11));
    let cell=f.fixtures[2+tile.x+tile.y*16];
    let below=p.y<cell.w;
    let range=vec2u(select(cell.xy,cell.yz,below));
    return vec3u(range.x,range.y-range.x+u32(f.counts.x),select(0u,1u,below));
}
fn sceneLight(span:vec3u,i:u32) -> Light {
    if(i<u32(f.counts.x)){return f.lights[i];}
    let source=f.fixtures[span.x+i-u32(f.counts.x)];
    let hue=f.fixtures[span.z];
    var power=source.w;
    if(power<0.){power=-power*(1.+0.105*sin(f.eye.w*9.+source.x)+0.069*cos(f.eye.w*17.+source.z));}
    return Light(vec4f(source.xyz,hue.w),vec4f(hue.rgb*(power*0.38),0.));
}
fn incidentFlux(p:vec3f) -> vec3f {
    var flux=vec3f(0.);
    let span=lightSpan(p);
    for(var i=0u;i<span.y;i++){
        let lamp=sceneLight(span,i);
        flux+=lamp.rgb.rgb*attenuation(lamp.p.xyz-p,lamp.p.w);
    }
    return flux;
}
struct ObjectData { model: mat4x4f, tint: vec4f, params: vec4f, emission: vec4f }
struct Cloud { center: vec4f, extent: vec4f, params: vec4f }
@group(0) @binding(0) var<uniform> f: Frame;
@group(0) @binding(1) var<storage, read> objects: array<ObjectData>;
@group(0) @binding(2) var<storage, read> clouds: array<Cloud>;

fn clip(p: vec4f) -> vec4f { return vec4f(p.xy, (p.z+p.w)*0.5, p.w); }
fn screen(p: vec4f) -> vec2f { return p.xy / p.w * vec2f(0.5,-0.5) + 0.5; }
fn inside(uv: vec2f) -> bool { return all(uv>vec2f(0)) && all(uv<vec2f(1)); }
fn world(uv: vec2f, z: f32) -> vec3f {
    let v=f.inverse*vec4f((uv-0.5)*vec2f(2,-2),z,1);
    return v.xyz/v.w;
}
fn hash(p: vec3f) -> f32 {
    var v=fract(p*0.1031);
    v+=dot(v,v.yzx+33.33);
    return fract((v.x+v.y)*v.z);
}
fn noise(p: vec2f) -> f32 {
    let a=floor(p); let u=smoothstep(vec2f(0),vec2f(1),fract(p));
    return mix(mix(hash(vec3f(a,3)),hash(vec3f(a+vec2f(1,0),3)),u.x),
        mix(hash(vec3f(a+vec2f(0,1),3)),hash(vec3f(a+1,3)),u.x),u.y);
}
// Air thickens towards the horizon: warm on the side of the light, cooler
// and clearer opposite it. The same colour hides distant scenery.
fn horizon(ray: vec3f) -> vec3f {
    let along=dot(ray.xz,f.sun.xz)/max(0.0001,length(ray.xz)*length(f.sun.xz));
    return mix(f.mood[3].rgb,f.fog.rgb,smoothstep(-0.75,0.8,along));
}
fn clearSky(ray: vec3f) -> vec3f {
    return mix(f.mood[2].rgb,horizon(ray),exp(-3.4*max(0.,ray.y)));
}
fn cloudPlane(ray: vec3f) -> vec2f {
    return ray.xz/(max(0.,ray.y)+0.19)*2.1;
}
fn cloudMass(uv: vec2f) -> f32 {
    return noise(uv)*0.68+0.32*noise(uv*3.1);
}
fn sunGlow(alignment: f32) -> f32 {
    return f.mood[4].y*(pow(alignment,5.)*0.1+pow(alignment,24.)*0.3+pow(alignment,460.)*1.35);
}
// The broad shapes only, for reflections, window glass and the lower levels.
fn atmosphere(ray: vec3f) -> vec3f {
    let alignment=max(0.,dot(ray,f.sun.xyz));
    let night=f.sky.w;
    let clear=clearSky(ray);
    let density=cloudMass(cloudPlane(ray)+vec2f(f.eye.w*0.014,0.))-f.mood[2].w;
    let cloud=smoothstep(0.38,0.74,density)*smoothstep(0.015,0.22,ray.y);
    let bright=mix(horizon(ray)*(0.66+alignment*0.5),clear*1.2+f.sunTint.rgb*0.03,night);
    return mix(clear,bright,cloud*0.62)+
        f.sunTint.rgb*(sunGlow(alignment)+smoothstep(0.9996,0.99994,alignment)*3.)*(1.-0.68*cloud)*mix(1.,0.22,night);
}
// The sky itself. Evaluate it for uncovered pixels only.
fn heavens(ray: vec3f) -> vec3f {
    let sun=f.sun.xyz;
    let alignment=max(0.,dot(ray,sun));
    let up=max(0.,ray.y);
    let night=f.sky.w;
    let halo=f.mood[4].y;
    let clear=clearSky(ray);
    let air=horizon(ray);
    let plane=cloudPlane(ray);
    let uv=plane+vec2f(f.eye.w*0.014,0.);
    let turned=vec2f(uv.x-uv.y,uv.x+uv.y);
    let detail=0.17*(noise(turned*6.5+f.eye.w*0.008)-0.5)+0.075*(noise(uv*28.)-0.5)+0.035*(noise(turned*43.)-0.5);
    let mass=cloudMass(uv);
    let density=mass+detail-f.mood[2].w;
    // Compare with the cloud a little closer to the light: its lit flank is the thinner side.
    let toward=cloudPlane(sun)-plane;
    let flank=cloudMass(uv+toward*(0.17/max(0.2,length(toward))));
    let lit=clamp(0.5+2.4*(mass-flank)+1.3*detail,0.,1.);
    let fade=smoothstep(0.015,0.22,up);
    let cloud=smoothstep(0.38,0.68,density)*fade;
    let core=smoothstep(0.5,0.92,density);
    let through=pow(alignment,6.);
    let heavy=clamp(-4.5*f.mood[2].w,0.,1.)*(1.-night);
    let top=mix(air*mix(0.66,0.58,heavy)+f.sunTint.rgb*halo*(0.3+0.5*through),clear*1.35+f.sunTint.rgb*(0.045+0.2*through),night);
    let belly=mix(mix(f.mood[2].rgb,air,0.56)*mix(0.74,0.55,heavy),clear*0.62,night);
    var rgb=clear;
    // Ice clouds far above, drawn out by the wind.
    let high=ray.xz/(up+0.42);
    let drawn=vec2f(high.x*0.8+high.y*0.6,high.y*0.8-high.x*0.6)*vec2f(1.7,7.5)+vec2f(f.eye.w*0.006,0.);
    let strand=noise(drawn+2.3*noise(drawn.yx*0.21))*0.64+0.36*noise(drawn*vec2f(2.2,2.7)+7.);
    rgb=mix(rgb,mix(air,top,0.5),smoothstep(0.4,0.92,strand)*f.mood[4].x*smoothstep(0.04,0.32,up)*mix(0.55,0.16,night));
    if(night>0.5){
        // A few bright stars, many faint ones, denser along one band.
        let band=exp(-pow(dot(ray,vec3f(0.45,0.52,0.726))*3.1,2.));
        let cell=floor(ray*300.);
        let seed=hash(cell);
        let size=fract(seed*8713.);
        let star=step(0.9973-0.0035*band,seed)*(0.1+1.35*pow(size,7.))*(0.8+0.2*sin(f.eye.w*(1.5+4.*size)+size*40.));
        rgb+=mix(vec3f(0.7,0.84,1.1),vec3f(1.1,0.86,0.66),fract(size*17.))*star*smoothstep(0.03,0.3,up);
        rgb+=vec3f(0.019,0.023,0.037)*band*(0.35+noise(ray.xy*6.+ray.z*4.))*smoothstep(0.05,0.5,up);
    }
    let glow=sunGlow(alignment)*mix(1.,0.3,night);
    // The light of a low sun lies along the horizon.
    let low=exp(-9.*up)*pow(max(0.,dot(normalize(ray.xz+vec2f(0.0001)),normalize(sun.xz))),4.);
    rgb+=f.sunTint.rgb*(glow+low*halo*mix(0.16,0.02,night)*(1.-sun.y));
    if(night>0.5){
        let q=(ray-sun*alignment)*37.;
        let r2=dot(q,q);
        let seas=noise(q.xz*1.9+4.)*0.6+noise(q.zx*4.7+q.y*3.)*0.4;
        rgb=mix(rgb,vec3f(0.95,0.97,0.92)*(0.72+0.7*smoothstep(0.25,0.7,seas))*(1.-0.3*r2),
            (1.-smoothstep(0.86,1.06,r2))*step(0.5,alignment));
    }else{
        rgb+=f.sunTint.rgb*halo*smoothstep(0.9996,0.99994,alignment)*5.;
    }
    let edge=cloud*(1.-cloud)*4.*(pow(alignment,7.)*mix(0.62,0.3,night)+mix(0.05,0.02,night))*halo;
    let covered=mix(top,belly,clamp(core*0.62+(1.-lit)*0.62-0.14,0.,1.));
    rgb=mix(rgb,covered,cloud*mix(0.86,0.74,night))+f.sunTint.rgb*edge;
    // In thick air the haze climbs past the hills, so they never stand out pale
    // against a darker sky.
    return mix(air,rgb,smoothstep(0.15*f.mood[4].z,max(0.01,f.mood[4].z),up));
}
// Film curve, then the print: a soft S, tinted shades and lights, saturation.
// The exponent returns what the S takes from the shadows, where people hide.
fn grade(c: vec3f) -> vec3f {
    let x=max(c,vec3f(0));
    let film=clamp(x*(2.51*x+0.03)/(x*(2.43*x+0.59)+0.14),vec3f(0),vec3f(1));
    var print=pow(film,vec3f(0.428));
    let luma=dot(print,vec3f(0.24,0.68,0.08));
    print=max(vec3f(0.),mix(vec3f(luma),print,f.mood[1].w));
    print=mix(print,print*print*(3.-2.*print),f.mood[0].w);
    return print*mix(f.mood[0].rgb,f.mood[1].rgb,smoothstep(0.08,0.8,luma));
}
// Small waves on open water, as slopes in x and z.
fn waveSlope(p: vec2f, footprint: f32) -> vec2f {
    let t=f.eye.w;
    var slope=vec2f(0);
    var k=vec2f(2.1,1.3);
    var amount=0.017;
    for(var i=0;i<5;i++){
        let fade=1.-smoothstep(0.6,2.2,footprint*length(k));
        let phase=dot(p,k)+t*(1.1+0.35*f32(i))+3.*noise(p*0.31*f32(i+1));
        slope+=normalize(k)*cos(phase)*amount*fade;
        k=mat2x2f(0.34,1.25,-1.25,0.34)*k;
        amount*=0.82;
    }
    return slope;
}
fn grid(p: vec3f) -> vec3f { return p.xzy/vec3f(128,85.333333,22)+vec3f(0.5,0.5,0); }
fn inGrid(q: vec3f) -> bool { return all(q>=vec3f(0)) && all(q<vec3f(1)); }
fn attenuation(delta: vec3f, radius: f32) -> f32 {
    let r2=dot(delta,delta);
    return pow(max(0.,1.-r2/(radius*radius)),2.)/(1.+r2);
}
struct Quad { @builtin(position) pos: vec4f, @location(0) uv: vec2f }
@vertex fn fullscreen(@builtin(vertex_index) i: u32) -> Quad {
    var q: Quad;
    q.uv=vec2f(f32((i<<1u)&2u),f32(i&2u));
    q.pos=vec4f(q.uv*vec2f(2,-2)+vec2f(-1,1),0,1);
    return q;
}
`;
