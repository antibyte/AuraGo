import { common } from './gpu-common.js';
import { octahedralWGSL } from './gpu-sky.js';
import { tracing, traceLayouts } from './gpu-trace.js';
import { leadedWGSL, leadedLayout } from './gpu-leaded.js';

// 10 x 10 pixel columns at 1080p, 96 exponential slices.
const SIZE = [192, 108, 96], NEAR = 0.3, FAR = 90;

const slices = /* wgsl */ `
const FOG_SIZE = vec3u(${SIZE.join('u, ')}u);
const FOG_NEAR = ${NEAR.toFixed(2)};
const FOG_SPAN = ${Math.log(FAR / NEAR).toFixed(6)};
fn fogDistance(slice: f32) -> f32 { return FOG_NEAR*exp(FOG_SPAN*slice/f32(FOG_SIZE.z)); }
fn fogSlice(dist: f32) -> f32 { return clamp(log(max(dist,FOG_NEAR)/FOG_NEAR)/FOG_SPAN,0.,1.); }
`;

// The includer declares 'var fogVolume: texture_3d<f32>' and
// 'var fogSampler: sampler' (linear, clamped) in a group of its choice.
// Returns scattered light (rgb) and transmittance (a) up to 'dist' metres:
// colour * a + rgb.
export const fogWGSL = slices + /* wgsl */ `
// Cubic B-spline across the columns from four bilinear reads, so that neither
// the froxel grid nor its diamond shaped interpolation shows.
fn fogRead(uv: vec2f, z: f32) -> vec4f {
    let size=vec2f(FOG_SIZE.xy);
    let at=uv*size-0.5;
    let cell=floor(at);
    let t=at-cell;
    let t2=t*t; let t3=t2*t;
    let w0=(1.-3.*t+3.*t2-t3)/6.;
    let w1=(4.-6.*t2+3.*t3)/6.;
    let w2=(1.+3.*t+3.*t2-3.*t3)/6.;
    let w3=t3/6.;
    let g0=w0+w1;
    let g1=w2+w3;
    let a=(cell-0.5+w1/g0)/size;
    let b=(cell+1.5+w3/g1)/size;
    return g0.y*(g0.x*textureSampleLevel(fogVolume,fogSampler,vec3f(a.x,a.y,z),0.)
        +g1.x*textureSampleLevel(fogVolume,fogSampler,vec3f(b.x,a.y,z),0.))
        +g1.y*(g0.x*textureSampleLevel(fogVolume,fogSampler,vec3f(a.x,b.y,z),0.)
        +g1.x*textureSampleLevel(fogVolume,fogSampler,vec3f(b.x,b.y,z),0.));
}
fn fogAt(uv: vec2f, dist: f32) -> vec4f {
    let z=fogSlice(dist)-0.5/f32(FOG_SIZE.z);
    var v=fogRead(uv,z);
    // The first slice starts at the eye.
    v=mix(vec4f(0,0,0,1),v,clamp(dist/fogDistance(1.),0.,1.));
    // The sky colour already contains its atmosphere: only the light that
    // the air near the eye scatters on top of it remains.
    if(dist>150.){v=vec4f(v.rgb*0.6,mix(1.,v.a,0.25));}
    return v;
}
`;

const head = common + octahedralWGSL + slices + tracing + /* wgsl */ `
fn fogRay(uv: vec2f) -> vec3f {
    let view=vec3f((uv.x*2.-1.)/f.size.z,(1.-uv.y*2.)/f.size.w,-1);
    return normalize((f.look*vec4f(view,0)).xyz);
}
fn fogRandom(cell: vec3u) -> vec3f {
    var v=cell*vec3u(1664525u,389173u,741103u)+vec3u(1013904223u)+u32(f.ray.x)*vec3u(2246822519u,3266489917u,668265263u);
    v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y;
    v^=v>>vec3u(16u);
    v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y;
    return vec3f(v>>vec3u(8u))/16777216.;
}
// One sub-column position per column and frame, shared by all its slices and
// by the pass that measures how far the column sees.
fn fogColumn(column: vec2u) -> vec2f {
    return (vec2f(column)+fogRandom(vec3u(column,911u)).xy)/vec2f(FOG_SIZE.xy);
}
`;

