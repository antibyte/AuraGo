import { common } from './gpu-common.js';

const PHASES = 16, BLOOM = 6;

function halton(index, base) {
    let result = 0, step = 1;
    for (let i = index; i > 0; i = Math.floor(i / base)) {
        step /= base;
        result += step * (i % base);
    }
    return result;
}

// Sub-pixel camera offsets for TAA: x, y pairs in pixels, -0.5 to 0.5.
export const jitterSequence = new Float32Array(PHASES * 2);
for (let i = 0; i < PHASES; i++) {
    jitterSequence[i * 2] = halton(i + 1, 2) - 0.5;
    jitterSequence[i * 2 + 1] = halton(i + 1, 3) - 0.5;
}

// Accumulate jittered frames. The motion pass tells where each surface was: the
// room, what moves in it and the weapon in the hand.
const temporal = common + /* wgsl */ `
@group(1) @binding(0) var<uniform> info: vec4f;
@group(1) @binding(1) var current: texture_2d<f32>;
@group(1) @binding(2) var zmap: texture_depth_2d;
@group(1) @binding(3) var motionMap: texture_2d<f32>;
@group(1) @binding(4) var past: texture_2d<f32>;
@group(1) @binding(5) var linearClamp: sampler;
@group(1) @binding(6) var picture: texture_storage_2d<rgba16float, write>;

fn luma(c: vec3f) -> f32 { return dot(c,vec3f(0.2126,0.7152,0.0722)); }
// Blend in a compressed range so that single bright samples cannot flicker.
fn squeeze(c: vec3f) -> vec3f { let v=max(c,vec3f(0)); return v/(1.+luma(v)); }
fn expand(c: vec3f) -> vec3f { let v=max(c,vec3f(0)); return v/max(1.-luma(v),0.001); }
fn ycc(c: vec3f) -> vec3f {
    return vec3f(dot(c,vec3f(0.25,0.5,0.25)),dot(c,vec3f(0.5,0,-0.5)),dot(c,vec3f(-0.25,0.5,-0.25)));
}
fn rgb(c: vec3f) -> vec3f { return vec3f(c.x+c.y-c.z,c.x+c.z,c.x-c.y-c.z); }
// Catmull-Rom from five bilinear taps, much sharper than one bilinear read.
fn history(uv: vec2f, size: vec2f) -> vec3f {
    let at=uv*size;
    let centre=floor(at-0.5)+0.5;
    let t=at-centre;
    let w0=t*(-0.5+t*(1.-0.5*t));
    let w1=1.+t*t*(-2.5+1.5*t);
    let w2=t*(0.5+t*(2.-1.5*t));
    let w3=t*t*(-0.5+0.5*t);
    let w12=w1+w2;
    let a=(centre-1.)/size;
    let b=(centre+w2/w12)/size;
    let c=(centre+2.)/size;
    let w=array<f32,5>(w12.x*w0.y,w0.x*w12.y,w12.x*w12.y,w3.x*w12.y,w12.x*w3.y);
    let p=array<vec2f,5>(vec2f(b.x,a.y),vec2f(a.x,b.y),b,vec2f(c.x,b.y),vec2f(b.x,c.y));
    var sum=vec3f(0);
    var total=0.;
    for(var i=0;i<5;i++){
        sum+=w[i]*squeeze(textureSampleLevel(past,linearClamp,p[i],0.).rgb);
        total+=w[i];
    }
    return max(sum/total,vec3f(0));
}
@compute @workgroup_size(8,8) fn resolve(@builtin(global_invocation_id) id: vec3u) {
    let size=vec2i(textureDimensions(current));
    let pixel=vec2i(id.xy);
    if(any(pixel>=size)){return;}
    let uv=(vec2f(pixel)+0.5)/vec2f(size);
    var mean=vec3f(0);
    var square=vec3f(0);
    var centre=vec3f(0);
    var low=vec3f(1e5);
    var high=vec3f(-1e5);
    var nearest=-1.;
    var at=pixel;
    for(var y=-1;y<=1;y++){
        for(var x=-1;x<=1;x++){
            let q=clamp(pixel+vec2i(x,y),vec2i(0),size-1);
            let c=ycc(squeeze(textureLoad(current,q,0).rgb));
            mean+=c; square+=c*c; low=min(low,c); high=max(high,c);
            if(x==0 && y==0){centre=c;}
            let z=textureLoad(zmap,q,0);
            if(z>nearest){nearest=z; at=q;}
        }
    }
    mean/=9.;
    let sigma=sqrt(max(square/9.-mean*mean,vec3f(0)));
    // Motion of the nearest surface around the pixel keeps silhouettes together.
    let moved=textureLoad(motionMap,at,0);
    let motion=moved.xy/vec2f(size);
    let expected=moved.w;
    // The history keeps the distance along the view, zero for the hand.
    var dist=60000.;
    if(nearest>0.5){dist=0.;}
    else if(nearest>0.){
        let near=(vec2f(at)+0.5)/vec2f(size);
        let point=f.inverse*vec4f((near-0.5)*vec2f(2,-2),nearest,1);
        dist=(f.still*point).w/point.w;
    }
    let from_=uv+motion;
    var colour=rgb(centre);
    if(info.x<0.5 && inside(from_)){
        let stored=textureLoad(past,vec2i(from_*vec2f(size)),0).a;
        let revealed=select(abs(stored-expected)>0.12*expected+0.35,stored>0.,nearest>0.5);
        let speed=length(motion*vec2f(size));
        var h=ycc(history(from_,vec2f(size)));
        // Clip towards the neighbourhood: variance box inside the value range.
        let spread=sigma*mix(1.35,1.15,clamp(speed*0.25,0.,1.));
        // Nothing but sky around: stars are single pixels, which a variance
        // box would cut down and set flickering. Keep the whole value range.
        let open_=nearest<=0.;
        let lo=select(max(low,mean-spread),low,open_);
        let hi=select(min(high,mean+spread),high,open_);
        let mid=(lo+hi)*0.5;
        let half_=(hi-lo)*0.5+vec3f(0.002);
        let off=h-mid;
        let scale=max(max(abs(off.x)/half_.x,abs(off.y)/half_.y),abs(off.z)/half_.z);
        if(scale>1.){h=mid+off/scale;}
        // Every resample of a moving history softens it, so keep less of it then.
        var alpha=0.07+0.22*clamp((scale-1.)*0.3,0.,1.)+0.11*clamp(speed,0.,1.);
        var fresh=centre;
        if(revealed){
            // Nothing to accumulate yet: soften the new samples instead.
            alpha=max(alpha,0.55);
            fresh=mix(centre,mean,0.45);
        }
        colour=rgb(mix(h,fresh,alpha));
    }
    textureStore(picture,pixel,vec4f(expand(colour),min(dist,60000.)));
}
`;

