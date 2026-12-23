import { common } from './gpu-common.js';

// Octahedral mapping of the sky map: the zenith is in the middle.
export const octahedralWGSL = /* wgsl */ `
fn octahedral(d: vec3f) -> vec2f {
    let n=d/max(abs(d.x)+abs(d.y)+abs(d.z),0.0001);
    var p=n.xz;
    if(n.y<0.){p=(1.-abs(n.zx))*select(vec2f(-1),vec2f(1),p>=vec2f(0));}
    return p*0.5+0.5;
}
`;

// skyRadiance() and sunDisc() need only `common` (the frame uniform). Both are
// linear HDR. `fine` adds cloud detail and stars for pixels seen directly.
export const skyWGSL = /* wgsl */ `
fn skyHash(p: vec2i) -> vec2u {
    var v=bitcast<vec2u>(p)*1664525u+1013904223u;
    v.x+=v.y*1664525u; v.y+=v.x*1664525u;
    v^=v>>vec2u(16u);
    v.x+=v.y*1664525u; v.y+=v.x*1664525u;
    return v^(v>>vec2u(16u));
}
fn skyGrad(cell: vec2i, offset: vec2f) -> f32 {
    let h=skyHash(cell);
    return dot(vec2f(h>>vec2u(8u))/8388607.5-1.,offset);
}
// Gradient noise, about -0.7 to 0.7.
fn skyNoise(p: vec2f) -> f32 {
    let a=floor(p); let r=p-a; let i=vec2i(a);
    let u=r*r*r*(r*(r*6.-15.)+10.);
    return mix(mix(skyGrad(i,r),skyGrad(i+vec2i(1,0),r-vec2f(1,0)),u.x),
        mix(skyGrad(i+vec2i(0,1),r-vec2f(0,1)),skyGrad(i+vec2i(1,1),r-1.),u.x),u.y);
}
fn skyFbm(p: vec2f, octaves: i32) -> f32 {
    var q=p; var sum=0.; var amp=0.55;
    for(var i=0;i<octaves;i++){
        sum+=amp*skyNoise(q);
        q=mat2x2f(1.63,1.21,-1.21,1.63)*q+vec2f(3.7,1.9);
        amp*=0.52;
    }
    return sum;
}

// Cumulus amount, cirrus amount, overcast, horizon haze.
fn skyWeather() -> vec4f {
    switch u32(f.weather.w+0.5) {
        case 0u: {return vec4f(0.42,0.55,0.,0.45);}
        case 1u: {return vec4f(0.22,0.55,0.,1.);}
        case 2u: {return vec4f(0.56,0.8,0.,0.6);}
        case 3u: {return vec4f(1.,0.,1.,0.85);}
        case 4u: {return vec4f(0.54,0.4,0.,0.8);}
        case 5u: {return vec4f(0.5,0.7,0.,0.65);}
        default: {return vec4f(0.45,0.9,0.,0.5);}
    }
}

// Clear air without clouds: gradient, warm horizon towards the sun, aureole.
fn skyClear(d: vec3f) -> vec3f {
    let w=skyWeather();
    let night=f.sky.w;
    let y=max(d.y,0.);
    let mu=max(dot(d,f.sun.xyz),0.);
    let along=dot(normalize(d.xz+vec2f(0.00001,0)),normalize(f.sun.xz+vec2f(0.00001,0)))*0.5+0.5;
    let low=exp(-y*3.4);
    var zenith=f.sky.rgb*mix(0.92,1.25,night);
    // Clear air is bluer overhead than the map colour: shade then receives a
    // cool fill that stands against the warm sunlight.
    let lum=dot(f.sky.rgb,vec3f(0.2126,0.7152,0.0722));
    zenith=mix(zenith,lum*vec3f(0.55,0.9,1.85),(1.-w.z)*(1.-night)*0.6);
    var horizon=f.fog.rgb;
    if(night>0.5){
        horizon=mix(f.sky.rgb,f.fog.rgb,0.62)*0.52;
    }else{
        // The side away from the sun is cooler and dimmer.
        let cool=mix(f.fog.rgb,zenith*1.7+f.fog.rgb*0.1,0.62)*0.88;
        horizon=mix(cool,f.fog.rgb*(1.02+0.28*f.sunTint.rgb),along*along);
        horizon=mix(horizon,f.fog.rgb,w.z);
    }
    var c=mix(zenith,horizon,clamp(exp(-y*mix(mix(7.5,5.,w.w),3.,w.z))+0.05*low,0.,1.));
    // Forward scattering thickens near the horizon.
    let sunny=(1.-w.z)*mix(1.,0.1,night);
    c+=f.sunTint.rgb*f.fog.rgb*sunny*exp(-y*8.)*(0.12+0.5*pow(along,3.))*(0.4+w.w);
    // Aureole: smooth lobes with long tails, so that the glow fades without a rim.
    // Rounding can push the product past one, and pow() of that is not a number.
    let x=max(1.-dot(d,f.sun.xyz),0.);
    c+=f.sunTint.rgb*sunny*(0.04*pow(mu,3.)+0.24/(1.+x/0.012)+1.9/(1.+pow(x/0.0007,1.4)))*(0.75+0.5*low);
    // Moon halo.
    c+=night*(1.-w.z)*f.sunTint.rgb*(0.012*pow(mu,12.)+0.055*pow(mu,160.)+0.2*pow(mu,2400.));
    // Fires below the night horizon colour the lowest air.
    if(night>0.5){
        let ember=select(vec3f(0.035,0.014,0.006),vec3f(0.17,0.055,0.018),f.weather.w>2.);
        let town=skyNoise(normalize(d.xz+vec2f(0.00001,0))*2.6+7.3)*0.9+0.62;
        c+=ember*exp(-y*11.)*town;
    }
    return c;
}

// Position on a cloud layer. The offset flattens the layer towards the horizon.
fn skyPlane(d: vec3f, curve: f32) -> vec2f { return d.xz/(max(d.y,0.)+curve); }

// Billows: folded noise gives rounded tops and creases between them.
fn skyCumulusShape(q: vec2f, octaves: i32) -> f32 {
    let warp=vec2f(skyNoise(q*0.8+vec2f(5.2,1.3)),skyNoise(q*0.8+vec2f(1.7,9.2)));
    var p=q*1.3+warp*0.55;
    var sum=0.; var amp=0.62;
    for(var i=0;i<octaves;i++){
        sum+=amp*(abs(skyNoise(p))-0.2);
        p=mat2x2f(1.63,1.21,-1.21,1.63)*p+vec2f(3.7,1.9);
        amp*=0.53;
    }
    // Large clear areas between cloud families.
    return sum*1.05+skyNoise(q*0.55+vec2f(11.,4.))*0.62+skyNoise(q*1.4+vec2f(2.,7.))*0.2;
}
fn skyCumulusDensity(shape: f32, amount: f32) -> f32 {
    let edge=0.44-amount*0.8;
    return smoothstep(edge,edge+0.17,shape);
}
fn skyWind() -> vec2f { return vec2f(0.0042,0.0017)*f.eye.w; }

// Blend all cloud layers over the clear sky. a = how much of the sun is hidden.
fn skyClouds(d: vec3f, clear: vec3f, fine: bool) -> vec4f {
    let w=skyWeather();
    let night=f.sky.w;
    let y=d.y;
    var c=clear;
    var hidden=0.;
    if(y<=-0.01){return vec4f(c,0.);}
    let mu=max(dot(d,f.sun.xyz),0.);
    let towards=normalize(f.sun.xz+vec2f(0.00001,0));
    let air=exp(-max(y,0.)*9.);
    if(w.z>0.5){
        // Closed rain cover: two layers of different speed and scale.
        let p=skyPlane(d,0.16)*1.15+skyWind()*3.;
        let octaves=select(4,6,fine);
        let warp=vec2f(skyFbm(p*0.7,3),skyFbm(p*0.7+vec2f(4.1,7.7),3));
        let heavy=skyFbm(p*0.85+warp*0.62,octaves);
        let scud=skyFbm(p*2.3+warp*0.45+skyWind()*6.+vec2f(8.,3.),octaves-1);
        let thin=skyFbm(p*0.85+warp*0.62+towards*0.16,4);
        var tone=0.78+heavy*0.95+(heavy-thin)*1.35;
        tone*=1.-0.5*smoothstep(0.02,0.42,scud);
        let base=mix(f.sky.rgb,f.fog.rgb,0.62);
        var cover=base*clamp(tone,0.24,1.7);
        // A thin spot lets the hidden sun glow through.
        cover+=f.sunTint.rgb*pow(mu,9.)*0.5*smoothstep(0.1,-0.3,heavy)+f.sunTint.rgb*pow(mu,3.)*0.05;
        cover*=1.+0.22*smoothstep(0.25,0.9,y);
        c=mix(cover,clear*0.94,clamp(air*0.93,0.,1.));
        return vec4f(c,0.93);
    }
    // High cirrus: thin streaks, sheared along the wind.
    if(w.y>0.){
        let p=skyPlane(d,0.2)+skyWind()*0.6;
        let s=mat2x2f(0.8,0.6,-0.6,0.8)*p;
        let warp=skyFbm(s*1.1,3);
        let streak=skyFbm(vec2f(s.x*0.85+warp*0.9,s.y*4.6+warp*2.2),select(3,5,fine));
        let patchy=smoothstep(-0.12,0.42,skyFbm(p*0.62+vec2f(13.,2.),3));
        let fibre=select(0.,skyNoise(vec2f(s.x*4.,s.y*31.+warp*14.)),fine);
        let a=smoothstep(-0.1,0.62,streak+fibre*0.11*(1.-pow(mu,3.)))*patchy*w.y*smoothstep(0.02,0.22,y);
        var tint=f.sunTint.rgb*(0.42+0.95*pow(mu,6.)+0.5*pow(mu,60.))+mix(f.fog.rgb,f.sky.rgb,0.4)*0.55;
        tint=mix(tint,clear*1.35+f.sunTint.rgb*(0.012+0.11*pow(mu,10.)),night);
        c=mix(c,tint,a*0.72);
        hidden=a*0.22;
    }
    // Cumulus with a lit side, darker bases and bright thin rims.
    if(w.x>0.){
        let q=skyPlane(d,0.13)*0.86+skyWind();
        let shape=skyCumulusShape(q,select(4,6,fine));
        let density=skyCumulusDensity(shape,w.x);
        if(density>0.002){
            // Compare equal octave counts, so that the difference is the slope.
            let here=skyCumulusShape(q,3);
            let near=skyCumulusShape(q+towards*0.11,3);
            let far=skyCumulusShape(q+towards*0.32,3);
            let edge=0.44-w.x*0.8;
            let thick=smoothstep(edge+0.01,edge+0.34,shape+skyNoise(q*3.1+vec2f(4.,8.))*0.16);
            // Cloud towards the sun shades this point; the slope models the billows.
            let blocker=smoothstep(edge,edge+0.42,near)*1.15+smoothstep(edge,edge+0.42,far)*0.85;
            var shade=clamp(exp(-blocker*0.9)+(here-near)*1.9+(shape-here)*1.3,0.,1.);
            // Seen from below, the deep parts are the darkest ones.
            shade*=1.-0.64*thick*(1.-0.45*shade);
            // Lumps within the base: each casts its own soft shade sunwards.
            let lump=skyCumulusShape(q*2.6+7.,3)-skyCumulusShape(q*2.6+7.+towards*0.2,3);
            shade=clamp(shade+lump*(0.35+thick)*0.8,0.,1.);
            let sunlit=f.sunTint.rgb*(0.82+0.3*f.fog.rgb)+f.fog.rgb*0.2;
            let under=mix(f.sky.rgb,f.fog.rgb,0.3)*0.56+clear*0.2;
            var body=mix(under,sunlit*0.9,pow(shade,1.5));
            body*=1.-0.1*thick;
            // Thin edges catch the light around the shaded middle.
            let brim=1.-smoothstep(edge+0.03,edge+0.2,shape);
            body=mix(body,sunlit*1.08,brim*(0.25+0.6*pow(mu,3.)));
            // Light scattered forwards through the thin parts.
            body+=f.sunTint.rgb*(pow(mu,7.)*0.9+pow(mu,48.)*2.2)*(1.-thick)*(1.-thick)*density;
            if(night>0.5){
                let lit=(0.012+0.11*pow(mu,5.))*(1.-0.75*thick)+0.045*shade*shade;
                body=clear*(1.1-0.5*thick)+f.sunTint.rgb*lit;
                body+=vec3f(0.022,0.009,0.004)*exp(-max(y,0.)*6.)*(1.-shade)*select(0.3,2.2,f.weather.w>2.);
            }
            body=mix(body,clear,clamp(air*0.82,0.,1.));
            let a=density*smoothstep(0.0,0.1,y)*(0.98-0.35*w.w*air);
            c=mix(c,body,a);
            hidden=max(hidden,a*(0.45+0.55*thick));
        }
    }
    return vec4f(c,hidden);
}

// Stars sit in the cells of a cube around the viewer, one at most per cell
// and far enough from its border. Their light is spread over about one pixel,
// whatever the resolution, so that they neither vanish nor crawl.
fn skyStarLayer(d: vec3f, cells: f32, chance: f32, faint: f32, most: f32, salt: i32) -> vec3f {
    let a=abs(d);
    var face=0; var uv=vec2f(0); var major=a.x;
    if(a.x>=a.y && a.x>=a.z){face=select(1,0,d.x>0.); uv=d.zy/a.x;}
    else if(a.y>=a.z){face=select(3,2,d.y>0.); uv=d.xz/a.y; major=a.y;}
    else{face=select(5,4,d.z>0.); uv=d.xy/a.z; major=a.z;}
    let at=(uv*0.5+0.5)*cells;
    let cell=vec2i(floor(at));
    let h=skyHash(cell+vec2i(face*977+salt,face*131));
    if(f32(h.x>>8u)/16777216.>chance){return vec3f(0);}
    let k=skyHash(vec2i(h));
    let spot=(vec2f(cell)+0.15+0.7*vec2f(vec2u(k.x>>8u,k.y>>8u))/16777216.)/cells*2.-1.;
    var star=vec3f(0);
    if(face<2){star=vec3f(select(-1.,1.,face==0),spot.y,spot.x);}
    else if(face<4){star=vec3f(spot.x,select(-1.,1.,face==2),spot.y);}
    else{star=vec3f(spot,select(-1.,1.,face==4));}
    // Distance in pixels.
    // On screen, so that stars stay round towards the edges of the picture.
    let here=(vec4f(d,0)*f.look).xyz;
    let there=(vec4f(normalize(star),0)*f.look).xyz;
    if(there.z>-0.1){return vec3f(0);}
    let r=length((here.xy/-here.z-there.xy/-there.z)*f.size.zw*f.size.xy)*0.5;
    if(r>2.5){return vec3f(0);}
    // Many faint stars, few bright ones.
    let u=max(f32(h.y>>8u)/16777216.,0.0005);
    let flux=min(faint*pow(u,-0.8),most);
    let warmth=f32((h.y^k.x)&255u)/255.;
    let tint=mix(vec3f(0.76,0.9,1.28),vec3f(1.22,0.96,0.72),warmth);
    return tint*flux*exp(-r*r*1.4);
}
// Gradient noise in space, about -0.7 to 0.7. The night sky is sampled by
// direction, so that nothing stretches towards the horizon or the zenith.
fn skyGrad3(cell: vec3i, offset: vec3f) -> f32 {
    let h=skyHash(vec2i(cell.x+cell.z*7919,cell.y-cell.z*3571));
    let g=vec3f(vec3u(h.x>>8u,h.x>>20u,h.y>>8u)&vec3u(1023u))/511.5-1.;
    return dot(g,offset);
}
fn skyNoise3(p: vec3f) -> f32 {
    let a=floor(p); let r=p-a; let i=vec3i(a);
    let u=r*r*r*(r*(r*6.-15.)+10.);
    return mix(mix(mix(skyGrad3(i,r),skyGrad3(i+vec3i(1,0,0),r-vec3f(1,0,0)),u.x),
        mix(skyGrad3(i+vec3i(0,1,0),r-vec3f(0,1,0)),skyGrad3(i+vec3i(1,1,0),r-vec3f(1,1,0)),u.x),u.y),
        mix(mix(skyGrad3(i+vec3i(0,0,1),r-vec3f(0,0,1)),skyGrad3(i+vec3i(1,0,1),r-vec3f(1,0,1)),u.x),
        mix(skyGrad3(i+vec3i(0,1,1),r-vec3f(0,1,1)),skyGrad3(i+vec3i(1,1,1),r-1.),u.x),u.y),u.z);
}
fn skyFbm3(p: vec3f, octaves: i32) -> f32 {
    var q=p; var sum=0.; var amp=0.6;
    for(var i=0;i<octaves;i++){
        sum+=amp*skyNoise3(q);
        q=mat3x3f(0.,1.6,1.2,-1.6,0.72,-0.96,-1.2,-0.96,1.28)*q+vec3f(3.7,1.9,5.3);
        amp*=0.55;
    }
    return sum;
}
// The band of the Milky Way, tilted across the sky: soft star clouds, a
// bulge towards the centre of the galaxy and dark lanes of dust.
// x = unresolved light, y = share of dense faint stars, z = warmth.
fn skyMilkyWay(d: vec3f) -> vec3f {
    let pole=vec3f(0.5298,0.6623,0.5298);
    let flat=dot(d,pole);
    if(abs(flat)>0.5){return vec3f(0);}
    let core=vec3f(-0.7071,0.,0.7071);
    let bend=skyFbm3(d*3.2+vec3f(17.,3.,9.),3);
    let across=flat+bend*0.075;
    let centre=max(dot(d,core),0.);
    let bulge=centre*centre*centre;
    let wide=0.105+0.075*bulge;
    let band=exp(-across*across/(wide*wide));
    let halo=exp(-across*across/0.07);
    let warp=vec3f(bend,skyNoise3(d*4.1+31.),skyNoise3(d*4.1+57.));
    let clouds=clamp(0.62+skyFbm3(d*7.+warp*0.9,5)*1.55,0.,1.7);
    // Dust: a broken rift along the middle and smaller dark clouds around it.
    let dust=skyFbm3(d*11.+warp*1.35+41.,5);
    let rift=exp(-pow((across+0.11*skyNoise3(d*5.+77.))/(0.026+0.028*bulge),2.));
    let lanes=clamp(rift*smoothstep(-0.28,0.16,dust)+band*smoothstep(0.1,0.42,dust)*0.85,0.,1.);
    let strength=(0.55+0.45*centre+0.9*bulge);
    let glow=(band*clouds*clouds*0.82+halo*0.2)*strength*(1.-0.86*lanes);
    let crowd=band*clamp(clouds,0.,1.4)*(1.-0.8*lanes);
    return vec3f(glow,crowd,bulge*band);
}
fn skyStars(d: vec3f) -> vec3f {
    // Extinction: low stars are dimmer and redder, and the moon drowns them.
    let airmass=1./max(d.y,0.045);
    let through=exp(-vec3f(0.13,0.17,0.25)*(airmass-1.));
    let glare=1.-0.92*smoothstep(0.9,0.999,dot(d,f.sun.xyz));
    let milk=skyMilkyWay(d);
    var sum=skyStarLayer(d,70.,0.17,0.05,3.2,0);
    sum+=skyStarLayer(d,210.,0.04+0.3*milk.y,0.016,0.12,5501)*(0.7+0.5*milk.y);
    if(milk.y>0.02){sum+=skyStarLayer(d,430.,0.5*milk.y,0.0065,0.03,8803);}
    sum+=mix(vec3f(0.6,0.72,1.),vec3f(1.05,0.9,0.72),clamp(milk.z*1.3,0.,1.))*milk.x*0.044;
    return sum*through*glare;
}

fn skyRadiance(d: vec3f, fine: bool) -> vec3f {
    let w=skyWeather();
    let clear=skyClear(d);
    var c=clear;
    let layered=skyClouds(d,clear,fine);
    c=layered.rgb;
    if(fine && f.sky.w>0.5 && d.y>0.){
        c+=skyStars(d)*(1.-clamp(layered.a*1.5,0.,1.))*smoothstep(0.015,0.09,d.y);
    }
    if(d.y<0.){
        // Ground haze, darker further down.
        let ground=skyClear(normalize(vec3f(d.x,0.,d.z)+vec3f(0.00001,0,0)));
        let base=mix(ground,f.fog.rgb*mix(0.3,0.12,f.sky.w),smoothstep(0.02,0.3,-d.y));
        c=mix(c,base*(1.-0.45*smoothstep(0.1,0.9,-d.y)),smoothstep(-0.004,0.035,-d.y));
    }
    return c*f.air.x;
}

// Sun or moon, dimmed by the clouds in front of it. Add to skyRadiance().
fn sunDisc(d: vec3f) -> vec3f {
    let night=f.sky.w>0.5;
    let radius=select(max(0.0105,f.glow.w*0.6),0.017,night);
    let axis=f.sun.xyz;
    let off=d-axis*dot(d,axis);
    let r=length(off)/radius;
    if(dot(d,axis)<0.9 || r>1.08 || d.y<0.){return vec3f(0);}
    let w=skyWeather();
    if(w.z>0.5){return vec3f(0);}
    let cover=skyClouds(d,skyClear(d),false).a;
    let through=pow(1.-clamp(cover,0.,1.),2.);
    let rim=1.-smoothstep(0.93,1.06,r);
    let limb=sqrt(max(0.,1.-r*r*0.92));
    if(!night){return f.sunTint.rgb*rim*(0.45+0.55*limb)*42.*through;}
    let right=normalize(cross(axis,vec3f(0,1,0)));
    let uv=vec2f(dot(off,right),dot(off,cross(right,axis)))/radius;
    // Dark maria and a few bright craters.
    let maria=smoothstep(-0.08,0.26,skyFbm(uv*1.7+vec2f(3.1,8.4),5));
    let grain=skyFbm(uv*7.+vec2f(1.,2.),4);
    let albedo=(1.-0.42*maria)*(1.+0.38*grain);
    return f.sunTint.rgb*rim*(0.55+0.45*limb)*albedo*albedo*1.15*through;
}
`;

