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
fn atmosphere(ray: vec3f) -> vec3f {
    let alignment=max(0.,dot(ray,f.sun.xyz));
    let up=max(0.,ray.y);
    let uv=ray.xz/(up+0.19)*2.1+vec2f(f.eye.w*0.014,0.);
    var density=noise(uv)*0.68+0.32*noise(uv*3.1);
    if(f.counts.y>=3.){
        let detail=vec2f(uv.x-uv.y,uv.x+uv.y);
        density+=0.15*(noise(detail*6.5+f.eye.w*0.008)-0.5)+0.067*(noise(uv*28.)-0.5);
    }
    let cloud=smoothstep(0.3,0.82,density);
    let night=f.sky.w;
    let base=mix(f.fog.rgb,f.sky.rgb,smoothstep(-0.05,0.71,up));
    var lit=mix(base,f.fog.rgb*(0.6+alignment*0.55),cloud*0.59);
    if(f.counts.y>=3.){
        // Backlight the thin shoulders of the same clouds seen in reflections.
        let height=smoothstep(0.025,0.34,up);
        let rim=smoothstep(0.31,0.51,density)*(1.-smoothstep(0.51,0.66,density));
        lit*=1.-0.35*height*cloud*cloud;
        lit+=f.sunTint.rgb*rim*height*(0.1+pow(alignment,6.))*mix(0.46,0.074,night);
    }
    let halo=pow(alignment,24.)*0.31+pow(alignment,460.)*1.35+smoothstep(0.9996,0.99994,alignment)*3.;
    let stars=step(0.9988,hash(floor(ray*320.)))*night*smoothstep(0.03,0.33,up)*select(1.,1.-cloud,f.counts.y>=3.);
    return lit+f.sunTint.rgb*halo*(1.-0.68*cloud)*mix(1.,0.22,night)+stars*0.41;
}
fn grade(c: vec3f) -> vec3f {
    let x=max(c,vec3f(0));
    let film=clamp(x*(2.51*x+0.03)/(x*(2.43*x+0.59)+0.14),vec3f(0),vec3f(1));
    return pow(film,vec3f(0.45454));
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
