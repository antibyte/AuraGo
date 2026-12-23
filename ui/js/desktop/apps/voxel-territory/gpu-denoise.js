// Filters of the ray-traced Ultra level. Histories are reprojected with the
// unjittered matrices, checked against the surface they were gathered on and
// held within the spread of the new samples. Edge-stopping a-trous passes then
// remove what the history could not.
import { common } from './gpu-common.js';
import { gbufferWGSL, layerWGSL } from './gpu-raylight.js';

const head = common + gbufferWGSL + layerWGSL + /* wgsl */ `
fn luma(c: vec3f) -> f32 { return dot(c,vec3f(0.2126,0.7152,0.0722)); }
`;

// Where a surface was one frame ago, and which texels of the old pictures
// still show it. One pass answers both for all histories.
const reproject = /* wgsl */ `
@group(1) @binding(4) var lastDepth: texture_depth_2d;
@group(1) @binding(5) var lastNormal: texture_2d<f32>;

fn motionTo(uv: vec2f, p: vec3f) -> vec2f {
    let now=f.still*vec4f(p,1);
    let old=f.oldStill*vec4f(p,1);
    if(old.w<=0.){return vec2f(-10);}
    return uv+screen(old)-screen(now);
}
// Does the previous frame's full pixel lie on the plane of (p, n)?
fn seenBefore(full: vec2i, p: vec3f, n: vec3f, tolerance: f32) -> bool {
    let z=textureLoad(lastDepth,full,0);
    if(z<=0. || z>HELD){return false;}
    let v=f.oldInverse*vec4f(((vec2f(full)+0.5)/f.size.xy-0.5)*vec2f(2,-2),z,1);
    let q=v.xyz/v.w;
    return abs(dot(q-p,n))<tolerance && dot(normalize(textureLoad(lastNormal,full,0).xyz*2.-1.),n)>0.8;
}
// The same for the hand, in camera space: at the depth it is expected at.
fn heldBefore(full: vec2i, reach: f32, n: vec3f) -> bool {
    let z=textureLoad(lastDepth,full,0);
    if(z<=HELD){return false;}
    let before=-heldAt((vec2f(full)+0.5)/f.size.xy,z).z;
    return abs(before-reach)<0.004+0.02*reach && dot(normalize(textureLoad(lastNormal,full,0).xyz*2.-1.),n)>0.75;
}
`;

// The places where a substitute is looked for, nearest first.
const asideWGSL = /* wgsl */ `
fn aside(i: i32) -> vec2i {
    if(i==0){return vec2i(0);}
    let side=(i-1)%4;
    let way=select(-1,1,(side&1)==0)*(2<<u32((i-1)/4));
    return select(vec2i(0,way),vec2i(way,0),side<2);
}
`;