const bloomShader = /* wgsl */ `
@group(0) @binding(0) var source: texture_2d<f32>;
@group(0) @binding(1) var linearClamp: sampler;
@group(0) @binding(2) var picture: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var finer: texture_2d<f32>;

fn tap(uv: vec2f) -> vec3f { return textureSampleLevel(source,linearClamp,uv,0.).rgb; }
// Weight bright groups down in the first step, so that one hot pixel cannot
// turn into a flickering blob.
fn guard(c: vec3f) -> f32 { return 1./(1.+max(c.r,max(c.g,c.b))*0.25); }
fn shrink(id: vec2u, first: bool) {
    let size=textureDimensions(picture);
    if(any(id>=size)){return;}
    let uv=(vec2f(id)+0.5)/vec2f(size);
    let t=1./vec2f(textureDimensions(source));
    let a=tap(uv+t*vec2f(-2,-2)); let b=tap(uv+t*vec2f(0,-2)); let c=tap(uv+t*vec2f(2,-2));
    let d=tap(uv+t*vec2f(-2,0)); let e=tap(uv); let g=tap(uv+t*vec2f(2,0));
    let h=tap(uv+t*vec2f(-2,2)); let i=tap(uv+t*vec2f(0,2)); let j=tap(uv+t*vec2f(2,2));
    let k=tap(uv+t*vec2f(-1,-1)); let l=tap(uv+t*vec2f(1,-1));
    let m=tap(uv+t*vec2f(-1,1)); let n=tap(uv+t*vec2f(1,1));
    var groups=array<vec3f,5>((k+l+m+n)*0.25,(a+b+d+e)*0.25,(b+c+e+g)*0.25,(d+e+h+i)*0.25,(e+g+i+j)*0.25);
    var share=array<f32,5>(0.5,0.125,0.125,0.125,0.125);
    var sum=vec3f(0);
    var total=0.;
    for(var x=0;x<5;x++){
        var w=share[x];
        if(first){w*=guard(groups[x]);}
        sum+=groups[x]*w;
        total+=w;
    }
    textureStore(picture,id,vec4f(max(sum/total,vec3f(0)),1));
}
@compute @workgroup_size(8,8) fn downFirst(@builtin(global_invocation_id) id: vec3u) { shrink(id.xy,true); }
@compute @workgroup_size(8,8) fn down(@builtin(global_invocation_id) id: vec3u) { shrink(id.xy,false); }
// Tent filtered coarser level added onto the level of this size.
@compute @workgroup_size(8,8) fn up(@builtin(global_invocation_id) id: vec3u) {
    let size=textureDimensions(picture);
    if(any(id.xy>=size)){return;}
    let uv=(vec2f(id.xy)+0.5)/vec2f(size);
    let t=1./vec2f(textureDimensions(source));
    var sum=tap(uv)*4.;
    sum+=(tap(uv+vec2f(t.x,0))+tap(uv-vec2f(t.x,0))+tap(uv+vec2f(0,t.y))+tap(uv-vec2f(0,t.y)))*2.;
    sum+=tap(uv+t)+tap(uv-t)+tap(uv+vec2f(t.x,-t.y))+tap(uv+vec2f(-t.x,t.y));
    let own=textureLoad(finer,id.xy,0).rgb;
    textureStore(picture,id.xy,vec4f(mix(own,sum/16.,0.62),1));
}
`;

