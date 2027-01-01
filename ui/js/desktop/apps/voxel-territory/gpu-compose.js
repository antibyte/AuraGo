import { common } from './gpu-common.js';

export const finish = common + /* wgsl */ `
@group(1) @binding(0) var base: texture_2d<f32>;
@group(1) @binding(1) var zmap: texture_depth_2d;
@group(1) @binding(2) var traced: texture_2d<f32>;
@group(1) @binding(3) var smoke: texture_2d<f32>;
@group(1) @binding(4) var linearClamp: sampler;
@group(1) @binding(5) var probes: texture_3d<f32>;
@group(1) @binding(6) var surface: texture_2d<f32>;
@group(1) @binding(7) var halo: texture_2d<f32>;

// Small depth contacts ground dynamic feet and rubble that are finer than
// the radiance grid. Reject geometry outside the local hemisphere.
fn contact(uv:vec2f,p:vec3f,dist:f32,pixel:vec2i)->f32{
    let n=textureLoad(surface,pixel,0).rgb*2.-1.;
    let reach=min(28.,0.16*f.size.y*f.size.w/dist);
    var amount=0.;
    for(var i=0;i<8;i++){
        let angle=f32(i)*2.39996;
        let q=uv+vec2f(cos(angle),sin(angle))*(1.+reach*(0.06+f32(i)*0.125))/f.size.xy;
        let ix=clamp(vec2i(q*f.size.xy),vec2i(0),vec2i(f.size.xy)-1);
        let point=world((vec2f(ix)+0.5)/f.size.xy,textureLoad(zmap,ix,0));
        let shift=point-p;
        let span=max(0.006,length(shift));
        amount+=max(0.,(dot(n,shift)-0.005)/span-0.032)*(1.-smoothstep(0.1,0.57,span));
    }
    return max(0.,1.-0.137*amount);
}

// Keep low resolution lighting on its original side of a depth edge.
fn filteredLight(uv:vec2f,dist:f32)->vec3f{
    let size=vec2i(textureDimensions(traced));
    let q=uv*vec2f(size)-0.5;
    let cell=vec2i(floor(q));
    var sum=vec3f(0.);
    var weight=0.03;
    for(var i=0;i<4;i++){
        let offset=vec2i(i&1,i>>1);
        let t=textureLoad(traced,clamp(cell+offset,vec2i(0),size-1),0);
        let bilinear=1.-abs(fract(q)-vec2f(offset));
        let w=bilinear.x*bilinear.y/(1.+abs(dist-t.a)*14./(1.+dist*0.14));
        sum+=w*t.rgb;
        weight+=w;
    }
    return sum/weight;
}

@fragment fn composite(v:Quad)->@location(0) vec4f {
    let uv=v.uv;
    let pixel=vec2i(v.pos.xy);
    let z=textureLoad(zmap,pixel,0);
    let p=world(uv,z);
    let dir=normalize(p-f.eye.xyz);
    let dist=distance(p,f.eye.xyz);
    let direct=textureLoad(base,pixel,0);
    var rgb=direct.rgb;
    if(z<=0.){
        if(f.counts.y>=2.){rgb+=heavens(dir);}else{rgb+=atmosphere(dir);}
    }else{
        if(f.counts.y>=2. && dist<80.){rgb+=filteredLight(uv,dist);}
        if(f.counts.y>=3. && dist<29.){
            rgb*=mix(contact(uv,p,dist,pixel),1.,smoothstep(18.,29.,dist));
        }
        // Ground mist thins above the rooftops. Keep high silhouettes
        // visible against the sky without changing sight at street level.
        let density=f.fog.w*(1.-0.55*smoothstep(21.,34.,p.y));
        let fog=exp(-pow(dist*density,2.));
        let rim=pow(max(0.,dot(dir,f.sun.xyz)),8.);
        let haze=horizon(dir)+0.17*f.sunTint.rgb*rim;
        rgb=mix(haze,rgb,fog);
        if(f.counts.y>=3. && dist>1.){
            var lit=0.;
            let reach=min(dist,45.);
            // An ordered pattern hides six samples better than white noise.
            let jitter=fract(52.9829189*fract(dot(floor(v.pos.xy),vec2f(0.06711056,0.00583715))));
            for(var i=0;i<6;i++){
                let q=grid(f.eye.xyz+dir*(reach*(f32(i)+jitter)/6.));
                if(inGrid(q)){lit+=textureSampleLevel(probes,linearClamp,q,0.).r;}
            }
            // Beams stand out from a dim room. Under the open sky only the side
            // facing the light glows, so sight along a street stays the same.
            let here=grid(f.eye.xyz);
            var open=1.;
            if(inGrid(here)){open=textureSampleLevel(probes,linearClamp,here,0.).g;}
            let room=f.mood[3].w*(1.-smoothstep(0.12,0.75,open))*mix(1.,0.45,f.sky.w);
            rgb+=lit*f.sunTint.rgb*f.weather.y*(0.011*(0.2+rim*3.6)*(1.-fog)+
                0.0165*room*(0.55+rim*1.6)*(1.-exp(-0.16*reach)));
        }
    }
    if(f.counts.y>=2.){
        let glowUV=v.pos.xy/(4.*vec2f(textureDimensions(halo)));
        rgb+=0.288*textureSampleLevel(halo,linearClamp,glowUV,0.).rgb;
    }
    let cloud=textureSampleLevel(smoke,linearClamp,uv,0.);
    rgb=cloud.rgb+rgb*(1.-cloud.a);
    let vignetting=1.-0.42*dot(uv-0.5,uv-0.5);
    return vec4f(grade(rgb*vignetting*mix(1.,1.16,f.sky.w)),1.);
}
`;

export const imageFilters = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var bilinear: sampler;
@fragment fn halve(@location(0) uv: vec2f) -> @location(0) vec4f {
    return textureSampleLevel(src, bilinear, uv, 0.);
}
// Keep lamp hues and roll into the glow gradually as highlights move.
fn excess(c: vec3f) -> vec3f {
    let peak=max(c.r,max(c.g,c.b));
    let knee=clamp(peak-0.58,0.,0.6);
    return c*(max(peak-0.88,knee*knee/1.2)/max(peak,0.001));
}
@fragment fn highlights(@builtin(position) pos: vec4f) -> @location(0) vec4f {
    let start=vec2i(pos.xy)*4;
    let last=vec2i(textureDimensions(src))-1;
    var sum=vec3f(0.);
    for(var y=0;y<4;y++){
        for(var x=0;x<4;x++){
            sum+=excess(textureLoad(src,min(start+vec2i(x,y),last),0).rgb);
        }
    }
    return vec4f(sum/16.,1.);
}
// Bilinear pairs reproduce the five weights .125, .225, .3, .225, .125 on each axis.
@fragment fn diffuseGlow(@location(0) uv: vec2f) -> @location(0) vec4f {
    let stepUV=1.357143/vec2f(textureDimensions(src));
    var sum=vec3f(0.);
    for(var y=-1;y<=1;y++){
        for(var x=-1;x<=1;x++){
            let weight=select(0.35,0.30,x==0)*select(0.35,0.30,y==0);
            sum+=textureSampleLevel(src,bilinear,uv+vec2f(f32(x),f32(y))*stepUV,0.).rgb*weight;
        }
    }
    return vec4f(sum,1.);
}
`;