// xy: motion to the previous frame in pixels. z: bits of the four bilinear
// texels there that belong to the same surface, or from 16 on the number of a
// substitute close by. w: distance along the view that the surface had, 0 for
// the hand.
export const motionShader = head + reproject + asideWGSL + /* wgsl */ `
struct Move { x: vec4f, y: vec4f, z: vec4f }
@group(1) @binding(6) var gEmission: texture_2d<f32>;
@group(1) @binding(7) var<storage, read> moves: array<Move>;
@group(1) @binding(8) var outMotion: texture_storage_2d<rgba16float,write>;

@compute @workgroup_size(8,8) fn motion(@builtin(global_invocation_id) id: vec3u) {
    let size=vec2i(textureDimensions(outMotion));
    let px=vec2i(id.xy);
    if(any(px>=size)){return;}
    let uv=(vec2f(px)+0.5)/f.size.xy;
    let z=textureLoad(gDepth,px,0);
    if(z<=0.){
        // The sky turns with the camera and never moves aside.
        let dir=world(uv,0.000001)-f.eye.xyz;
        let now=f.still*vec4f(dir,0);
        let old=f.oldStill*vec4f(dir,0);
        let shift=select(vec2f(-4096),(screen(old)-screen(now))*f.size.xy,old.w>0.);
        textureStore(outMotion,px,vec4f(shift,0,60000));
        return;
    }
    let held=z>HELD;
    let slot=max(pack2x16float(vec2f(textureLoad(gEmission,px,0).a,0))&0xffffu,1024u)-1024u;
    var n=faceNormal(normalize(textureLoad(gNormal,px,0).xyz*2.-1.));
    var p: vec3f;
    if(held){
        p=heldAt(uv,z);
        n=(vec4f(n,0)*f.look).xyz;
    }else{p=world(uv,z);}
    var before=p;
    if(slot>0u){
        let m=moves[slot-1u];
        let q=vec4f(p,1);
        before=vec3f(dot(m.x,q),dot(m.y,q),dot(m.z,q));
        n=normalize(vec3f(dot(m.x.xyz,n),dot(m.y.xyz,n),dot(m.z.xyz,n)));
    }
    var now: vec4f; var old: vec4f;
    if(held){
        now=f.hud*vec4f(p,1); old=f.hud*vec4f(before,1);
        n=(f.oldLook*vec4f(n,0)).xyz;
    }else{now=f.still*vec4f(p,1); old=f.oldStill*vec4f(before,1);}
    if(old.w<=0.){textureStore(outMotion,px,vec4f(-4096,-4096,0,0));return;}
    // At the precision the texture will hold, so that the readers of this map
    // arrive at the very texels that were tested here.
    let shift=unpack2x16float(pack2x16float((screen(old)-screen(now))*f.size.xy));
    var mask=0u;
    let prev=vec2f(px)+shift;
    if(f.oldEye.w>0.5 && all(prev>vec2f(-0.5)) && all(prev<vec2f(size)-0.5)){
        let base_=vec2i(floor(prev));
        let tolerance=0.022+0.0045*distance(p,f.eye.xyz);
        for(var i=0;i<4;i++){
            let q=base_+vec2i(i&1,i>>1);
            if(any(q<vec2i(0)) || any(q>=size)){continue;}
            if(held){if(!heldBefore(q,old.w,n)){continue;}}
            else if(!seenBefore(q,before,n,tolerance)){continue;}
            mask|=1u<<u32(i);
        }
        if(mask==0u){
            // Newly uncovered, or a part without a trail: a nearby texel that
            // faced the same way at about the same place has much the same light.
            let centre=vec2i(round(prev));
            let wide=0.09+0.008*distance(p,f.eye.xyz);
            for(var i=0;i<13;i++){
                let q=centre+aside(i);
                if(any(q<vec2i(0)) || any(q>=size)){continue;}
                if(held){if(!heldBefore(q,old.w,n)){continue;}}
                else if(!seenBefore(q,before,n,wide)){continue;}
                mask=16u+u32(i);
                break;
            }
        }
    }
    textureStore(outMotion,px,vec4f(shift,f32(mask),select(old.w,0.,held)));
}
`;

// The texels of a history that belong to a pixel, from the motion pass.
const histories = asideWGSL + /* wgsl */ `
struct Taps { at: array<vec2i,4>, weight: vec4f, total: f32 }
fn tapsFrom(px: vec2i, m: vec4f) -> Taps {
    var t: Taps;
    let mask=u32(m.z+0.5);
    if(mask==0u){return t;}
    if(mask>=16u){
        t.at[0]=vec2i(round(vec2f(px)+m.xy))+aside(i32(mask)-16);
        t.weight.x=1.;
        t.total=1.;
        return t;
    }
    let at=vec2f(px)+m.xy;
    let base_=vec2i(floor(at));
    let part=fract(at);
    for(var i=0;i<4;i++){
        if((mask&(1u<<u32(i)))==0u){continue;}
        let o=vec2i(i&1,i>>1);
        let b=select(1.-part,part,o==vec2i(1));
        t.at[i]=base_+o;
        t.weight[i]=b.x*b.y+0.0001;
        t.total+=t.weight[i];
    }
    return t;
}
`;