// Centre weighted average log luminance, adapted over time: state[0].x = stops.
// state[1].rgb = white balance gains.
const meterShader = common + /* wgsl */ `
@group(1) @binding(0) var<uniform> info: vec4f;
@group(1) @binding(1) var source: texture_2d<f32>;
@group(1) @binding(2) var<storage, read_write> state: array<vec4f,2>;
@compute @workgroup_size(1) fn meter() {
    let size=textureDimensions(source);
    var sum=0.;
    var total=0.;
    var tint=vec3f(0);
    var tinted=0.;
    for(var y=0u;y<size.y;y++){
        for(var x=0u;x<size.x;x++){
            let d=(vec2f(f32(x),f32(y))+0.5)/vec2f(size)-0.5;
            let w=1.+2.5*exp(-dot(d,d)*9.);
            let c=textureLoad(source,vec2u(x,y),0).rgb;
            let lum=dot(c,vec3f(0.2126,0.7152,0.0722));
            sum+=w*log2(clamp(lum,0.002,16.));
            total+=w;
            // Colour of the light: chromaticity of everything that is neither
            // black nor a light source.
            let k=w*smoothstep(0.004,0.05,lum)*(1.-smoothstep(1.5,5.,lum));
            tint+=c/max(lum,0.0001)*k;
            tinted+=k;
        }
    }
    // Colour of the light, and how much it is that of a lamp lit room.
    let hue=select(vec3f(1),tint/max(tinted,0.0001),tinted>0.);
    let warm=smoothstep(1.,2.2,hue.r/max(hue.b,0.02));
    // A night is meant to stay darker than a day. Only part of the difference
    // to the key value is compensated. Under lamps the eye sits nearer to day.
    let key=log2(mix(0.22,0.065*(1.+0.2*warm),f.sky.w));
    var goal=f.air.z+clamp((key-sum/total)*0.75,-1.2,1.2);
    // Like a camera, correct part of the cast and keep the rest: warm light
    // stays warm, and cool shade stays cool beside it. At night only a warm
    // cast is corrected: the blue of a moonlit street is the light and stays.
    let part=mix(0.5,mix(0.08,0.31,warm),f.sky.w);
    var balance=clamp(pow(max(hue,vec3f(0.05)),vec3f(-part)),vec3f(0.75),vec3f(1.5));
    balance/=dot(balance,vec3f(0.2126,0.7152,0.0722));
    var ev=goal;
    var room=warm*f.sky.w;
    if(info.x<0.5){
        // Small changes of the goal, as from a flickering flame, are ignored.
        if(abs(goal-state[0].y)<0.12){goal=state[0].y;}
        let dt=clamp(f.ray.w,0.,0.25);
        let tau=select(0.5,1.2,goal>state[0].x);
        ev=mix(state[0].x,goal,1.-exp(-dt/tau));
        balance=mix(state[1].rgb,balance,1.-exp(-dt/1.5));
        room=mix(state[0].w,room,1.-exp(-dt/1.5));
    }
    state[0]=vec4f(ev,goal,sum/total,room);
    state[1]=vec4f(balance,0);
}
`;

