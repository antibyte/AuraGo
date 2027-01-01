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
    @location(7) @interpolate(flat) finish: vec4f,
    @location(8) @interpolate(flat) face: vec3f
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
    out.face=vec3f(0);
    if(v.normal.w>0.){
        out.uv=(v.uv*65535.-32768.)*0.0005;
        out.face=vec3f(abs(out.uv),round(v.normal.w*127.));
    }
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
    let texel=1./f32(textureDimensions(sunMask).x);
    // Offset grazing receivers by the projected width of a shadow texel.
    // The light spans 76 m. Faces square to the sun need only the depth bias.
    let cosine=dot(n,f.sun.xyz);
    let offset=(0.91*76.)*texel*sqrt(max(0.,1.-cosine*cosine));
    let s=clip(f.shadow*vec4f(p+n*offset,1));
    let uv=screen(s);
    if(!inside(uv)){return 1.;}
    let z=s.z-0.000024;
    if(f.counts.y<2.){return textureSampleCompareLevel(sunMask,sunComparison,uv,z);}
    // Two bilinear comparisons per axis integrate a quadratic B-spline.
    // Their outer weights are (1-t)^2/2 and t^2/2 across each texel.
    let t=fract(uv/texel);
    let center=uv+(0.5-t)*texel;
    let lo=center-(1.-t)*(1.-t)*texel;
    let hi=center+t*t*texel;
    let lit=0.25*(
        textureSampleCompareLevel(sunMask,sunComparison,lo,z)+
        textureSampleCompareLevel(sunMask,sunComparison,hi,z)+
        textureSampleCompareLevel(sunMask,sunComparison,vec2f(lo.x,hi.y),z)+
        textureSampleCompareLevel(sunMask,sunComparison,vec2f(hi.x,lo.y),z));
    return mix(lit,1.,smoothstep(0.87,1.,max(abs(s.x),abs(s.y))));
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
// Blend only across chip boundaries covered by a pixel. Use the same hash
// and cell centres as the unfaded grain, including the vertical layer.
fn pavingGrain(p: vec3f, span: vec2f) -> f32 {
    let q=p.xz-0.5;
    let a=floor(p-vec3f(0.5,0,0.5));
    let f=clamp((fract(q)-0.5)/max(span*1.5,vec2f(0.001))+0.5,vec2f(0.),vec2f(1.));
    return mix(mix(hash(a),hash(a+vec3f(1,0,0)),f.x),
        mix(hash(a+vec3f(0,0,1)),hash(a+vec3f(1,0,1)),f.x),f.y);
}