export const temporalDirectShader = head + histories + /* wgsl */ `
@group(1) @binding(4) var motionMap: texture_2d<f32>;
@group(1) @binding(5) var rawLamp: texture_2d<f32>;
@group(1) @binding(6) var rawShine: texture_2d<f32>;
@group(1) @binding(7) var oldLamp: texture_2d<f32>;
@group(1) @binding(8) var oldShine: texture_2d<f32>;
@group(1) @binding(9) var oldMoments: texture_2d<f32>;
@group(1) @binding(10) var newLamp: texture_storage_2d<rgba16float,write>;
@group(1) @binding(11) var newShine: texture_storage_2d<rgba16float,write>;
@group(1) @binding(12) var newMoments: texture_storage_2d<rgba16float,write>;

fn signal(c: vec4f) -> f32 { return c.a+luma(c.rgb); }

@compute @workgroup_size(8,8) fn temporal(@builtin(global_invocation_id) id: vec3u) {
    let size=vec2i(textureDimensions(newLamp));
    let px=vec2i(id.xy);
    if(any(px>=size)){return;}
    let z=textureLoad(gDepth,px,0);
    let stored=textureLoad(gNormal,px,0);
    let lamp=textureLoad(rawLamp,px,0);
    let shine=textureLoad(rawShine,px,0);
    if(z<=0. || classOf(stored.a)==2u){
        textureStore(newLamp,px,lamp);
        textureStore(newShine,px,shine);
        textureStore(newMoments,px,vec4f(0));
        return;
    }
    // Local statistics of the new samples.
    var mean=vec4f(0); var square=vec4f(0);
    var shineMean=vec3f(0); var shineSquare=vec3f(0);
    for(var y=-1;y<=1;y++){
        for(var x=-1;x<=1;x++){
            let q=clamp(px+vec2i(x,y)*2,vec2i(0),size-1);
            let a=textureLoad(rawLamp,q,0);
            let b=textureLoad(rawShine,q,0).rgb;
            mean+=a; square+=a*a; shineMean+=b; shineSquare+=b*b;
        }
    }
    mean/=9.; shineMean/=9.;
    let spread=sqrt(max(square/9.-mean*mean,vec4f(0)));
    let shineSpread=sqrt(max(shineSquare/9.-shineMean*shineMean,vec3f(0)));
    let t=tapsFrom(px,textureLoad(motionMap,px,0));
    var a=vec4f(0); var b=vec3f(0); var m=vec3f(0);
    for(var i=0;i<4;i++){
        if(t.weight[i]<=0.){continue;}
        a+=textureLoad(oldLamp,t.at[i],0)*t.weight[i];
        b+=textureLoad(oldShine,t.at[i],0).rgb*t.weight[i];
        m+=textureLoad(oldMoments,t.at[i],0).xyz*t.weight[i];
    }
    var count=1.;
    let value=signal(lamp);
    var moments=vec2f(value,value*value);
    var outA=lamp;
    var outB=shine.rgb;
    if(t.total>0.001){
        a/=t.total; b/=t.total; m/=t.total;
        // Moving lights and muzzle flashes leave the spread of the new frame.
        let room=spread*1.6+vec4f(0.06,0.06,0.06,0.12)+mean*0.1;
        let held=clamp(a,mean-room,mean+room);
        let shineRoom=shineSpread*1.6+vec3f(0.05)+shineMean*0.2;
        let moved=abs(held.a-a.a)+luma(abs(held.rgb-a.rgb));
        count=min(m.z*(1.-clamp(moved*2.,0.,0.8))+1.,10.);
        let alpha=1./count;
        outA=mix(held,lamp,alpha);
        outB=mix(clamp(b,shineMean-shineRoom,shineMean+shineRoom),shine.rgb,alpha);
        moments=mix(m.xy,moments,alpha);
    }
    var variance=max(0.,moments.y-moments.x*moments.x);
    if(count<4.){
        let s=spread.a+luma(spread.rgb);
        variance=max(variance,s*s);
    }
    textureStore(newLamp,px,outA);
    textureStore(newShine,px,vec4f(outB,1));
    textureStore(newMoments,px,vec4f(moments,count,variance));
}
`;