// Bilateral grid over screen position and log luminance. It gives every pixel
// the brightness of its surroundings without reaching across strong edges, so
// that local exposure draws no halos around silhouettes.
const GRID = [80, 45, 24];
const gridRange = /* wgsl */ `
const GRID = vec3u(${GRID.join('u, ')}u);
const GRID_LOW = -11.;
const GRID_SPAN = 15.;
`;
const splatShader = gridRange + /* wgsl */ `
@group(0) @binding(0) var source: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> cells: array<atomic<u32>>;
fn add(cell: vec3u, t: f32, weight: f32) {
    let i=2u*(cell.x+GRID.x*(cell.y+GRID.y*cell.z));
    atomicAdd(&cells[i],u32(weight*256.+0.5));
    atomicAdd(&cells[i+1u],u32(weight*t*256.+0.5));
}
@compute @workgroup_size(8,8) fn splat(@builtin(global_invocation_id) id: vec3u) {
    let size=textureDimensions(source);
    if(any(id.xy>=size)){return;}
    let c=textureLoad(source,id.xy,0).rgb;
    let t=clamp((log2(max(dot(c,vec3f(0.2126,0.7152,0.0722)),0.00001))-GRID_LOW)/GRID_SPAN,0.,1.);
    let cell=min(vec2u((vec2f(id.xy)+0.5)/vec2f(size)*vec2f(GRID.xy)),GRID.xy-1u);
    let z=t*f32(GRID.z-1u);
    let z0=u32(z);
    add(vec3u(cell,z0),t,1.-fract(z));
    add(vec3u(cell,min(z0+1u,GRID.z-1u)),t,fract(z));
}
`;
const spreadShader = gridRange + /* wgsl */ `
@group(0) @binding(0) var<storage, read> cells: array<u32>;
@group(0) @binding(1) var picture: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4,4,4) fn spread(@builtin(global_invocation_id) id: vec3u) {
    if(any(id>=GRID)){return;}
    var sum=vec2f(0);
    for(var z=-1;z<=1;z++){
        for(var y=-2;y<=2;y++){
            for(var x=-2;x<=2;x++){
                let q=vec3i(id)+vec3i(x,y,z);
                if(any(q<vec3i(0)) || any(q>=vec3i(GRID))){continue;}
                let i=2u*(u32(q.x)+GRID.x*(u32(q.y)+GRID.y*u32(q.z)));
                let w=exp(-0.35*f32(x*x+y*y)-0.9*f32(z*z));
                sum+=w*vec2f(f32(cells[i]),f32(cells[i+1u]))/256.;
            }
        }
    }
    textureStore(picture,id,vec4f(sum.y/16.,sum.x/16.,0,1));
}
`;