const SIZE = 256, MIPS = 5;

const mapShader = common + octahedralWGSL + skyWGSL + /* wgsl */ `
@group(1) @binding(0) var<uniform> quadrant: vec4u;
@group(1) @binding(1) var picture: texture_storage_2d<rgba16float, write>;
@group(1) @binding(2) var source: texture_2d<f32>;

fn direction(uv: vec2f) -> vec3f {
    let p=uv*2.-1.;
    var n=vec3f(p.x,1.-abs(p.x)-abs(p.y),p.y);
    if(n.y<0.){
        let fold=(1.-abs(vec2f(n.z,n.x)))*select(vec2f(-1),vec2f(1),n.xz>=vec2f(0));
        n=vec3f(fold.x,n.y,fold.y);
    }
    return normalize(n);
}
@compute @workgroup_size(8,8) fn paint(@builtin(global_invocation_id) id: vec3u) {
    let size=textureDimensions(picture);
    let at=id.xy+quadrant.xy*(size/2u);
    let d=direction((vec2f(at)+0.5)/vec2f(size));
    textureStore(picture,at,vec4f(skyRadiance(d,false),1));
}
@compute @workgroup_size(8,8) fn shrink(@builtin(global_invocation_id) id: vec3u) {
    let half=textureDimensions(picture)/2u;
    if(any(id.xy>=half)){return;}
    let at=id.xy+quadrant.xy*half;
    let from2=vec2i(at*2u);
    let sum=textureLoad(source,from2,0)+textureLoad(source,from2+vec2i(1,0),0)
        +textureLoad(source,from2+vec2i(0,1),0)+textureLoad(source,from2+vec2i(1,1),0);
    textureStore(picture,at,sum*0.25);
}
`;

