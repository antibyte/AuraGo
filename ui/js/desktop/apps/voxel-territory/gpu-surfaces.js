import { finishHighlights, finishLookup } from './surface-materials.js';
import { common } from './gpu-common.js';
import { east, gateX, west } from './frostpass.js';

// Two opaque targets hold linear light and the world-space surface normal
// with its reflectance. The hands have a separate projection and depth pass.
export const surfaces = common + /* wgsl */ `
@group(1) @binding(0) var linearClamp: sampler;
@group(1) @binding(1) var sunMask: texture_depth_2d;
@group(1) @binding(2) var sunComparison: sampler_comparison;
@group(1) @binding(3) var probes: texture_3d<f32>;
@group(1) @binding(4) var soot: texture_3d<f32>;
@group(1) @binding(5) var paving: texture_2d<f32>;
@group(1) @binding(6) var paint: texture_2d<f32>;
@group(1) @binding(7) var radiance: texture_3d<f32>;
@group(1) @binding(8) var front: texture_depth_2d;

@vertex fn visibleDepth(@location(0) p: vec3f, @builtin(instance_index) i: u32) -> @builtin(position) vec4f {
    return f.vp*(objects[i].model*vec4f(p,1));
}

struct Vertex {
    @location(0) pos: vec3f, @location(1) normal: vec4f,
    @location(2) tint: vec4f, @location(3) uv: vec2f,
    @builtin(instance_index) index: u32
}
struct Varying {
    @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f,
    @location(2) tint: vec4f, @location(3) uv: vec2f,
    @location(4) @interpolate(flat) index: u32,
    @location(5) local: vec3f,
    @location(6) @interpolate(flat) plane: vec3f,
    @location(7) @interpolate(flat) finish: vec4f
}
${finishLookup(true)}
${finishHighlights(true)}
// Match the WebGL surface response. Only the opaque light pass uses this
// lobe. It never schedules a ray or replaces the water / wet paving mask.
fn relief(p: vec3f, pattern: f32, footprint: f32) -> vec2f {
    let fade=1.-smoothstep(.012,.065,footprint);
    if(pattern<=0. || fade<=0.){return vec2f(1,0);}
    let fleck=hash(floor(p*32.))-.5;
    let fine=1.-smoothstep(.005,.028,footprint);
    var v: f32;
    if(pattern<=6.){
        let axis=(i32(pattern)-1)%3;
        var q=select(select(p.zxy,p.yzx,axis==1),p,axis==0);
        if(pattern>3.){q*=2.6;}
        let cut=dot(q.yz,vec2f(1.,.79))+.018*sin(q.y*13.+q.z*24.)+.009*sin(q.x*5.7+q.y*8.)+.003*sin(q.x*13.+q.z*16.);
        let rings=sin(cut*94.+1.2*sin(cut*34.));
        let pores=hash(floor(vec3f(q.x*3.,cut*98.,q.z*4.)))-.5;
        v=(.096*rings+fine*(.19*pores+.055*fleck))*select(1.,.86,pattern>3.);
    }else{
        let chip=hash(floor(p*12.))-.5;
        if(pattern==7.){v=.098*sin(49.*p.y+1.23*sin(dot(p.xz,vec2f(2.4,3.8))))+.11*chip+.16*fleck*fine;}
        else if(pattern==8.){v=.11*chip+fine*(.09*fleck-.19*step(.40,fleck));}
        else if(pattern==9.){v=.13*chip+fine*(.26*fleck+.22*step(.36,fleck)-.14*step(fleck,-.32));}
        else if(pattern==10.){v=.21*chip+fine*(.16*fleck-.18*step(.38,fleck));}
        else if(pattern==11.){v=.08*sin(p.y*109.+chip)+.14*chip+.10*fleck*fine;}
        else{v=.18*chip+fine*(.17*fleck-.26*step(.42,fleck));}
    }
    return vec2f(1,0)+vec2f(1.,-.51)*v*fade;
}
fn lobe(rgb: vec3f, metal: f32, weight: f32, rough: f32) -> vec4f {
    let slope=4./(rough*rough*(.6+rough));
    let f0=mix(vec3f(.055),.10+.47*sqrt(max(vec3f(0),rgb)),metal)*weight*(1.55-rough);
    return vec4f(f0,slope);
}
fn glint(response: vec4f, n: vec3f, eye: vec3f, dir: vec3f) -> vec3f {
    let nh=clamp(dot(n,normalize(eye+dir)),0.,1.);
    let k=1./(1.+response.w*(1.-nh*nh));
    let gain=select(1.,2.55,response.w>42.);
    return response.rgb*(gain*max(0.,dot(n,dir))*k*k);
}
fn sheen(response: vec4f, finish: vec4f, n: vec3f, eye: vec3f) -> vec3f {
    let grazing=1.-clamp(dot(n,eye),0.,1.);
    let band=(reflect(-eye,n).y-.32)/(.055+.25*finish.x);
    let horizon=(1.-finish.x)/(1.+band*band);
    return response.rgb*(.075+.36*grazing*grazing+.74*horizon)+.048*finish.z*grazing*grazing;
}
@vertex fn shadow(@location(0) p: vec3f, @builtin(instance_index) i: u32) -> @builtin(position) vec4f {
    return clip(f.shadow*objects[i].model*vec4f(p,1));
}
@vertex fn mesh(v: Vertex) -> Varying {
    let o=objects[v.index];
    let wp=o.model*vec4f(v.pos,1);
    var out: Varying;
    out.index=v.index; out.p=wp.xyz;
    let m=o.model;
    let r=mat3x3f(m[0].xyz,m[1].xyz,m[2].xyz);
    let scale=max(vec3f(dot(r[0],r[0]),dot(r[1],r[1]),dot(r[2],r[2])),vec3f(0.0000001));
    out.n=normalize(r*(v.normal.xyz/scale));
    out.tint=vec4f(v.tint.rgb*2.*o.tint.rgb,o.tint.a);
    out.finish=vtProfile(i32(round(v.tint.a*255.)));
    out.uv=v.uv;
    // Keep wear on the moving part. Sample just inside the voxel so the
    // normal coordinate never straddles a cell boundary during interpolation.
    out.local=v.pos-v.normal.xyz*0.0002;
    out.pos=select(f.vp*wp,f.hud*wp,o.params.w>0.);
    // A flat voxel face can share its plane with another mesh. Interpolated
    // triangle depths disagree by a few ULPs even with reverse Z. Project a
    // common point on the axis-aligned face instead of a particular vertex.
    let anchor=m*vec4f(v.normal.xyz*dot(v.normal.xyz,v.pos),1.);
    let plane=vec4f(out.n,-dot(out.n,anchor.xyz));
    var eq=plane*f.inverse;
    if(o.params.w>0.){eq=plane*f.inverseHud;}
    out.plane=vec3f(0.);
    if(dot(v.normal.xyz,v.normal.xyz)==1. && abs(eq.z)>0.000001){
        out.plane=-eq.xyw/eq.z;
    }
    return out;
}
fn surfaceDepth(v:Varying)->f32{
    let ndc=(v.pos.xy/f.size.xy-0.5)*vec2f(2,-2);
    let z=dot(v.plane,vec3f(ndc,1.));
    return select(v.pos.z,z,z>0. && z<=1. && abs(z-v.pos.z)<v.pos.z*0.003);
}
fn shadowAt(p: vec3f,n: vec3f) -> f32 {
    if(f.counts.y<0.5){return 1.;}
    let s=clip(f.shadow*vec4f(p+n*0.032,1));
    let uv=screen(s);
    if(!inside(uv)){return 1.;}
    let texel=0.68/vec2f(textureDimensions(sunMask));
    let z=s.z-0.00018;
    let center=textureSampleCompareLevel(sunMask,sunComparison,uv,z);
    if(f.counts.y<2.){return center;}
    return (center+
        textureSampleCompareLevel(sunMask,sunComparison,uv+texel,z)+
        textureSampleCompareLevel(sunMask,sunComparison,uv-texel,z)+
        textureSampleCompareLevel(sunMask,sunComparison,uv+texel*vec2f(1,-1),z)+
        textureSampleCompareLevel(sunMask,sunComparison,uv+texel*vec2f(-1,1),z))*0.2;
}
fn visibility(p: vec3f,n: vec3f,d: vec3f) -> f32 {
    let span=length(d);
    if(f.counts.y<2. || span<0.92 || p.y<0.){return 1.;}
    // Clear the source housing and the receiver before sampling the wall.
    // Fractional coverage avoids a hard disc where the two biases meet.
    let start=p+n*0.36;
    var occlusion=0.;
    for(var i=0;i<5;i++){
        let at=grid(start+(d-n*0.36)*mix(0.39/span,1.-0.78/span,f32(i)*0.25));
        if(inGrid(at)){occlusion=max(occlusion,textureSampleLevel(radiance,linearClamp,at,0.).a);}
    }
    return 1.-0.84*smoothstep(0.18,0.92,occlusion)*smoothstep(0.92,2.65,span);
}
struct Output { @location(0) colour: vec4f, @location(1) normal: vec4f, @builtin(frag_depth) z:f32 }
@fragment fn shade(v: Varying) -> Output {
    let o=objects[v.index];
    let p=v.p; let n=normalize(v.n); let view=p-f.eye.xyz;
    let dist=length(view);
    let footprint=fwidth(v.local)*12.;
    // Writing corrected depth prevents hardware early Z. Reject hidden
    // fragments before noise, lighting and texture reads. Leave more than
    // twice the 0.3% plane tolerance for coincident faces and thin layers.
    if(textureLoad(front,vec2i(v.pos.xy),0)>v.pos.z*1.008){discard;}
    let detail=1.-smoothstep(0.65,1.25,max(footprint.x,max(footprint.y,footprint.z)));
    let fine=mix(0.5,hash(floor(v.local*12.)),detail);
    let grain=hash(floor(v.local*3.));
    let fade=1.-smoothstep(7.,45.,dist);
    var albedo=v.tint.rgb;
    let kind=i32(o.params.x);
    if(kind==4){
        let ray=normalize(view);
        let reflected=reflect(ray,n);
        let fresnel=pow(1.-clamp(dot(-ray,n),0.,1.),4.);
        let solar=pow(max(0.,dot(reflected,f.sun.xyz)),220.)*mix(1.,0.22,f.sky.w);
        var highlight=atmosphere(reflected)*smoothstep(-0.45,0.12,reflected.y);
        for(var i=0u;i<u32(f.counts.x);i++){
            let l=f.lights[i];let delta=l.p.xyz-p;
            if(dot(delta,delta)>=l.p.w*l.p.w){continue;}
            let gloss=pow(max(0.,dot(reflected,normalize(delta))),96.);
            highlight+=l.rgb.rgb*attenuation(delta,l.p.w)*gloss*visibility(p,n,delta);
        }
        let glass=albedo*0.54+highlight*(1.25+0.8*fresnel);
        return Output(vec4f(glass,v.tint.a+0.42*fresnel+0.13*solar),vec4f(0),surfaceDepth(v));
    }
    var cover=0.;
    var soil=0u;
    if(kind==2){
        let print=textureSampleLevel(paint,linearClamp,v.uv,0.);
        if(print.a<0.48){discard;}
        albedo*=print.rgb;
    }else if(kind==1){
        let large=hash(floor(v.local*0.85));
        var patina=0.71+0.32*grain+0.19*large+0.37*(fine-0.5)*fade;
        let grade=p.y>=-0.012 && p.y<0.021;
        var path=vec4f(0);
        if(grade || (n.y>0.85 && f.weather.x>0.)){
            let size=vec2i(textureDimensions(paving));
            let uv=clamp(vec2i((p.xz/vec2f(120,80)+0.5)*vec2f(size)),vec2i(0),size-1);
            path=textureLoad(paving,uv,0);
            let mask=u32(round(path.a*255.));
            cover=f32(mask>>2u)*0.4;
            if(grade){soil=mask&3u;}
        }
        if(grade){
            if(soil!=0u){
                albedo=path.rgb;
            }else if(f.weather.w==6. && (p.x < ${west}. || (p.x > ${east}. && p.x < ${gateX - 1}.))){
                albedo=mix(albedo,vec3f(0.69,0.78,0.85),0.66);
                patina=0.99+0.085*(fine-0.5)+0.11*grain+0.1*large;
            }else{
                var stones=p.xz*vec2f(2.42,3.8);
                stones.x+=fract(floor(stones.y)*0.5);
                let d=abs(fract(stones)-0.5);
                let worn=smoothstep(-0.4,0.32,sin(p.x*0.28)+cos(p.z*0.62)+large*0.49);
                patina*=mix(1.,0.78+0.44*hash(vec3f(floor(stones),1))-
                    0.34*smoothstep(0.416,0.498,max(d.x,d.y)),worn*fade);
            }
        }
        albedo*=mix(1.,patina,0.5+0.5*fade);
    }else{albedo*=0.97+fine*0.06;}
    let night=f.sky.w;
    var reflectivity=0.;
    let water=kind==3;
    if(water){reflectivity=0.96;}
    else if(n.y>0.85 && kind==1 && f.weather.x>0. && p.y>=-0.28 && p.y+0.24>=cover){
        let low=noise(p.xz*0.67+grain*0.035);
        if(soil!=0u || p.y< -0.012){
            // Fine, dark clay with a broad grazing sheen. Keep it below
            // the threshold for tracing a mirror image in the transport pass.
            let clay=soil==1u || p.y< -0.012;
            let film=f.weather.x*(0.45+0.35*low+0.2*fine);
            let grazing=pow(1.-clamp(dot(n,-normalize(view)),0.,1.),2.);
            albedo*=mix(vec3f(1.),select(vec3f(0.72,0.76,0.71),vec3f(0.59,0.57,0.62),clay),film);
            albedo+=vec3f(0.046,0.041,0.035)*film*grazing*select(0.38,1.,clay);
            reflectivity=film*select(0.012,0.031,clay);
        }else{
            reflectivity=f.weather.x*(0.18+0.63*smoothstep(0.29,0.73,low))*select(0.36,1.,p.y<0.16);
        }
    }else if(kind==2){reflectivity=o.params.z;}
    let finished=v.finish.z>0. && o.params.y==0. && (kind==1 || kind==0);
    var response=vec4f(0);
    if(finished){
        let wear=relief(v.local,v.finish.w,max(footprint.x,max(footprint.y,footprint.z))/12.);
        albedo*=wear.x;
        let wet=clamp(reflectivity*.75,0.,.36);
        let rough=clamp(v.finish.x+wear.y-wet,.2,1.);
        response=lobe(albedo,v.finish.y,v.finish.z,rough);
        albedo*=1.-.24*v.finish.y;
    }
    var light=f.ambient.rgb*(0.84+0.21*n.y);
    let coord=grid(p+n*0.41);
    if(f.counts.y>=2. && inGrid(coord)){
        let field=textureSampleLevel(probes,linearClamp,coord,0.).rg;
        light*=0.37+0.66*field.g;
    }
    let underground=p.y< -0.5 && !water;
    if(underground){light=vec3f(0.084,0.113,0.142);}
    let eye=-view/max(.0001,dist);
    var specular=vec3f(0);
    if(finished){
        specular=light*sheen(response,v.finish,n,eye);
        if(v.finish.w<0.){specular=.18*specular+light*vtFilm(reflect(-eye,n),p,response.rgb);}
    }
    let ndl=max(0.,dot(n,f.sun.xyz));
    if(!underground && ndl>0.){
        let solar=f.sunTint.rgb*f.sun.w*shadowAt(p,n);
        light+=ndl*solar;
        if(finished){specular+=solar*glint(response,n,eye,f.sun.xyz);}
    }
    for(var i=0u;i<u32(f.counts.x);i++){
        let l=f.lights[i];let delta=l.p.xyz-p;
        if(dot(delta,delta)>=l.p.w*l.p.w){continue;}
        let dir=normalize(delta);
        let lit=l.rgb.rgb*attenuation(delta,l.p.w)*visibility(p,n,delta);
        light+=lit*max(0.,dot(dir,n));
        if(finished){specular+=lit*glint(response,n,eye,dir);}
        if(reflectivity>0.01){
            specular+=lit*pow(max(0.,dot(reflect(normalize(view),n),dir)),select(48.,10.,reflectivity<0.035))*reflectivity;
        }
    }
    var rgb=albedo*mix(light,vec3f(1),o.params.y)+specular+o.emission.rgb*select(vec3f(1),albedo,kind==2);
    if(kind==1 || kind==2){
        let dims=vec3f(textureDimensions(soot));
        var q=(p+n*0.16).xzy;
        q.z-=19.;
        q=q*2./dims+vec3f(0.5,0.5,1);
        if(inGrid(q)){
            let burn=textureSampleLevel(soot,linearClamp,q,0.).r;
            rgb*=mix(vec3f(1),vec3f(0.085,0.062,0.047),smoothstep(0.02,0.93,burn*(0.86+0.25*grain+0.24*fine)));
        }
    }
    return Output(vec4f(rgb,v.tint.a),vec4f(n*0.5+0.5,reflectivity),surfaceDepth(v));
}
struct Hands { @location(0) colour: vec4f, @builtin(frag_depth) z:f32 }
@fragment fn hands(v: Varying) -> Hands {
    let n=normalize(v.n);
    let key=normalize(vec3f(3,5,4));
    // The view model has its own projection. Rotate the edge light with
    // the camera so the reflection slides across the receiver during turns.
    let sunView=f.vp*vec4f(f.sun.xyz,0.);
    let rim=normalize(vec3f(-2,3,-4)+2.*vec3f(sunView.xy/f.size.zw,-sunView.w));
    let lit=0.49+0.69*max(0.,dot(n,key))+0.61*max(0.,dot(n,rim));
    let flicker=f.flash.rgb*attenuation(v.p-vec3f(0.23,0.05,-0.8),2.);
    let o=objects[v.index];
    let l=mix(vec3f(lit)*mix(vec3f(1.,0.97,0.9),vec3f(0.66,0.8,1.),f.sky.w)+flicker,vec3f(1),o.params.y);
    let footprint=fwidth(v.local);
    var rgb=v.tint.rgb*l;
    if(v.finish.z>0. && o.params.y==0.){
        let eye=normalize(-v.p);
        let wear=relief(v.local,v.finish.w,max(footprint.x,max(footprint.y,footprint.z)));
        let response=lobe(v.tint.rgb*wear.x,v.finish.y,v.finish.z,clamp(v.finish.x+wear.y,.2,1.));
        rgb*=wear.x*(1.-.24*v.finish.y);
        if(v.finish.y>=.7){
            rgb*=1.-.43*v.finish.y;
            rgb+=.52*response.rgb*vtPolish(reflect(-eye,n),rim,v.finish.xyz);
        }
        rgb+=.52*sheen(response,v.finish,n,eye);
        rgb+=vec3f(.77,.63,.48)*glint(response,n,eye,key)+vec3f(.42,.64,.79)*glint(response,n,eye,rim);
        if(f.flash.r>0.){rgb+=flicker*glint(response,n,eye,normalize(vec3f(.23,.05,-.8)-v.p));}
    }
    let colour=grade((rgb+o.emission.rgb)*(0.94+0.12*hash(floor(v.local*95.))));
    return Hands(vec4f(colour,v.tint.a),surfaceDepth(v));
}
`;