export const temporalDiffuseShader = head + histories + /* wgsl */ `
@group(1) @binding(4) var motionMap: texture_2d<f32>;
@group(1) @binding(5) var raw: texture_2d<f32>;
@group(1) @binding(6) var oldColour: texture_2d<f32>;
@group(1) @binding(7) var oldMoments: texture_2d<f32>;
@group(1) @binding(8) var newColour: texture_storage_2d<rgba16float,write>;
@group(1) @binding(9) var newMoments: texture_storage_2d<rgba16float,write>;

@compute @workgroup_size(8,8) fn temporal(@builtin(global_invocation_id) id: vec3u) {
    let size=vec2i(textureDimensions(newColour));
    let px=vec2i(id.xy);
    if(any(px>=size)){return;}
    let z=textureLoad(gDepth,px,0);
    let stored=textureLoad(gNormal,px,0);
    if(z<=0. || classOf(stored.a)==2u){
        textureStore(newColour,px,vec4f(0));
        textureStore(newMoments,px,vec4f(0));
        return;
    }
    let own=textureLoad(raw,px,0);
    var fresh=own.rgb;
    if(classOf(stored.a)==1u){
        // The view through water is sharp: no filter may touch it.
        textureStore(newColour,px,vec4f(fresh,0));
        textureStore(newMoments,px,vec4f(0));
        return;
    }
    var mean=vec3f(0); var square=vec3f(0); var samples=0.;
    for(var y=-2;y<=2;y++){
        for(var x=-2;x<=2;x++){
            let q=clamp(px+vec2i(x,y),vec2i(0),size-1);
            let c=textureLoad(raw,q,0);
            if(c.a<=0.){continue;}
            mean+=c.rgb; square+=c.rgb*c.rgb; samples+=1.;
        }
    }
    mean/=max(samples,1.);
    let spread=sqrt(max(square/max(samples,1.)-mean*mean,vec3f(0)));
    // Another pixel's turn: gather the available axial rays with less weight.
    var share=1.;
    if(own.a<0.){
        let n=normalize(stored.xyz*2.-1.);
        let p=positionAt(px,z);
        let thin=select(0.004+0.002*distance(p,f.eye.xyz),0.0012,z>HELD);
        var sum=vec3f(0); var total=0.;
        for(var i=0;i<4;i++){
            let q=px+select(vec2i(select(-1,1,i==1),0),vec2i(0,select(-1,1,i==3)),i>1);
            if(any(q<vec2i(0)) || any(q>=size)){continue;}
            let c=textureLoad(raw,q,0);
            if(c.a<=0.){continue;}
            let qz=textureLoad(gDepth,q,0);
            if((qz>HELD)!=(z>HELD)){continue;}
            let other=normalize(textureLoad(gNormal,q,0).xyz*2.-1.);
            let w=pow(max(0.,dot(n,other)),16.)*exp(-abs(dot(positionAt(q,qz)-p,n))/thin);
            sum+=c.rgb*w;
            total+=w;
        }
        share=select(0.25,0.6,total>0.05);
        fresh=select(mean,sum/max(total,0.0001),total>0.05);
    }
    var t: Taps;
    if((u32(f.rt.w)&1u)==0u){t=tapsFrom(px,textureLoad(motionMap,px,0));}
    var a=vec3f(0); var m=vec3f(0);
    for(var i=0;i<4;i++){
        if(t.weight[i]<=0.){continue;}
        a+=textureLoad(oldColour,t.at[i],0).rgb*t.weight[i];
        m+=textureLoad(oldMoments,t.at[i],0).xyz*t.weight[i];
    }
    let value=luma(fresh);
    var moments=vec2f(value,value*value);
    var count=1.;
    var colour=fresh;
    if(t.total>0.001){
        a/=t.total; m/=t.total;
        let room=spread*2.5+mean*0.25+vec3f(0.01);
        let held=clamp(a,mean-room,mean+room);
        let moved=luma(abs(held-a))/(luma(mean)+0.05);
        count=min(m.z*(1.-clamp(moved,0.,0.8))+share,24.);
        let alpha=min(1.,share/count);
        colour=mix(held,fresh,alpha);
        moments=mix(m.xy,moments,alpha);
    }
    var variance=max(0.,moments.y-moments.x*moments.x);
    if(count<4.){
        let s=luma(spread);
        variance=max(variance,s*s)*(5.-count);
    }
    // What is left after averaging over the history.
    textureStore(newColour,px,vec4f(colour,variance/max(1.,count*0.5)));
    textureStore(newMoments,px,vec4f(moments,count,0));
}
`;