// Albedo, film and finish of an opaque or cut-out voxel surface, shared with
// the ray-traced G-buffer. "classic" adds the faked grazing sheen of wet soil
// and darkens metal; traced rays produce both themselves.
struct Surface {
    albedo: vec3f, reflectivity: f32, response: vec4f, finished: bool,
    grain: f32, fine: f32, rough: f32, film: f32, joint: vec2f
}
// Take derivatives before any discard. A half-level bias keeps fine lettering crisp.
fn printGrad(uv: vec2f) -> vec4f {
    return vec4f(dpdx(uv),dpdy(uv))*0.7;
}
fn surfaceOf(v: Varying, footprint: vec3f, grad: vec4f, classic: bool) -> Surface {
    let o=objects[v.index];
    let p=v.p; let n=normalize(v.n); let view=p-f.eye.xyz;
    let dist=length(view);
    let kind=i32(o.params.x);
    var film=0.;
    var joint=vec2f(0);
    let detail=1.-smoothstep(0.65,1.25,max(footprint.x,max(footprint.y,footprint.z)));
    let fine=mix(0.5,hash(floor(v.local*12.)),detail);
    let grain=hash(floor(v.local*3.));
    let fade=1.-smoothstep(7.,45.,dist);
    var albedo=v.tint.rgb;
    var cover=0.;
    var soil=0u;
    if(kind==2){
        let print=textureSampleGrad(paint,linearClamp,v.uv,grad.xy,grad.zw);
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
                // Mown, trodden and dry patches keep the grass from glowing.
                let green=smoothstep(0.008,0.05,path.g-path.r);
                let dry=noise(p.xz*0.43)*0.7+noise(p.xz*1.7)*0.3;
                albedo*=mix(vec3f(1.),mix(vec3f(0.78,0.72,1.05),vec3f(1.34,0.89,1.06),dry),green);
            }else if(f.weather.w==6. && (p.x < ${west}. || (p.x > ${east}. && p.x < ${gateX - 1}.))){
                albedo=mix(albedo,vec3f(0.69,0.78,0.85),0.66);
                patina=0.99+0.085*(fine-0.5)+0.11*grain+0.1*large;
            }else{
                let course=vec2f(2.42,3.8);
                if(f.counts.y>=2.){
                    let fleck=pavingGrain(v.local*12.,footprint.xz);
                    let chips=pavingGrain(v.local*3.,footprint.xz*0.25);
                    patina=0.71+0.32*chips+0.19*large+0.37*(fleck-0.5)*fade*detail;
                }
                var stones=p.xz*course;
                stones.x+=fract(floor(stones.y)*0.5);
                let side=fract(stones)-0.5;
                let edge=abs(side)-0.5;
                // Filter both sides of each mortar line. Where whole rows fit
                // inside a pixel, keep their mean tone instead of a moving stripe.
                let span=footprint.xz*(course/12.);
                let radius=max(vec2f(0.041),span*0.68);
                let mortar=smoothstep(-radius,radius,edge+0.043)-smoothstep(-radius,radius,edge-0.043);
                let sharp=1.-smoothstep(0.18,0.84,max(span.x,span.y));
                let border=-edge/max(span*0.76,vec2f(0.001));
                let rim=min(1.,min(border.x,border.y));
                let worn=smoothstep(-0.4,0.32,sin(p.x*0.28)+cos(p.z*0.62)+large*0.49);
                joint=sign(side)*smoothstep(vec2f(-0.14),vec2f(0.),edge)*worn*fade*sharp*rim;
                let tone=0.44*rim*(hash(vec3f(floor(stones),1))-0.5)-0.34*max(mortar.x,mortar.y);
                patina*=1.+worn*fade*mix(-0.055,tone,sharp);
            }
        }
        albedo*=mix(1.,patina,0.5+0.5*fade);
    }else{albedo*=0.97+fine*0.06;}
    var reflectivity=0.;
    let water=kind==3;
    if(water){reflectivity=0.96;}
    else if(n.y>0.85 && kind==1 && f.weather.x>0. && p.y>=-0.28 && p.y+0.24>=cover){
        let low=noise(p.xz*0.67+grain*0.035);
        if(soil!=0u || p.y< -0.012){
            // Fine, dark clay with a broad grazing sheen. Keep it below
            // the threshold for tracing a mirror image in the transport pass.
            let clay=soil==1u || p.y< -0.012;
            let coat=f.weather.x*(0.45+0.35*low+0.2*fine);
            film=coat*select(0.3,0.55,clay);
            let grazing=pow(1.-clamp(dot(n,-normalize(view)),0.,1.),2.);
            albedo*=mix(vec3f(1.),select(vec3f(0.72,0.76,0.71),vec3f(0.59,0.57,0.62),clay),coat);
            if(classic){albedo+=vec3f(0.046,0.041,0.035)*coat*grazing*select(0.38,1.,clay);}
            reflectivity=coat*select(0.012,0.031,clay);
        }else{
            reflectivity=f.weather.x*(0.18+0.63*smoothstep(0.29,0.73,low))*select(0.36,1.,p.y<0.16);
            // Thin film on the stones, standing water in the hollows.
            let pool=smoothstep(0.44,0.66,low+0.08*noise(p.xz*3.1)-0.04);
            film=clamp(f.weather.x*(0.62+0.9*pool)*select(0.4,1.,p.y<0.16),0.,1.);
        }
    }else if(kind==2){reflectivity=o.params.z;}
    let finished=v.finish.z>0. && o.params.y==0. && (kind==1 || kind==0);
    var response=vec4f(0);
    var coarse=0.92;
    if(finished){
        let wear=relief(v.local,v.finish.w,max(footprint.x,max(footprint.y,footprint.z))/12.);
        albedo*=wear.x;
        let wet=clamp(reflectivity*.75,0.,.36);
        let rough=clamp(v.finish.x+wear.y-wet,.2,1.);
        coarse=clamp(v.finish.x+wear.y,.05,1.);
        response=lobe(albedo,v.finish.y,v.finish.z,rough);
        if(classic){albedo*=1.-.24*v.finish.y;}
    }
    return Surface(albedo,reflectivity,response,finished,grain,fine,coarse,film,joint);
}
// Blast soot near the surface, 0 to 1.
fn scorch(p: vec3f, n: vec3f, grain: f32, fine: f32) -> f32 {
    let dims=vec3f(textureDimensions(soot));
    var q=(p+n*0.16).xzy;
    q.z-=19.;
    q=q*2./dims+vec3f(0.5,0.5,1);
    if(!inGrid(q)){return 0.;}
    let burn=textureSampleLevel(soot,linearClamp,q,0.).r;
    return smoothstep(0.02,0.93,burn*(0.86+0.25*grain+0.24*fine));
}
// A raindrop travels no farther than the edge of its own cell. Fade its
// slope before it becomes smaller than the reflection samples.
fn rainNormal(n: vec3f,p: vec3f,wet: f32,dist: f32) -> vec3f {
    if(f.counts.y<3. || f.weather.x<=0.95 || f.eye.w<=0. || wet<=0.65 || dist>=15.){return n;}
    let q=p.xz*1.85;
    let cell=floor(q);
    let seed=hash(vec3f(cell,4));
    let phase=fract(f.eye.w*1.28+seed);
    let d=fract(q)-0.5+0.28*(vec2f(hash(vec3f(cell,5)),hash(vec3f(cell,6)))-0.5);
    let r=length(d);
    let x=(r-phase*0.29)*24.;
    let ring=sin(2.8*x)*exp(-x*x)*smoothstep(0.,0.12,phase)*(1.-phase);
    let fade=smoothstep(0.65,0.95,wet)*(1.-smoothstep(6.,15.,dist));
    return normalize(n+vec3f(d.x,0,d.y)*(0.18*ring*fade/max(r,0.001)));
}
@fragment fn shade(v: Varying) -> Output {
    let o=objects[v.index];
    let p=v.p; let n=normalize(v.n); let view=p-f.eye.xyz;
    let dist=length(view);
    let footprint=fwidth(v.local)*12.;
    let grad=printGrad(v.uv);
    // Writing corrected depth prevents hardware early Z. Reject hidden
    // fragments before noise, lighting and texture reads. Leave more than
    // twice the 0.3% plane tolerance for coincident faces and thin layers.
    if(textureLoad(front,vec2i(v.pos.xy),0)>v.pos.z*1.008){discard;}
    let kind=i32(o.params.x);
    if(kind==4){
        let albedo=v.tint.rgb;
        let ray=normalize(view);
        let reflected=reflect(ray,n);
        let fresnel=pow(1.-clamp(dot(-ray,n),0.,1.),4.);
        let solar=pow(max(0.,dot(reflected,f.sun.xyz)),220.)*mix(1.,0.22,f.sky.w);
        var highlight=atmosphere(reflected)*smoothstep(-0.45,0.12,reflected.y);
        let span=lightSpan(p);
        for(var i=0u;i<span.y;i++){
            let l=sceneLight(span,i);let delta=l.p.xyz-p;
            if(dot(delta,delta)>=l.p.w*l.p.w){continue;}
            let gloss=pow(max(0.,dot(reflected,normalize(delta))),96.);
            highlight+=l.rgb.rgb*attenuation(delta,l.p.w)*gloss*visibility(p,n,delta);
        }
        let glass=albedo*0.54+highlight*(1.25+0.8*fresnel);
        return Output(vec4f(glass,v.tint.a+0.42*fresnel+0.13*solar),vec4f(0),surfaceDepth(v));
    }
    let detailSurface=surfaceOf(v,footprint,grad,true);
    let albedo=detailSurface.albedo;
    let reflectivity=detailSurface.reflectivity;
    let response=detailSurface.response;
    let finished=detailSurface.finished;
    let grain=detailSurface.grain;
    let fine=detailSurface.fine;
    let water=kind==3;
    var light=f.ambient.rgb*(0.84+0.21*n.y);
    let coord=grid(p+n*0.41);
    if(f.counts.y>=2. && inGrid(coord)){
        let field=textureSampleLevel(probes,linearClamp,coord,0.).rg;
        light*=0.37+0.66*field.g;
        // Skylight cools open shade. The underside picks up the ground colour.
        let up=max(n.y,0.);
        let ground=max(-n.y,0.)+0.32*(1.-abs(n.y));
        let bounce=select(vec3f(0.24,0.043,-0.13),vec3f(0.07,0.105,0.16),f.weather.w==6.);
        light*=1.+field.g*(vec3f(-0.094,-0.021,0.106)*up+bounce*ground);
    }
    let underground=p.y< -0.5 && !water;
    if(underground){light=vec3f(0.084,0.113,0.142);}
    let eye=-view/max(.0001,dist);
    var specular=vec3f(0);
    if(finished){
        specular=light*sheen(response,v.finish,n,eye);
        if(v.finish.w<0.){specular=.18*specular+light*vtFilm(reflect(-eye,n),p,response.rgb);}
    }
    // The stone bevel catches a sliver of direct light. Keep the true
    // face for shadow bias, and level the bevel as water fills the joint.
    let paved=f.counts.y>=3. && n.y>0.85 && kind==1;
    var stone=n;
    let waves=water && n.y>0.85;
    if(waves){
        let slope=waveSlope(p.xz,dist/(f.size.y*f.size.w*0.5))*2.1;
        stone=normalize(vec3f(-slope.x,1.,-slope.y));
    }
    if(paved){
        let tilt=detailSurface.joint*(0.21-0.18*detailSurface.film);
        stone=normalize(n+vec3f(tilt.x,0,tilt.y));
    }
    if(v.face.z>0. && f.counts.y>=2. && dist<18.){
        // Roll the shading normal over a narrow lip, leaving depth and
        // shadow projection on the real face. Fade unresolved bevels.
        let width=min(0.016,0.28*min(v.face.x,v.face.y));
        let pixel=max(0.001,dist*2./(f.size.y*f.size.w));
        let edge=1.-smoothstep(vec2f(0),vec2f(width+0.6*pixel),v.face.xy-abs(v.uv));
        let tilt=sign(v.uv)*edge*(width/(width+pixel))*(1.-smoothstep(8.,18.,dist));
        let d=select(select(vec3f(0,tilt),vec3f(tilt.y,0,tilt.x),v.face.z==2.),vec3f(tilt,0),v.face.z==3.);
        let bent=(o.model*vec4f(d,0)).xyz;
        stone=normalize(stone+0.83*bent);
        light*=1.+0.48*(stone.y-n.y)+0.25*length(tilt);
    }
    let ndl=max(0.,dot(stone,f.sun.xyz));
    if(!underground && ndl>0.){
        let solar=f.sunTint.rgb*f.sun.w*shadowAt(p,n);
        light+=ndl*solar;
        if(finished){specular+=solar*glint(response,stone,eye,f.sun.xyz);}
        // Broken sunlight on the crests, or a moonlit lane across the harbour.
        if(waves){specular+=solar*min(3.,7.*pow(max(0.,dot(reflect(-eye,stone),f.sun.xyz)),260.));}
    }
    let span=lightSpan(p);
    for(var i=0u;i<span.y;i++){
        let l=sceneLight(span,i);let delta=l.p.xyz-p;
        if(dot(delta,delta)>=l.p.w*l.p.w || (reflectivity<=0.01 && dot(stone,delta)<=0.)){continue;}
        let dir=normalize(delta);
        let lit=l.rgb.rgb*attenuation(delta,l.p.w)*visibility(p,n,delta);
        light+=lit*max(0.,dot(dir,stone));
        if(finished){specular+=lit*glint(response,stone,eye,dir);}
        if(reflectivity>0.01){
            specular+=lit*pow(max(0.,dot(reflect(normalize(view),select(n,stone,waves)),dir)),select(48.,10.,reflectivity<0.035))*reflectivity;
        }
    }
    var rgb=albedo*mix(light,vec3f(1),o.params.y)+specular+o.emission.rgb*select(vec3f(1),albedo,kind==2);
    if(kind==1 || kind==2){
        rgb*=mix(vec3f(1),vec3f(0.085,0.062,0.047),scorch(p,n,grain,fine));
    }
    if(waves && f.counts.y<2.){
        // Medium and Low trace no reflections.
        let mirrored=reflect(-eye,stone);
        rgb=mix(rgb,atmosphere(vec3f(mirrored.x,abs(mirrored.y),mirrored.z))*0.79,
            0.16+0.66*pow(1.-clamp(dot(eye,stone),0.,1.),3.1));
    }
    var normal=n;
    if(paved){
        normal=rainNormal(stone,p,detailSurface.film,dist);
        rgb+=light*(0.44*max(0.,dot(eye,normal-stone)));
    }
    return Output(vec4f(rgb,v.tint.a),vec4f(normal*0.5+0.5,reflectivity),surfaceDepth(v));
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

// Entries of the ray-traced Ultra level. They live in their own module, after
// `surfaces`, so that the classic pipelines never depend on them.
export const gbufferEntry = /* wgsl */ `
struct Surfel {
    @location(0) albedo: vec4f, @location(1) normal: vec4f,
    @location(2) params: vec4f, @location(3) emission: vec4f,
    @builtin(frag_depth) z: f32
}
// Leaded glass: pieces of blown glass between strips of lead, lit from behind.
struct Glass { albedo: vec3f, rough: f32, normal: vec3f, metal: f32, light: vec3f }
fn leadAt(uv: vec2f) -> f32 {
    return 1.-smoothstep(0.013,0.027,dot(textureSampleLevel(paint,linearClamp,uv,0.).rgb,vec3f(0.2126,0.7152,0.0722)));
}
fn leadedGlass(uv: vec2f, tint: vec3f, p: vec3f, face: vec3f) -> Glass {
    let across=abs(face.x)>0.5;
    let along=select(vec3f(1,0,0),vec3f(0,0,1),across);
    let q=vec2f(dot(p,along),p.y);
    let lead=leadAt(uv);
    // Rounded strips of lead, and panes that are never quite flat.
    let e=1.6/vec2f(textureDimensions(paint));
    let slope=vec2f(leadAt(uv+vec2f(e.x,0))-leadAt(uv-vec2f(e.x,0)),leadAt(uv+vec2f(0,e.y))-leadAt(uv-vec2f(0,e.y)));
    let way=select(1.,-1.,select((face.z<0.),(face.x>0.),across));
    let piece=vec2f(hash(floor(vec3f(tint.r,tint.g,tint.b)*90.)),hash(floor(vec3f(tint.b,tint.r,tint.g)*90.+7.)))-0.5;
    let wave=vec2f(noise(q*4.3),noise(q.yx*4.3+19.))-0.5;
    let lean=(piece*0.05+wave*0.09)*(1.-lead)-slope*vec2f(way,1.)*0.45;
    let normal=normalize(face+along*lean.x+vec3f(0,lean.y,0));
    // Thickness, streaks and seeds of hand-made glass.
    let body=0.5+0.45*noise(q*vec2f(6.1,3.4)+tint.rg*40.)+0.35*noise(q*vec2f(31.,9.))+0.6*piece.x;
    let deep=pow(tint,vec3f(1.3))*1.9*body;
    // From indoors the panes hold the light of the sky, from outside that of
    // the candles. The sky probes know which side this is.
    var open=1.;
    let coord=grid(p+face*0.7);
    if(inGrid(coord)){open=textureSampleLevel(probes,linearClamp,coord,0.).g;}
    let outside=smoothstep(0.2,0.45,open);
    let view=normalize(p-f.eye.xyz);
    let glare=pow(max(0.,dot(view,f.sun.xyz)),10.);
    // White light, a little on the cool side at night: the glass has the colour.
    let bright=f.fog.rgb*f.air.x*1.1+f.glow.rgb*(0.45+2.2*max(0.,-dot(face,f.sun.xyz))+4.*glare);
    let day=mix(vec3f(dot(bright,vec3f(0.3,0.5,0.2))),bright,0.35)*1.25;
    let candles=vec3f(2.3,1.45,0.7)*(0.5+0.65*noise(q*0.8+4.))*(1.15-0.07*max(0.,p.y-3.));
    return Glass(mix(tint*0.1,vec3f(0.052,0.055,0.062),lead),mix(0.05,0.4,lead),normal,lead*0.6,
        deep*mix(day,candles,outside)*(1.-lead));
}
@fragment fn gbuffer(v: Varying) -> Surfel {
    let o=objects[v.index];
    // What the player holds lives in camera space with a projection of its own.
    // It takes the depths above one half, in front of everything else.
    let held=o.params.w>0.;
    let p=v.p;
    let turn=mat3x3f(f.look[0].xyz,f.look[1].xyz,f.look[2].xyz);
    var face=normalize(v.n);
    if(held){face=turn*face;}
    let footprint=fwidth(v.local)*12.;
    let grad=printGrad(v.uv);
    if(!held && textureLoad(front,vec2i(v.pos.xy),0)>v.pos.z*1.008){discard;}
    let kind=i32(o.params.x);
    let s=surfaceOf(v,footprint,grad,false);
    let dist=select(distance(p,f.eye.xyz),length(p),held);
    let depth_=surfaceDepth(v);
    let z=select(min(depth_,0.4999),0.5+0.5*depth_,held);
    // The slot of the motion matrix travels as the bits of a half float in the
    // alpha of the emission. The offset keeps clear of denormal numbers.
    let slot=unpack2x16float(u32(o.emission.w)+1024u).x;
    if(o.params.y>0.){
        // Unlit paint and lamp glass keep their own light.
        var glow=s.albedo+o.emission.rgb*select(vec3f(1),s.albedo,kind==2);
        // Lamp glass is painted above one. A burning lamp outshines its room.
        // Deeply coloured ones stay as they are, or they would turn white. Glass
        // seen at a slant is dimmer, which gives the lamp its shape.
        if(o.tint.r>1.5){
            let high=max(glow.r,max(glow.g,glow.b));
            let hue=1.-min(glow.r,min(glow.g,glow.b))/max(high,0.001);
            glow*=mix(4.6,1.3,smoothstep(0.86,0.98,hue));
            if(!held){
                let toward=clamp(dot(normalize(f.eye.xyz-p),face),0.,1.);
                glow*=mix(0.28,1.1,toward*toward);
            }
        }
        return Surfel(vec4f(0,0,0,1),vec4f(face*0.5+0.5,2./3.),vec4f(0),vec4f(glow,slot),z);
    }
    if(kind==2 && o.emission.r>0. && !held){
        let g=leadedGlass(v.uv,s.albedo,p,face);
        return Surfel(vec4f(g.albedo,g.rough),vec4f(g.normal*0.5+0.5,0),vec4f(g.metal,0.5,0,0),vec4f(g.light,slot),z);
    }
    var albedo=s.albedo;
    if(held){albedo*=0.94+0.12*hash(floor(v.local*95.));}
    var n=face;
    var rough=s.rough;
    var metal=0.;
    var weight=0.35;
    var wet=s.film;
    let pixel=max(footprint.x,max(footprint.y,footprint.z))/12.;
    if(kind==3){
        let slope=waveSlope(p.xz,dist/(f.size.y*f.size.w*0.5));
        return Surfel(vec4f(albedo*0.45,0.04),vec4f(normalize(vec3f(-slope.x,1,-slope.y))*0.5+0.5,1./3.),
            vec4f(0,0.5,1,0),vec4f(o.emission.rgb,slot),z);
    }
    if(s.finished){
        metal=v.finish.y;
        weight=v.finish.z;
        if(v.finish.w<0.){rough=v.finish.x;}
        if(v.finish.w>0. && dist<14.){
            // Tilt the normal along the same pattern that shades the pigment.
            let e=0.006;
            let h=relief(v.local,v.finish.w,pixel).x;
            let g=vec3f(relief(v.local+vec3f(e,0,0),v.finish.w,pixel).x-h,
                relief(v.local+vec3f(0,e,0),v.finish.w,pixel).x-h,
                relief(v.local+vec3f(0,0,e),v.finish.w,pixel).x-h)/e;
            var m=mat3x3f(normalize(o.model[0].xyz),normalize(o.model[1].xyz),normalize(o.model[2].xyz));
            if(held){m=turn*m;}
            var tilt=m*g*0.0045*(1.-smoothstep(8.,14.,dist));
            tilt-=face*dot(tilt,face);
            tilt*=min(1.,0.3/max(length(tilt),0.0001));
            n=normalize(face-tilt);
        }
    }
    if(kind==1){
        if(face.y>0.85){
            // Stones dry unevenly.
            wet=clamp(wet*(0.82+0.5*noise(p.xz*2.1)),0.,1.);
            // Worn joints between the cobbles fall away to their edges.
            var tilt=vec3f(s.joint.x,0,s.joint.y)*0.32;
            if(dist<12.){
                let q=p.xz*23.;
                let h=noise(q);
                tilt-=vec3f(noise(q+vec2f(0.3,0))-h,0,noise(q+vec2f(0,0.3))-h)*0.35*(1.-smoothstep(6.,12.,dist));
            }
            // A water film levels the grain: standing water is flat.
            n=normalize(mix(n+tilt*(1.-wet*0.8),face,smoothstep(0.55,0.85,wet)));
            n=rainNormal(n,p,wet,dist);
        }
        // Batch bakes a shade into downward faces. Rays find that darkness.
        if(face.y< -0.5){albedo/=0.58;}
    }
    // A wet, porous surface takes up light below its film.
    albedo*=1.-0.38*wet*(1.-metal);
    var burn=0.;
    if(kind==1 || kind==2){burn=scorch(p,face,s.grain,s.fine);}
    albedo*=mix(vec3f(1),vec3f(0.085,0.062,0.047),burn);
    return Surfel(vec4f(clamp(albedo,vec3f(0),vec3f(1)),rough),vec4f(n*0.5+0.5,0),
        vec4f(metal,weight*0.5*(1.-burn),wet*(1.-0.8*burn),burn),vec4f(o.emission.rgb*select(vec3f(1),s.albedo,kind==2),slot),z);
}
`;

// Glass, water sheets and other transparent meshes into the linear light, with
// one mirror ray per glass or water pixel. Needs `tracingView` in front of it.
export const paneEntry = /* wgsl */ `
@group(3) @binding(0) var lastLit: texture_2d<f32>;
@group(3) @binding(1) var lastDepth: texture_depth_2d;

// What the ray sees. Where the last frame saw the same point, its lit colour
// is taken: posters, signs, brick joints and people then appear in the mirror.
fn mirrored(start: vec3f, dir: vec3f, seed: ptr<function, u32>) -> vec3f {
    if(f.rt.y<=0.){return skyLight(dir,3.);}
    let h=nearest(start,dir,200.);
    var light=hitRadiance(h,start,dir,seed,true);
    if(h.id!=NONE && f.oldEye.w>0.){
        let clipped=f.previous*vec4f(start+dir*h.t,1);
        if(clipped.w>0.){
            let uv=screen(clipped);
            if(inside(uv)){
                let at=vec2i(uv*f.size.xy);
                let seen=textureLoad(lastDepth,at,0);
                let expected=clipped.z/clipped.w;
                if(seen>0. && abs(seen-expected)<0.015*(expected+0.0002)){light=textureLoad(lastLit,at,0).rgb;}
            }
        }
    }
    light=min(light,vec3f(20));
    if(f.rt.y<1.){light=mix(skyLight(dir,3.),light,f.rt.y);}
    return light;
}
// The lit room behind a warm window, seen with parallax: a back wall with
// furniture, a lamp somewhere in front of it and a curtain at the glass, all
// in 12.5 cm voxels and continuous across neighbouring windows.
fn roomBehind(p: vec3f, view: vec3f, n: vec3f) -> vec3f {
    let along=select(vec3f(1,0,0),vec3f(0,0,1),abs(n.x)>0.5);
    let deep=max(0.12,-dot(view,n));
    let u=dot(p,along); let slideU=dot(view,along)/deep; let slideY=view.y/deep;
    let back=1.6;
    let q=floor(vec2f(u+slideU*back,p.y+slideY*back)*8.)/8.;
    let seed=dot(p,n)*7.31;
    let lampAt=noise(q*0.55+seed);
    var wall=vec3f(0.62,0.43,0.26)*(0.45+0.9*noise(q*0.9+seed+17.));
    // Shelves, cupboards and frames stand against the wall.
    let block=floor(q*vec2f(1.6,1.25));
    let thing=hash(vec3f(block,floor(seed)));
    if(thing>0.68){wall*=0.3+0.5*hash(vec3f(block,3.));}
    var room=wall*(0.35+1.6*lampAt*lampAt);
    // A table or bed nearer to the glass, in the lower part of the storey.
    let mid=floor(vec2f(u+slideU*0.8,p.y+slideY*0.8)*8.)/8.;
    let storey=fract((mid.y+0.35)/3.1);
    if(storey<0.34 && noise(vec2f(mid.x*1.3+seed,floor(mid.y/3.1)))>0.52){room*=0.18;}
    // Curtains gathered at the sides.
    let fold=noise(vec2f(u*1.15+seed,floor(p.y/3.1)*5.));
    if(fold>0.64){room=vec3f(0.4,0.16,0.09)*(0.82+0.18*sin(u*31.))*(0.5+lampAt);}
    return room*vec3f(1.15,0.86,0.55);
}
// Unshadowed lamp light for the thin things that pass through here.
fn lampsOn(p: vec3f, n: vec3f) -> vec3f {
    var light=vec3f(0);
    let span=lightSpan(p);
    for(var i=0u;i<span.y;i++){
        let l=sceneLight(span,i);let delta=l.p.xyz-p;
        if(dot(delta,delta)>=l.p.w*l.p.w){continue;}
        light+=l.rgb.rgb*attenuation(delta,l.p.w)*(0.35+0.65*max(0.,dot(n,normalize(delta))));
    }
    return light;
}
@fragment fn pane(v: Varying) -> @location(0) vec4f {
    let grad=printGrad(v.uv);
    let o=objects[v.index];
    let p=v.p; var n=normalize(v.n);
    let view=normalize(p-f.eye.xyz);
    if(dot(n,view)>0.){n=-n;}
    let kind=i32(o.params.x);
    var albedo=v.tint.rgb;
    if(kind==2){
        let print=textureSampleGrad(paint,linearClamp,v.uv,grad.xy,grad.zw);
        if(print.a<0.05){discard;}
        albedo*=print.rgb;
    }
    let liquid=o.params.z<-0.5 && o.params.z>-1.5;
    let foam=o.params.z<-1.5;
    if(o.params.y>0. && kind!=4 && !liquid && !foam){return vec4f(albedo+o.emission.rgb,v.tint.a);}
    var sun=0.;
    let ndl=max(0.,dot(n,f.sun.xyz));
    if(ndl>0. && !blocked(p+n*0.01,f.sun.xyz,300.)){sun=ndl;}
    var seed=(u32(v.pos.x)*1973u+u32(v.pos.y)*9277u+u32(f.ray.x)*26699u)|1u;
    let irradiance=f.glow.rgb*sun+skyLight(n,4.)*0.5+lampsOn(p,n);
    if(liquid){
        if(n.y>0.6){
            let slope=waveSlope(p.xz*2.3,distance(p,f.eye.xyz)/(f.size.y*f.size.w*0.5));
            n=normalize(vec3f(-slope.x*1.6,1,-slope.y*1.6));
        }
        var dir=reflect(view,n);
        dir.y=abs(dir.y);
        let fresnel=0.02+0.98*pow(1.-clamp(dot(-view,n),0.,1.),5.);
        let alpha=clamp(fresnel+(1.-fresnel)*0.55,0.,1.);
        let depth_=albedo*irradiance*0.5;
        return vec4f((mirrored(p+n*0.01,dir,&seed)*fresnel+depth_*(1.-fresnel)*0.55)/alpha,alpha);
    }
    if(foam){
        // Broken water scatters what falls on it from all sides.
        let bubbles=0.8+0.4*hash(floor(p*24.));
        return vec4f(albedo*bubbles*(f.glow.rgb*(0.25+0.75*sun)+skyLight(vec3f(0,1,0),4.)*0.7+lampsOn(p,vec3f(0,1,0))),v.tint.a);
    }
    let body=albedo*irradiance+o.emission.rgb;
    if(kind!=4){return vec4f(body,v.tint.a);}
    // Glass passes the light of a fire next to it on instead of keeping it.
    let grime=min(irradiance,vec3f(1.2));
    // Old panes are never flat: tilt each one a little.
    let lean=vec3f(noise(p.xy*2.3+p.z),noise(p.yz*2.1+p.x),noise(p.zx*2.7+p.y))-0.5;
    let bent=normalize(n+lean*0.028);
    let reflected=mirrored(p+n*0.012,reflect(view,bent),&seed);
    // Both faces of the sheet reflect.
    let fresnel=0.08+0.92*pow(1.-clamp(dot(-view,bent),0.,1.),5.);
    // Warm panes have a lit room behind them, unless the eye is indoors itself.
    var cover=0.12;
    var through=albedo*grime*0.12;
    if(v.tint.r>v.tint.b*1.08){
        // Open sky on this side of the pane: the eye is looking in from outside.
        var open=1.;
        let coord=grid(p+n*0.7);
        if(inGrid(coord)){open=textureSampleLevel(probes,linearClamp,coord,0.).g;}
        let outside=smoothstep(0.12,0.4,open)*smoothstep(1.2,3.5,distance(p,f.eye.xyz));
        cover=mix(0.12,0.94,outside);
        through=mix(through,roomBehind(p,view,n)*cover,outside);
    }
    let alpha=clamp(fresnel+(1.-fresnel)*cover,0.02,1.);
    return vec4f((reflected*fresnel+through*(1.-fresnel))/alpha,alpha);
}
`;

// Glass in the hand, such as the lens of a sight: unlit, over the lit picture.
export const lensEntry = /* wgsl */ `
struct Lens { @location(0) colour: vec4f, @builtin(frag_depth) z: f32 }
@fragment fn lens(v: Varying) -> Lens {
    return Lens(vec4f(v.tint.rgb+objects[v.index].emission.rgb,v.tint.a),0.5+0.5*surfaceDepth(v));
}
`;