// How far each column sees. Froxels behind that are never looked at: they
// cost no rays and cannot leak light through walls.
const reachShader = head + /* wgsl */ `
@group(1) @binding(0) var reachOut: texture_storage_2d<r32float, write>;
@compute @workgroup_size(8,8) fn measure(@builtin(global_invocation_id) id: vec3u) {
    if(any(id.xy>=FOG_SIZE.xy)){return;}
    let d=fogRay(fogColumn(id.xy));
    let h=rayNearestStatic(f.eye.xyz,d,${FAR}.);
    textureStore(reachOut,id.xy,vec4f(h.t));
}
`;

// Visibility is noisy and kept over frames; the unshadowed light is exact and
// current, so that flashes and flicker arrive at once.
const injectShader = head + leadedWGSL + /* wgsl */ `
@group(1) @binding(0) var past: texture_3d<f32>;
@group(1) @binding(1) var linearClamp: sampler;
@group(1) @binding(2) var seen: texture_storage_3d<rgba16float, write>;
@group(1) @binding(3) var scatter: texture_storage_3d<rgba16float, write>;
@group(1) @binding(4) var reach: texture_2d<f32>;
@group(1) @binding(5) var fogSky: texture_2d<f32>;
@group(1) @binding(6) var<uniform> info: vec4f;

fn fogNoise(p: vec3f) -> f32 {
    let a=floor(p); let u=smoothstep(vec3f(0),vec3f(1),p-a);
    return mix(mix(mix(hash(a),hash(a+vec3f(1,0,0)),u.x),mix(hash(a+vec3f(0,1,0)),hash(a+vec3f(1,1,0)),u.x),u.y),
        mix(mix(hash(a+vec3f(0,0,1)),hash(a+vec3f(1,0,1)),u.x),mix(hash(a+vec3f(0,1,1)),hash(a+vec3f(1,1,1)),u.x),u.y),u.z);
}
// Extinction per metre. Outdoors a thin haze that is denser near the ground
// and drifts in banks; indoor and tunnel air is almost clear.
// x = extinction, y = how much this is the air of a room or tunnel.
fn fogDensity(p: vec3f, sky: f32) -> vec2f {
    let h=max(p.y,0.);
    let height=0.22+0.58*exp(-h/7.)+0.55*exp(-h/1.3);
    let drift=vec3f(0.21,0.025,0.09)*f.eye.w;
    let banks=fogNoise(p*0.19-drift*0.6)*0.68+fogNoise(p*0.57-drift)*0.32;
    let open=f.fog.w*f.air.y*mix(0.34,0.22,f.sky.w)*height*(0.25+1.5*banks);
    let indoors=max(1.-smoothstep(0.03,0.3,sky),1.-smoothstep(-0.6,0.,p.y));
    let room=0.0028*(0.55+0.9*banks);
    return vec2f(mix(open,room,indoors),indoors);
}
// Henyey-Greenstein times 4 pi: its mean over all directions is one.
fn phase(c: f32, g: f32) -> f32 {
    return (1.-g*g)/pow(1.+g*g-2.*g*c,1.5);
}
fn luminance(c: vec3f) -> f32 { return dot(c,vec3f(0.2126,0.7152,0.0722)); }

@compute @workgroup_size(8,8,1) fn inject(@builtin(global_invocation_id) tid: vec3u) {
    // Four groups cover 32 columns. Keep (x+y) mod 4 constant within
    // each group so its lanes trace the same lamp, sun or sky phase.
    // The true column still drives the noise, history and light schedule.
    let offset=((tid.x>>3u)+4u-(tid.y&3u))&3u;
    let id=vec3u((tid.x & ~31u)+(tid.x&7u)*4u+offset,tid.yz);
    if(any(id.xy>=FOG_SIZE.xy)){return;}
    let random=fogRandom(id);
    let uv=fogColumn(id.xy);
    let ray=fogRay(uv);
    let far=textureLoad(reach,id.xy,0).r;
    let near=fogDistance(f32(id.z));
    // Keep samples on the visible side of the first surface.
    let dist=min(fogDistance(f32(id.z)+random.z),max(far-0.03,0.05));
    let p=f.eye.xyz+ray*dist;

    // Reproject the froxel into the last frame.
    let centre=(vec2f(id.xy)+0.5)/vec2f(FOG_SIZE.xy);
    let middle=f.eye.xyz+fogRay(centre)*min(fogDistance(f32(id.z)+0.5),max(far-0.03,0.05));
    let before=f.oldStill*vec4f(middle,1);
    var held=vec4f(0);
    if(info.x<0.5 && before.w>0.05){
        let at=vec3f(screen(before),fogSlice(distance(middle,f.oldEye.xyz)));
        if(all(at>=vec3f(0)) && all(at<=vec3f(1))){held=textureSampleLevel(past,linearClamp,at,0.);}
    }
    // Far behind the surface: nothing to light. Keep the history, so that the
    // froxel is ready when it comes into view.
    if(near>far*1.12+0.6){
        textureStore(seen,id,held);
        textureStore(scatter,id,vec4f(0));
        return;
    }

    var seed=(id.x*73856093u)^(id.y*19349663u)^(id.z*83492791u)^(u32(f.ray.x)*2654435761u);
    // Exact unshadowed lamp light, and one lamp picked for its shadow ray in
    // proportion to what it adds. Blast flashes are too short lived for a
    // history and get their own ray.
    var lamps=vec3f(0);
    var flashes=vec3f(0);
    var sum=0.;
    var r=next(&seed);
    var chosen=NONE;
    let count=u32(f.ray.y);
    // The slice of this froxel. The inverse square of the lamp distance is
    // integrated exactly along it: a point sample would miss the narrow peak
    // next to the lamp.
    let span=fogDistance(f32(id.z)+1.)-near;
    let midway=near+0.5*span;
    let mask=rayLampMask(f.eye.xyz+ray*midway);
    var word=0u;
    var bits=mask.x;
    loop {
        while(bits==0u && word<3u){word++; bits=mask[word];}
        if(bits==0u){break;}
        let i=32u*word+countTrailingZeros(bits);
        bits&=bits-1u;
        if(i>=count){break;}
        let a=rayLights[2u*i];
        let delta=a.xyz-(f.eye.xyz+ray*midway);
        let r2=dot(delta,delta);
        let reach2=a.w*a.w;
        if(r2>=reach2){continue;}
        let b=rayLights[2u*i+1u];
        let eyed=a.xyz-f.eye.xyz;
        let along=dot(eyed,ray);
        // The source radius keeps the peak finite.
        let core=clamp(b.w,0.22,0.8);
        let h2=max(dot(eyed,eyed)-along*along,0.)+core*core;
        let h=sqrt(h2);
        let x=near-along;
        let square=atan2(h*span,h2+x*(x+span))/(h*span);
        // Far from its lamp the air of a room stays dark: a halo, not a veil.
        let window=(1.-r2/reach2)/(1.+0.3*r2);
        let towards=delta*inverseSqrt(max(r2,0.0001));
        let glow=b.rgb*(window*window*square*(0.72*phase(dot(ray,towards),0.55)+0.28));
        let w=luminance(glow);
        if(w<=0.){continue;}
        if(b.w>0.8){
            let flash=a.xyz-p;
            let gap=max(length(flash),0.0001);
            if(w>0.01 && !blocked(p,flash/gap,max(0.,gap-0.4))){flashes+=glow;}
            continue;
        }
        lamps+=glow;
        sum+=w;
        let share=w/sum;
        if(r<share){chosen=i; r=r/share;}else{r=(r-share)/(1.-share);}
    }
    // Where a history exists, each froxel traces one ray per frame: the lamp
    // every other time, sun and sky in between. All change slowly, and the
    // converged result is the same. The history keeps 1 + the sunlight that
    // came in through a church window.
    let known=held.a>0.75;
    let turn4=(id.x+id.y+id.z+u32(f.ray.x))&3u;
    var seenLamp=held.y;
    if((!known || (turn4&1u)==1u) && chosen!=NONE && sum>0.0004){
        let a=rayLights[2u*chosen];
        let z=next(&seed)*2.-1.;
        let turn=6.2831853*next(&seed);
        let ball=vec3f(sqrt(max(0.,1.-z*z))*vec2f(cos(turn),sin(turn)),z);
        let delta=a.xyz+ball*rayLights[2u*chosen+1u].w-p;
        let span=max(length(delta),0.0001);
        let v=select(1.,0.,blocked(p,delta/span,max(0.,span-0.4)));
        seenLamp=select(v,mix(held.y,v,0.2),known);
    }
    var seenSun=held.x;
    var seenSky=held.z;
    let pastGlass=clamp(held.a-1.,0.,1.);
    var seenGlass=pastGlass;
    // The glass is looked up at the froxel centre, so its colours hold still.
    let glass=throughGlass(middle,f.sun.xyz);
    let above=p.y>-0.3;
    if(!known || turn4==0u){
        var v=0.;
        var through=0.;
        if(above){
            let dir=raySun(&seed);
            v=select(1.,0.,blocked(p,dir,200.));
            if(v==0. && glass.near>0. && !blocked(p,dir,glass.near)
                && !blocked(p+dir*glass.far,dir,200.)){through=1.;}
        }
        seenSun=select(v,mix(held.x,v,0.3),known);
        seenGlass=select(through,mix(pastGlass,through,0.3),known);
    }
    if(!known || turn4==2u){
        var v=0.;
        if(above){
            // One direction of the upper hemisphere: how much sky reaches here.
            let up=next(&seed);
            let turn=6.2831853*next(&seed);
            let side=sqrt(max(0.,1.-up*up));
            v=select(1.,0.,blocked(p,vec3f(side*cos(turn),up,side*sin(turn)),60.));
        }
        seenSky=select(v,mix(held.z,v,0.18),known);
    }
    let value=vec3f(seenSun,seenLamp,seenSky);
    textureStore(seen,id,vec4f(value,1.+seenGlass));

    let air=fogDensity(p,value.z);
    let sigma=air.x;
    // All light is irradiance / pi, so in-scattered radiance per metre is
    // sigma * light * phase / 4.
    // A little more than clear air: lamps stand in dust and smoke. Rooms have
    // little of it, so their lamps get a stronger halo without any veil.
    var light=(lamps*value.y+flashes)*mix(0.45,1.1,air.y);
    let shine=f.glow.rgb*0.25*(0.8*phase(dot(ray,f.sun.xyz),0.56)+0.2);
    light+=shine*value.x;
    // Shafts from the church windows stand out in the dust of the nave.
    light+=shine*glass.colour*seenGlass*4.;
    let sky=textureSampleLevel(fogSky,linearClamp,octahedral(normalize(vec3f(ray.x,0.45,ray.z))),4.).rgb
        +textureSampleLevel(fogSky,linearClamp,vec2f(0.5),4.).rgb;
    // The night sky lights the haze only faintly: darks stay deep.
    light+=sky*mix(0.3,0.19,f.sky.w)*value.z;
    textureStore(scatter,id,max(vec4f(light*sigma*0.92,sigma),vec4f(0)));
}
`;