const toneShader = common + gridRange + /* wgsl */ `
@group(1) @binding(0) var scene: texture_2d<f32>;
@group(1) @binding(1) var bloom: texture_2d<f32>;
@group(1) @binding(2) var linearClamp: sampler;
@group(1) @binding(3) var<storage, read> state: array<vec4f,2>;
@group(1) @binding(4) var neighbourhood: texture_3d<f32>;
@group(1) @binding(5) var zmap: texture_depth_2d;

// Stops to add at this pixel: the eye and a modern camera open dark regions
// and hold back bright ones, judged by the surroundings rather than by the
// pixel, so that texture contrast stays as it is.
fn local(uv: vec2f, pixel: vec3f, around: vec3f, open_: f32) -> f32 {
    let luma=vec3f(0.2126,0.7152,0.0722);
    let own=log2(max(dot(pixel,luma),0.00001));
    let t=clamp((own-GRID_LOW)/GRID_SPAN,0.,1.);
    let at=vec3f(uv,(t*f32(GRID.z-1u)+0.5)/f32(GRID.z));
    let cell=textureSampleLevel(neighbourhood,linearClamp,at,0.);
    var base=own;
    if(cell.y>0.0005){base=mix(own,GRID_LOW+GRID_SPAN*cell.x/cell.y,clamp(cell.y*8.,0.,1.));}
    base=mix(base,log2(max(dot(around,luma),0.00001)),0.1);
    let level=base+state[0].x;
    let night=f.sky.w;
    // Only what lies far from middle grey is touched: evenly lit rooms keep
    // their contrast, and the night its deep darks. Black stays black. A
    // whole region is scaled, so the contrast within it stays.
    let under_=max(mix(-3.8,-3.7,night)-level,0.);
    let lift=min(under_*under_/(under_+1.)*mix(0.45,0.55,night),mix(1.1,1.2,night))*smoothstep(-9.5,-5.,level);
    // Light sources keep their full strength.
    let hold=min(max(level+0.4,0.)*0.24,1.)*(1.-smoothstep(1.2,3.,level));
    // The sky keeps its own tones.
    // A lamp lit room keeps its own contrast: dark roof, bright pillars.
    return mix(lift-hold,-hold*0.3,open_)*(1.-0.7*state[0].w);
}

// Soft toe, straight middle and a long shoulder that never reaches one early.
fn curve(v: vec3f) -> vec3f {
    let x=v*v/(v+vec3f(0.0045))*1.2;
    let knee=0.5;
    let z=max(x-knee,vec3f(0))/(1.-knee);
    return min(x,vec3f(knee))+(1.-knee)*z/(1.+z);
}
fn film(c: vec3f) -> vec3f {
    let peak=max(c.r,max(c.g,c.b));
    if(peak<=0.){return vec3f(0);}
    let top=curve(vec3f(peak)).x;
    // Mostly hue preserving, a part per channel for natural warm highlights.
    var out=mix(c*(top/peak),curve(c),0.38);
    // Very bright colours run towards white instead of clipping in their hue.
    // Pale light, as of lamp glass, turns white sooner than the colours of
    // flames: a white hot core, and the warm tone stays in its halo.
    let pale=smoothstep(0.6,0.82,c.g/peak)*smoothstep(0.,0.25,(c.r-c.b)/peak);
    let white=clamp(log2(max(peak,0.001)/mix(1.3,1.2,pale))/mix(4.5,1.3,pale),0.,1.);
    out=mix(out,vec3f(top),white*white*(3.-2.*white)*0.92);
    return out;
}
fn srgb(c: vec3f) -> vec3f {
    return select(1.055*pow(c,vec3f(1./2.4))-0.055,c*12.92,c<=vec3f(0.0031308));
}
fn load(p: vec2i, size: vec2i, gain: f32) -> vec3f {
    let c=max(textureLoad(scene,clamp(p,vec2i(0),size-1),0).rgb,vec3f(0))*gain;
    return c/(1.+max(c.r,max(c.g,c.b)));
}
@fragment fn develop(v: Quad) -> @location(0) vec4f {
    let size=vec2i(textureDimensions(scene));
    let p=vec2i(v.pos.xy);
    let exposure=exp2(state[0].x);
    let source=textureLoad(scene,clamp(p,vec2i(0),size-1),0);
    let around=textureSampleLevel(bloom,linearClamp,v.uv,0.).rgb;
    // Share of sky around the pixel, soft as the anti-aliased silhouette is.
    var open_=0.;
    for(var y=-1;y<=1;y++){
        for(var x=-1;x<=1;x++){
            open_+=select(0.,1./9.,textureLoad(zmap,clamp(p+vec2i(x,y),vec2i(0),size-1),0)<=0.);
        }
    }
    let gain=exposure*exp2(local(v.uv,source.rgb,around,open_));
    // Contrast adaptive sharpening restores what the temporal filter softened.
    let c=load(p,size,gain);
    let n=load(p+vec2i(0,-1),size,gain); let s=load(p+vec2i(0,1),size,gain);
    let w=load(p+vec2i(-1,0),size,gain); let e=load(p+vec2i(1,0),size,gain);
    let lo=min(c,min(min(n,s),min(w,e)));
    let hi=max(c,max(max(n,s),max(w,e)));
    let room=sqrt(clamp(min(lo,1.-hi)/max(hi,vec3f(0.0001)),vec3f(0),vec3f(1)));
    let lobe=-room*0.13;
    var sharp=clamp((c+(n+s+w+e)*lobe)/(1.+4.*lobe),lo,hi);
    sharp/=max(1.-max(sharp.r,max(sharp.g,sharp.b)),0.0002);
    let glow=around*gain;
    // Lamps bleed a little further into a night.
    var x=mix(sharp,glow,mix(0.05,0.085,f.sky.w))*state[1].rgb;
    let grey=dot(x,vec3f(0.2126,0.7152,0.0722));
    x=max(vec3f(0),grey+(x-grey)*f.air.w);
    let d=v.uv-0.5;
    x*=1.-0.34*dot(d,d)*dot(d,d)*2.-0.12*dot(d,d);
    var out=srgb(clamp(film(x),vec3f(0),vec3f(1)));
    // Grain at one code value hides banding in smooth skies and fog.
    let grain=hash(vec3f(v.pos.xy,f32(u32(f.ray.x)%64u)*1.7))-hash(vec3f(v.pos.yx+19.19,f32(u32(f.ray.x)%64u)*2.3));
    out+=grain/255.;
    return vec4f(out,1);
}
`;