export const temporalSpecularShader = head + reproject + histories + /* wgsl */ `
@group(1) @binding(6) var motionMap: texture_2d<f32>;
@group(1) @binding(7) var raw: texture_2d<f32>;
@group(1) @binding(8) var oldColour: texture_2d<f32>;
@group(1) @binding(9) var newColour: texture_storage_2d<rgba16float,write>;

// Bilinear texels that lie on the mirror itself at the given place.
fn tapsAt(prev: vec2f, size: vec2i, p: vec3f, n: vec3f) -> Taps {
    var t: Taps;
    if(f.oldEye.w<0.5 || !inside(prev)){return t;}
    let at=prev*vec2f(size)-0.5;
    let base_=vec2i(floor(at));
    let part=fract(at);
    let tolerance=0.022+0.0045*distance(p,f.eye.xyz);
    for(var i=0;i<4;i++){
        let o=vec2i(i&1,i>>1);
        let q=base_+o;
        if(any(q<vec2i(0)) || any(q>=size) || !seenBefore(q,p,n,tolerance)){continue;}
        let b=select(1.-part,part,o==vec2i(1));
        t.at[i]=q;
        t.weight[i]=b.x*b.y+0.0001;
        t.total+=t.weight[i];
    }
    return t;
}

@compute @workgroup_size(8,8) fn temporal(@builtin(global_invocation_id) id: vec3u) {
    let size=vec2i(textureDimensions(newColour));
    let px=vec2i(id.xy);
    if(any(px>=size)){return;}
    let fresh=textureLoad(raw,px,0);
    let z=textureLoad(gDepth,px,0);
    let stored=textureLoad(gNormal,px,0);
    let class_=classOf(stored.a);
    let layer=layerOf(textureLoad(gAlbedo,px,0),textureLoad(gParams,px,0),class_);
    if(z<=0. || class_==2u || layer.rough>=TRACED_ROUGH){
        textureStore(newColour,px,vec4f(0));
        return;
    }
    let p=positionAt(px,z);
    let n=faceNormal(normalize(stored.xyz*2.-1.));
    var mean=vec3f(0); var square=vec3f(0); var samples=0.;
    for(var y=-1;y<=1;y++){
        for(var x=-1;x<=1;x++){
            let q=clamp(px+vec2i(x,y)*2,vec2i(0),size-1);
            let c=textureLoad(raw,q,0);
            if(c.a<=0.){continue;}
            mean+=c.rgb; square+=c.rgb*c.rgb; samples+=1.;
        }
    }
    mean/=max(samples,1.);
    let spread=sqrt(max(square/max(samples,1.)-mean*mean,vec3f(0)));
    let uv=(vec2f(px)+0.5)/f.size.xy;
    // A reflection moves like the object behind the mirror, not like the mirror.
    let dist=distance(p,f.eye.xyz);
    var t: Taps;
    let reuse=(u32(f.rt.w)&2u)==0u;
    if(reuse && layer.rough<0.22 && z<=HELD){
        let behind=f.eye.xyz+(p-f.eye.xyz)*(1.+fresh.a/max(dist,0.01));
        t=tapsAt(motionTo(uv,behind),size,p,n);
    }
    if(reuse && t.total<=0.001){t=tapsFrom(px,textureLoad(motionMap,px,0));}
    var a=vec4f(0);
    for(var i=0;i<4;i++){
        if(t.weight[i]<=0.){continue;}
        a+=textureLoad(oldColour,t.at[i],0)*t.weight[i];
    }
    var out=vec4f(fresh.rgb,1);
    if(t.total>0.001){
        a/=t.total;
        let room=spread*1.7+mean*0.15+vec3f(0.015);
        let held=clamp(a.rgb,mean-room,mean+room);
        let count=min(a.a+1.,16.);
        out=vec4f(mix(held,fresh.rgb,1./count),count);
    }
    textureStore(newColour,px,out);
}
`;