const gatherShader = slices + /* wgsl */ `
@group(0) @binding(0) var source: texture_3d<f32>;
@group(0) @binding(1) var picture: texture_storage_3d<rgba16float, write>;
@group(0) @binding(2) var reach: texture_2d<f32>;
@compute @workgroup_size(8,8) fn integrate(@builtin(global_invocation_id) id: vec3u) {
    if(any(id.xy>=FOG_SIZE.xy)){return;}
    let limit=textureLoad(reach,id.xy,0).r*1.12+0.6;
    var light=vec3f(0);
    var through=1.;
    var near=0.;
    var last=vec4f(0);
    for(var i=0u;i<FOG_SIZE.z;i++){
        let far=fogDistance(f32(i+1u));
        var s=textureLoad(source,vec3u(id.xy,i),0);
        // Behind the surface the air continues as it was in front of it, so
        // that interpolation over an edge finds sensible values.
        if(fogDistance(f32(i))>limit){s=last;}else{last=s;}
        let left=exp(-s.a*(far-near));
        light+=through*s.rgb*(1.-left)/max(s.a,0.000001);
        through*=left;
        textureStore(picture,vec3u(id.xy,i),vec4f(light,through));
        near=far;
    }
}
`;

// Froxel fog with light shafts from the sun and halos around lamps. All
// visibility is ray traced. sky: the object from createSky().
export function createFog(device, frameLayout, { sky }) {
    const { COMPUTE } = GPUShaderStage;
    const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING;
    const make = label => device.createTexture({ label, size: SIZE, dimension: '3d', format: 'rgba16float', usage });
    const textures = [make('Fog visibility A'), make('Fog visibility B'), make('Fog scattering'), make('Fog integrated')];
    const reachTexture = device.createTexture({ label: 'Fog reach', size: [SIZE[0], SIZE[1]], format: 'r32float', usage });
    const reach = reachTexture.createView();
    const views = textures.map(t => t.createView());
    const [, , scatter, picture] = views;
    const linear = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
    const info = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const flags = new Float32Array(4);
    const volume = { sampleType: 'float', viewDimension: '3d' };
    const write = { access: 'write-only', format: 'rgba16float', viewDimension: '3d' };
    const flat = { sampleType: 'unfilterable-float' };
    const layout = entries => device.createBindGroupLayout({ entries: entries.map((entry, binding) =>
        ({ binding, visibility: COMPUTE, ...entry })) });
    const reachLayout = layout([{ storageTexture: { access: 'write-only', format: 'r32float' } }]);
    const injectLayout = layout([{ texture: volume }, { sampler: {} }, { storageTexture: write }, { storageTexture: write },
        { texture: flat }, { texture: {} }, { buffer: { type: 'uniform' } }]);
    const gatherLayout = layout([{ texture: volume }, { storageTexture: write }, { texture: flat }]);
    const group = (l, resources) => device.createBindGroup({ layout: l,
        entries: resources.map((resource, binding) => ({ binding, resource })) });
    const reachGroup = group(reachLayout, [reach]);
    const gatherGroup = group(gatherLayout, [scatter, picture, reach]);
    const injects = [0, 1].map(i => group(injectLayout,
        [views[1 - i], linear, views[i], scatter, reach, sky.view, { buffer: info }]));
    const traced = traceLayouts(device).compute;
    // Equal entries make it compatible with the groups of leadedWindows().
    const leaded = leadedLayout(device);
    const pipeline = (label, code, entryPoint, bindGroupLayouts) => device.createComputePipelineAsync({
        layout: device.createPipelineLayout({ bindGroupLayouts }),
        compute: { module: device.createShaderModule({ label, code }), entryPoint } });
    let measure, inject, integrate, side = 0, fresh = true;
    const ready = Promise.all([
        pipeline('Fog reach', reachShader, 'measure', [frameLayout, reachLayout, traced]),
        pipeline('Fog light', injectShader, 'inject', [frameLayout, injectLayout, traced, leaded]),
        pipeline('Fog integration', gatherShader, 'integrate', [gatherLayout]),
    ]).then(([a, b, c]) => { measure = a; inject = b; integrate = c; });

    // traceGroup: the compute group from createRayScene().group(). reset drops
    // the history.
    // glassGroup: the group from leadedWindows().group() for the current map.
    function encode(encoder, { frameGroup, traceGroup, glassGroup, reset, timing }) {
        if (!inject) return false;
        side = 1 - side;
        flags[0] = +(!!reset || fresh);
        fresh = false;
        device.queue.writeBuffer(info, 0, flags);
        const pass = encoder.beginComputePass({ label: 'Ultra fog', ...(timing && { timestampWrites: timing }) });
        const x = Math.ceil(SIZE[0] / 8), y = Math.ceil(SIZE[1] / 8);
        pass.setBindGroup(0, frameGroup);
        pass.setBindGroup(2, traceGroup);
        pass.setBindGroup(3, glassGroup);
        pass.setPipeline(measure);
        pass.setBindGroup(1, reachGroup);
        pass.dispatchWorkgroups(x, y);
        pass.setPipeline(inject);
        pass.setBindGroup(1, injects[side]);
        pass.dispatchWorkgroups(Math.ceil(SIZE[0] / 32) * 4, y, SIZE[2]);
        pass.setPipeline(integrate);
        pass.setBindGroup(0, gatherGroup);
        pass.dispatchWorkgroups(x, y);
        pass.end();
        return true;
    }
    function dispose() {
        for (const texture of textures) texture.destroy();
        reachTexture.destroy();
        info.destroy();
    }
    return { ready, encode, view: picture, sampler: linear, dispose };
}