// An octahedral map of the sky without sun disc and stars for reflections,
// bounce rays and fog. A quarter is repainted per frame.
export function createSky(device, frameLayout) {
    const { COMPUTE } = GPUShaderStage;
    const texture = device.createTexture({ label: 'Sky map', size: [SIZE, SIZE], format: 'rgba16float',
        mipLevelCount: MIPS, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING });
    const view = texture.createView();
    const sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear' });
    const uniform = { binding: 0, visibility: COMPUTE, buffer: { type: 'uniform' } };
    const write = { binding: 1, visibility: COMPUTE, storageTexture: { format: 'rgba16float', access: 'write-only' } };
    const paintLayout = device.createBindGroupLayout({ entries: [uniform, write] });
    const shrinkLayout = device.createBindGroupLayout({ entries: [uniform, write,
        { binding: 2, visibility: COMPUTE, texture: {} }] });
    const quadrants = [0, 1, 2, 3].map(i => {
        const buffer = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        device.queue.writeBuffer(buffer, 0, new Uint32Array([i & 1, i >> 1, 0, 0]));
        return buffer;
    });
    const level = i => texture.createView({ baseMipLevel: i, mipLevelCount: 1 });
    const groups = quadrants.map(buffer => {
        const resource = { buffer };
        const list = [device.createBindGroup({ layout: paintLayout, entries: [
            { binding: 0, resource }, { binding: 1, resource: level(0) }] })];
        for (let i = 1; i < MIPS; i++) list.push(device.createBindGroup({ layout: shrinkLayout, entries: [
            { binding: 0, resource }, { binding: 1, resource: level(i) }, { binding: 2, resource: level(i - 1) }] }));
        return list;
    });
    const module = device.createShaderModule({ label: 'Sky map', code: mapShader });
    const make = (entryPoint, layout) => device.createComputePipelineAsync({
        layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout, layout] }),
        compute: { module, entryPoint } });
    let paint, shrink, next = 0, painted = false;
    const ready = Promise.all([make('paint', paintLayout), make('shrink', shrinkLayout)])
        .then(([a, b]) => { paint = a; shrink = b; });
    function encode(encoder, frameGroup, full, timestampWrites) {
        if (!paint) return;
        const all = full || !painted;
        const pass = encoder.beginComputePass(timestampWrites ? { timestampWrites } : undefined);
        pass.setBindGroup(0, frameGroup);
        for (let n = 0; n < (all ? 4 : 1); n++) {
            const list = groups[all ? n : next];
            pass.setPipeline(paint);
            pass.setBindGroup(1, list[0]);
            pass.dispatchWorkgroups(SIZE / 16, SIZE / 16);
            pass.setPipeline(shrink);
            for (let i = 1; i < MIPS; i++) {
                const count = Math.ceil((SIZE >> i) / 16);
                pass.setBindGroup(1, list[i]);
                pass.dispatchWorkgroups(count, count);
            }
        }
        pass.end();
        next = (next + 1) % 4;
        painted = true;
    }
    function dispose() {
        texture.destroy();
        for (const buffer of quadrants) buffer.destroy();
    }
    return { ready, encode, view, sampler, dispose };
}