// Sun visibility and lamps: a 3 x 3 kernel, stopped by depth, normal and by
// differences larger than the noise explains.
export const atrousDirectShader = head + /* wgsl */ `
override STEP: i32 = 1;
@group(1) @binding(4) var inLamp: texture_2d<f32>;
@group(1) @binding(5) var inShine: texture_2d<f32>;
@group(1) @binding(6) var inMoments: texture_2d<f32>;
@group(1) @binding(7) var outLamp: texture_storage_2d<rgba16float,write>;
@group(1) @binding(8) var outShine: texture_storage_2d<rgba16float,write>;
@group(1) @binding(9) var outMoments: texture_storage_2d<rgba16float,write>;

@compute @workgroup_size(8,8) fn atrous(@builtin(global_invocation_id) id: vec3u) {
    let size=vec2i(textureDimensions(outLamp));
    let px=vec2i(id.xy);
    if(any(px>=size)){return;}
    let centre=textureLoad(inLamp,px,0);
    let shine=textureLoad(inShine,px,0).rgb;
    let m=textureLoad(inMoments,px,0);
    let z=textureLoad(gDepth,px,0);
    if(z<=0.){
        textureStore(outLamp,px,centre);
        textureStore(outShine,px,vec4f(shine,1));
        textureStore(outMoments,px,m);
        return;
    }
    let p=positionAt(px,z);
    let n=faceNormal(normalize(textureLoad(gNormal,px,0).xyz*2.-1.));
    let thin=select(0.004+distance(p,f.eye.xyz)*0.0025*f32(STEP),0.0012,z>HELD);
    let value=centre.a+luma(centre.rgb);
    let tolerance=2.5*sqrt(m.w)+0.02;
    var a=centre; var b=shine; var variance=m.w; var total=1.;
    for(var y=-1;y<=1;y++){
        for(var x=-1;x<=1;x++){
            if(x==0 && y==0){continue;}
            let q=px+vec2i(x,y)*STEP;
            if(any(q<vec2i(0)) || any(q>=size)){continue;}
            let qz=textureLoad(gDepth,q,0);
            if(qz<=0. || (qz>HELD)!=(z>HELD)){continue;}
            let shift=positionAt(q,qz)-p;
            let other=normalize(textureLoad(gNormal,q,0).xyz*2.-1.);
            let c=textureLoad(inLamp,q,0);
            var w=exp(-abs(dot(shift,n))/thin-abs(c.a+luma(c.rgb)-value)/tolerance);
            w*=pow(max(0.,dot(n,other)),32.)*(1./f32((1+abs(x))*(1+abs(y))));
            a+=c*w;
            b+=textureLoad(inShine,q,0).rgb*w;
            variance+=textureLoad(inMoments,q,0).w*w*w;
            total+=w;
        }
    }
    textureStore(outLamp,px,a/total);
    textureStore(outShine,px,vec4f(b/total,1));
    textureStore(outMoments,px,vec4f(m.xyz,variance/(total*total)));
}
`;

