import { common } from './gpu-common.js';

export const finish = common + /* wgsl */ `
@group(1) @binding(0) var base: texture_2d<f32>;
@group(1) @binding(1) var zmap: texture_depth_2d;
@group(1) @binding(2) var traced: texture_2d<f32>;
@group(1) @binding(3) var smoke: texture_2d<f32>;
@group(1) @binding(4) var linearClamp: sampler;
@group(1) @binding(5) var probes: texture_3d<f32>;
@group(1) @binding(6) var surface: texture_2d<f32>;

// Small depth contacts ground dynamic feet and rubble that are finer than
// the radiance grid. Reject geometry outside the local hemisphere.
fn contact(uv:vec2f,p:vec3f,dist:f32,pixel:vec2i)->f32{
    let n=textureLoad(surface,pixel,0).rgb*2.-1.;
    let reach=min(24.,0.17*f.size.y*f.size.w/dist);
    var amount=0.;
    for(var i=0;i<8;i++){
        let angle=f32(i)*2.39996;
        let q=uv+vec2f(cos(angle),sin(angle))*(1.+reach*(0.12+f32(i)*0.12))/f.size.xy;
        let ix=vec2i(q*f.size.xy);
        let point=world((vec2f(ix)+0.5)/f.size.xy,textureLoad(zmap,ix,0));
        let shift=point-p;
        let span=max(0.006,length(shift));
        amount+=max(0.,(dot(n,shift)-0.011)/span)*(1.-smoothstep(0.1,0.57,span));
    }
    return 1.-0.094*amount;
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
        rgb=atmosphere(dir)+direct.rgb;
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
        let haze=f.fog.rgb+0.17*f.sunTint.rgb*rim;
        rgb=mix(haze,rgb,fog);
        if(f.counts.y>=3. && dist>3.){
            var lit=0.;
            let jitter=hash(vec3f(floor(v.pos.xy),3));
            for(var i=0;i<5;i++){
                let q=grid(f.eye.xyz+dir*min(dist,45.)*((f32(i)+jitter)*0.2));
                if(inGrid(q)){lit+=textureSampleLevel(probes,linearClamp,q,0.).r;}
            }
            rgb+=lit*0.011*f.sunTint.rgb*f.weather.y*(0.2+rim*3.6)*(1.-fog);
        }
    }
    if(f.counts.y>=2.){
        var glow=vec3f(0.);
        for(var i=0;i<8;i++){
            let a=f32(i)*2.39996;
            let q=uv+vec2f(cos(a),sin(a))*(2.+f32(i)*1.67)/f.size.xy;
            glow+=max(vec3f(0.),textureSampleLevel(base,linearClamp,q,0.).rgb-0.88);
        }
        rgb+=0.036*glow;
    }
    let cloud=textureSampleLevel(smoke,linearClamp,uv,0.);
    rgb=cloud.rgb+rgb*(1.-cloud.a);
    let vignetting=1.-0.42*dot(uv-0.5,uv-0.5);
    return vec4f(grade(rgb*vignetting*mix(1.,1.16,f.sky.w)),1.);
}
`;