// Temporal anti-aliasing, bloom, automatic exposure and tone mapping.
export function createPost(device, frameLayout, format) {
    const { COMPUTE, FRAGMENT } = GPUShaderStage;
    const linear = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
    const info = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const state = device.createBuffer({ size: 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const flags = new Float32Array(4);
    const layout = (visibility, types) => device.createBindGroupLayout({ entries: types.map((type, binding) => {
        const entry = { binding, visibility };
        if (type === 'uniform' || type === 'storage' || type === 'read-only-storage') entry.buffer = { type };
        else if (type === 'filter') entry.sampler = {};
        else if (type === 'write') entry.storageTexture = { format: 'rgba16float', access: 'write-only' };
        else entry.texture = { sampleType: type };
        return entry;
    }) });
    const temporalLayout = layout(COMPUTE, ['uniform', 'float', 'depth', 'float', 'float', 'filter', 'write']);
    const bloomLayout = layout(COMPUTE, ['float', 'filter', 'write', 'float']);
    const meterLayout = layout(COMPUTE, ['uniform', 'float', 'storage']);
    const toneLayout = device.createBindGroupLayout({ entries: [
        { binding: 0, visibility: FRAGMENT, texture: {} },
        { binding: 1, visibility: FRAGMENT, texture: {} },
        { binding: 2, visibility: FRAGMENT, sampler: {} },
        { binding: 3, visibility: FRAGMENT, buffer: { type: 'read-only-storage' } },
        { binding: 4, visibility: FRAGMENT, texture: { viewDimension: '3d' } },
        { binding: 5, visibility: FRAGMENT, texture: { sampleType: 'depth' } },
    ] });
    const splatLayout = layout(COMPUTE, ['float', 'storage']);
    const spreadLayout = device.createBindGroupLayout({ entries: [
        { binding: 0, visibility: COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 1, visibility: COMPUTE, storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } },
    ] });
    const cells = device.createBuffer({ label: 'Exposure grid cells', size: GRID[0] * GRID[1] * GRID[2] * 8,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const gridTexture = device.createTexture({ label: 'Exposure grid', size: GRID, dimension: '3d', format: 'rgba16float',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING });
    const gridView = gridTexture.createView();
    const module = (label, code) => device.createShaderModule({ label, code });
    const compute = (code, entryPoint, groups) => device.createComputePipelineAsync({
        layout: device.createPipelineLayout({ bindGroupLayouts: groups }), compute: { module: code, entryPoint } });
    const temporalModule = module('Temporal anti-aliasing', temporal);
    const bloomModule = module('Bloom', bloomShader);
    const meterModule = module('Exposure meter', meterShader);
    const toneModule = module('Tone mapping', toneShader);
    let pipes;
    const ready = Promise.all([
        compute(temporalModule, 'resolve', [frameLayout, temporalLayout]),
        compute(bloomModule, 'downFirst', [bloomLayout]),
        compute(bloomModule, 'down', [bloomLayout]),
        compute(bloomModule, 'up', [bloomLayout]),
        compute(meterModule, 'meter', [frameLayout, meterLayout]),
        compute(module('Exposure grid splat', splatShader), 'splat', [splatLayout]),
        compute(module('Exposure grid blur', spreadShader), 'spread', [spreadLayout]),
        device.createRenderPipelineAsync({
            layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout, toneLayout] }),
            vertex: { module: toneModule, entryPoint: 'fullscreen' },
            fragment: { module: toneModule, entryPoint: 'develop', targets: [{ format }] },
        }),
    ]).then(([resolve, downFirst, down, up, meter, splat, spread, develop]) => {
        pipes = { resolve, downFirst, down, up, meter, splat, spread, develop };
    });

    let width = 0, height = 0, levels = 0, side = 0, fresh = true;
    let histories = [], views = [], chain, chainViews = [], rise, riseViews = [], fixed, bound, boundHdr, boundMotion;
    function release() {
        for (const t of histories) t.destroy();
        chain?.destroy();
        rise?.destroy();
        histories = [];
        bound = fixed = null;
    }
    function resize(w, h) {
        if (w === width && h === height) return;
        release();
        width = w;
        height = h;
        const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING;
        const make = (label, size, mipLevelCount = 1) => device.createTexture({ label, size, mipLevelCount,
            format: 'rgba16float', usage });
        histories = [make('History A', [w, h]), make('History B', [w, h])];
        views = histories.map(t => t.createView());
        const half = [Math.max(2, w >> 1), Math.max(2, h >> 1)];
        levels = Math.max(2, Math.min(BLOOM, Math.floor(Math.log2(Math.max(...half))) + 1));
        chain = make('Bloom down', half, levels);
        rise = make('Bloom up', half, levels - 1);
        const list = (t, count) => Array.from({ length: count }, (_, i) =>
            t.createView({ baseMipLevel: i, mipLevelCount: 1 }));
        chainViews = list(chain, levels);
        riseViews = list(rise, levels - 1);
        fresh = true;
    }
    const group = (l, resources) => device.createBindGroup({ layout: l,
        entries: resources.map((resource, binding) => ({ binding, resource })) });
    function bloomGroup(source, target, finer) {
        return group(bloomLayout, [source, linear, target, finer]);
    }
    // Groups that depend on the size only, one set per history side.
    function prepare() {
        const uniform = { buffer: info }, buffer = { buffer: state };
        fixed = views.map(view => {
            const down = [bloomGroup(view, chainViews[0], view)];
            for (let i = 1; i < levels; i++) down.push(bloomGroup(chainViews[i - 1], chainViews[i], chainViews[i - 1]));
            const up = [];
            for (let i = levels - 2; i >= 0; i--) up.push(bloomGroup(
                i === levels - 2 ? chainViews[levels - 1] : riseViews[i + 1], riseViews[i], chainViews[i]));
            return {
                down, up,
                meter: group(meterLayout, [uniform, chainViews[Math.min(4, levels - 1)], buffer]),
                splat: group(splatLayout, [chainViews[1], { buffer: cells }]),
                spread: group(spreadLayout, [{ buffer: cells }, gridView]),
                view,
            };
        });
    }
    function encode(encoder, { frameGroup, hdr, depth, motion, output, reset, timing }) {
        if (!pipes || !width) return false;
        if (!fixed) prepare();
        if (!bound || hdr !== boundHdr || motion !== boundMotion) {
            boundHdr = hdr;
            boundMotion = motion;
            bound = new Map();
        }
        // The depth targets take turns, so each keeps its own groups.
        if (!bound.has(depth)) bound.set(depth, views.map((view, i) => group(temporalLayout,
            [{ buffer: info }, hdr, depth, motion, views[1 - i], linear, view])));
        side = 1 - side;
        flags[0] = +(!!reset || fresh);
        fresh = false;
        device.queue.writeBuffer(info, 0, flags);
        const sets = fixed[side];
        if (sets.depth !== depth) {
            sets.depth = depth;
            sets.tone = group(toneLayout, [sets.view, riseViews[0], linear, { buffer: state }, gridView, depth]);
        }
        const begin = i => encoder.beginComputePass({ label: ['Ultra TAA', 'Ultra bloom'][i],
            ...(timing && { timestampWrites: timing(i) }) });
        const run = (pass, pipeline, w, h) => {
            pass.setPipeline(pipeline);
            pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
        };
        let pass = begin(0);
        pass.setBindGroup(0, frameGroup);
        pass.setBindGroup(1, bound.get(depth)[side]);
        run(pass, pipes.resolve, width, height);
        pass.end();
        encoder.clearBuffer(cells);
        pass = begin(1);
        for (let i = 0; i < levels; i++) {
            pass.setBindGroup(0, sets.down[i]);
            run(pass, i ? pipes.down : pipes.downFirst, Math.max(1, width >> (i + 1)), Math.max(1, height >> (i + 1)));
        }
        for (let i = levels - 2, n = 0; i >= 0; i--, n++) {
            pass.setBindGroup(0, sets.up[n]);
            run(pass, pipes.up, Math.max(1, width >> (i + 1)), Math.max(1, height >> (i + 1)));
        }
        pass.setBindGroup(0, frameGroup);
        pass.setBindGroup(1, sets.meter);
        pass.setPipeline(pipes.meter);
        pass.dispatchWorkgroups(1);
        pass.setBindGroup(0, sets.splat);
        run(pass, pipes.splat, Math.max(1, width >> 2), Math.max(1, height >> 2));
        pass.setBindGroup(0, sets.spread);
        pass.setPipeline(pipes.spread);
        pass.dispatchWorkgroups(GRID[0] / 4, Math.ceil(GRID[1] / 4), GRID[2] / 4);
        pass.end();
        const tone = encoder.beginRenderPass({ label: 'Ultra tone', colorAttachments: [{ view: output, loadOp: 'clear', storeOp: 'store' }],
            timestampWrites: timing ? timing(2) : undefined });
        tone.setPipeline(pipes.develop);
        tone.setBindGroup(0, frameGroup);
        tone.setBindGroup(1, sets.tone);
        tone.draw(3);
        tone.end();
        return true;
    }
    function dispose() {
        release();
        info.destroy();
        state.destroy();
        cells.destroy();
        gridTexture.destroy();
        width = height = 0;
    }
    return {
        ready, resize, encode, dispose,
        // The anti-aliased linear HDR picture of the last encode().
        get history() { return views[side]; },
        exposure: state,
    };
}