// The diffuse light, with its variance in alpha.
export const atrousDiffuseShader = head + /* wgsl */ `
override STEP: i32 = 1;
@group(1) @binding(4) var inColour: texture_2d<f32>;
@group(1) @binding(5) var outColour: texture_storage_2d<rgba16float,write>;

@compute @workgroup_size(8,8) fn atrous(@builtin(global_invocation_id) id: vec3u) {
    let size=vec2i(textureDimensions(outColour));
    let px=vec2i(id.xy);
    if(any(px>=size)){return;}
    let centre=textureLoad(inColour,px,0);
    let z=textureLoad(gDepth,px,0);
    let stored=textureLoad(gNormal,px,0);
    if(z<=0. || classOf(stored.a)==1u){textureStore(outColour,px,centre);return;}
    let p=positionAt(px,z);
    let n=faceNormal(normalize(stored.xyz*2.-1.));
    let dist=distance(p,f.eye.xyz);
    let thin=select(0.004+dist*0.0025*f32(STEP),0.0012,z>HELD);
    var spread=0.;
    for(var y=-1;y<=1;y++){
        for(var x=-1;x<=1;x++){
            spread+=textureLoad(inColour,clamp(px+vec2i(x,y),vec2i(0),size-1),0).a/f32((2+2*abs(x))*(2+2*abs(y)))*1.;
        }
    }
    let value=luma(centre.rgb);
    let tolerance=3.5*sqrt(max(spread,0.))+0.012+value*0.03;
    var sum=centre.rgb; var variance=centre.a; var total=1.;
    for(var y=-1;y<=1;y++){
        for(var x=-1;x<=1;x++){
            if(x==0 && y==0){continue;}
            let q=px+vec2i(x,y)*STEP;
            if(any(q<vec2i(0)) || any(q>=size)){continue;}
            let qz=textureLoad(gDepth,q,0);
            if(qz<=0. || (qz>HELD)!=(z>HELD)){continue;}
            let shift=positionAt(q,qz)-p;
            let other=normalize(textureLoad(gNormal,q,0).xyz*2.-1.);
            let c=textureLoad(inColour,q,0);
            var w=exp(-abs(dot(shift,n))/thin-abs(luma(c.rgb)-value)/tolerance);
            w*=pow(max(0.,dot(n,other)),32.)*(select(1.,0.5,x!=0)*select(1.,0.5,y!=0));
            sum+=c.rgb*w;
            variance+=c.a*w*w;
            total+=w;
        }
    }
    textureStore(outColour,px,vec4f(sum/total,variance/(total*total)));
}
`;

// One pass over the reflection, as wide as its cone at the hit distance.
export const spatialSpecularShader = head + /* wgsl */ `
@group(1) @binding(4) var inColour: texture_2d<f32>;
@group(1) @binding(5) var raw: texture_2d<f32>;
@group(1) @binding(6) var outColour: texture_storage_2d<rgba16float,write>;

@compute @workgroup_size(8,8) fn spatial(@builtin(global_invocation_id) id: vec3u) {
    let size=vec2i(textureDimensions(outColour));
    let px=vec2i(id.xy);
    if(any(px>=size)){return;}
    let centre=textureLoad(inColour,px,0);
    let z=textureLoad(gDepth,px,0);
    let stored=textureLoad(gNormal,px,0);
    let class_=classOf(stored.a);
    let layer=layerOf(textureLoad(gAlbedo,px,0),textureLoad(gParams,px,0),class_);
    if(z<=0. || class_==2u || layer.rough>=TRACED_ROUGH){textureStore(outColour,px,centre);return;}
    let p=positionAt(px,z);
    let n=faceNormal(normalize(stored.xyz*2.-1.));
    let dist=distance(p,f.eye.xyz);
    let hit=textureLoad(raw,px,0).a;
    let cone=layer.rough*layer.rough*hit/(hit+dist);
    let radius=min(20.,cone*f.size.y*f.size.w*0.5)*(1.+1.5*(1.-clamp(centre.a/8.,0.,1.)));
    if(radius<0.7){textureStore(outColour,px,centre);return;}
    let turn=hash(vec3f(vec2f(px),f32(u32(f.ray.x)%16u)))*6.2831853;
    var sum=centre.rgb; var total=1.;
    for(var i=0;i<10;i++){
        let r=sqrt((f32(i)+0.5)/10.)*radius;
        let a=f32(i)*2.39996+turn;
        let q=px+vec2i(round(vec2f(cos(a),sin(a))*r));
        if(any(q<vec2i(0)) || any(q>=size)){continue;}
        let qz=textureLoad(gDepth,q,0);
        if(qz<=0. || (qz>HELD)!=(z>HELD)){continue;}
        let other=textureLoad(gNormal,q,0);
        let near=layerOf(textureLoad(gAlbedo,q,0),textureLoad(gParams,q,0),classOf(other.a));
        if(near.rough>=TRACED_ROUGH){continue;}
        let shift=positionAt(q,qz)-p;
        var w=exp(-abs(dot(shift,n))/select(0.006+dist*0.002,0.0015,z>HELD)-abs(near.rough-layer.rough)*12.);
        w*=pow(max(0.,dot(n,faceNormal(normalize(other.xyz*2.-1.)))),32.);
        sum+=textureLoad(inColour,q,0).rgb*w;
        total+=w;
    }
    textureStore(outColour,px,vec4f(sum/total,centre.a));
}
`;
