import * as T from 'three';
import { roofFinish } from './landscape.js';
const vertex = `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const shared = `
 varying vec2 v;
 uniform vec2 texel,tanF;
 uniform mat3 toWorld;
 uniform vec3 eye,haze,dir;
 uniform highp sampler3D field, bounce;
 uniform sampler2D col,zmap,mask,indirect;
 vec2 projectView(vec3 p){return .5-.5*p.xy/(p.z*tanF);}
 vec3 grid(vec3 pos){return pos.xzy/vec3(128.,85.3333,22.)+vec3(.5,.5,0.);}
 // Filter premultiplied samples first, then recover linear HDR energy.
 // Alpha accumulates from front to back so a nearer wall blocks the next.
 vec4 radiance(vec3 pos,float lod){
    vec3 uv=grid(pos);
    if(any(greaterThan(abs(uv-.5),vec3(.5))))return vec4(0.);
    vec4 hit=textureLod(bounce,uv,lod);
    return vec4(hit.rgb*hit.rgb*(2.25/max(.06,hit.a)),hit.a);
 }
 uniform float night,humidity;
 float zAt(vec2 uv){return 10./(250.-texture2D(zmap,uv).r*249.96);}
 vec3 unproject(vec2 uv,float z){return vec3((uv*2.-1.)*tanF,-1.)*z;}
 float hash(vec2 p){return fract(52.982*.999*fract(dot(p,vec2(.06711056,.00583715))));}
`;
const shadows =
    shared +
    `
 layout(location=1) out vec4 lighting;
 vec4 diffuseCone(vec3 start,vec3 axis){
    vec4 sum=radiance(start+axis*.56,0.);
    sum+=(1.-sum.a)*radiance(start+axis*1.35,.46);
    sum+=(1.-sum.a)*radiance(start+axis*2.7,1.35);
    sum+=(1.-sum.a)*radiance(start+axis*5.2,2.25);
    return sum;
 }
 // Three widening cones in a stable world-space frame cover the hemisphere.
 vec4 gather(vec3 point,vec3 normal){
    vec3 up=abs(normal.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.);
    vec3 x=normalize(cross(normal,up)),y=cross(normal,x);
    vec3 base=point+normal*.29;
    vec3 d=normal*.68;
    vec4 light=diffuseCone(base,d+x*.733);
    light+=diffuseCone(base,d-x*.3665+y*.635);
    light+=diffuseCone(base,d-x*.3665-y*.635);
    return light*(1./3.);
 }
 // Close the gap between small moving objects and the sun shadow map.
 float contact(vec3 p,vec3 n,float jitter){
    vec3 direction=dir*toWorld;
    float facing=dot(direction,n);
    if(facing<=.06)return 0.;
    vec3 origin=p+n*(.012-.001*p.z);
    for(int i=1;i<=7;i++){
        float f=(float(i)-.6*jitter)/7.;
        vec3 q=origin+direction*(.027+.94*f*f);
        if(q.z>=-.05)break;
        vec2 uv=projectView(q);
        if(any(greaterThan(abs(uv-.5),vec2(.5))))break;
        float gap=-q.z-zAt(uv);
        if(gap>.011-.001*p.z && gap<.074+.15*f)
            return smoothstep(.06,.43,facing)*(1.-f*f);
    }
    return 0.;
 }
 void main(){
    float z=zAt(v);
    lighting=vec4(0.);
    vec3 p=unproject(v,z);
    float jitter=hash(gl_FragCoord.xy);
    float ao=0.;
    if(z<49.){
       vec2 ex=vec2(texel.x,0.),ey=vec2(0.,texel.y);
       vec3 l=p-unproject(v-ex,zAt(v-ex)),r=unproject(v+ex,zAt(v+ex))-p;
       vec3 b=p-unproject(v-ey,zAt(v-ey)),t=unproject(v+ey,zAt(v+ey))-p;
       vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(b.z)<abs(t.z)?b:t));
       vec3 point=eye+toWorld*p;
       vec3 wn=toWorld*n;
       vec4 bounceLight=point.y<-.01?vec4(0.):gather(point,wn);
       vec3 local=vec3(0.);
       float phase=6.283*jitter;
       vec2 axis=vec2(cos(phase),sin(phase));
       for(int i=0;i<20;i++){
          float f=(float(i)+.52)/20.;
          vec2 off=axis*(.051+f*f*1.57)/max(.55,z)/tanF*.5;
          axis=mat2(-.73737,.67549,-.67549,-.73737)*axis;
          vec3 q=unproject(v+off,zAt(v+off))-p;
          float d=max(.001,length(q));
          float weight=max(0.,dot(n,q)/d-.075)*smoothstep(.007,.067,d)*(1.-smoothstep(.27,1.85,d));
          ao+=weight;
          // Dynamic light from nearby bright surfaces follows the current frame.
          if(i%3==0) local+=weight*min(textureLod(col,v+off,1.65).rgb,vec3(2.4));
       }
       float fade=1.-smoothstep(27.,49.,z);
       ao=(ao*.05+.104*bounceLight.a)*fade;
       lighting=vec4(bounceLight.rgb*1.04+local*.147,contact(p,n,jitter))*fade;
    }
    vec3 ray=toWorld*p;
    float dist=min(length(ray),48.);
    vec3 stepRay=normalize(ray)*(dist/12.);
    vec3 pos=eye+stepRay*(.23+.6*jitter);
    float scatter=0.;
    float mist=0.;
    for(int i=0;i<12;i++){
       vec3 tc=grid(pos);
       float sun=pos.y<0.?0.:texture(field,tc).r;
       scatter+=sun*exp(-.108*max(0.,pos.y));
       // Soft light pools around emissive surfaces within the clear segment.
       if(i%2==0&&pos.y>=0.){
          vec3 warm=textureLod(bounce,tc,1.56).rgb;
          mist+=max(0.,warm.r-.12)*max(0.,warm.r-warm.b-.045);
       }
       pos+=stepRay;
    }
    gl_FragColor=vec4(ao,scatter*dist*(1./576.),z,mist*dist*.035);
 }
`;
const grade =
    shared +
    `
 vec3 pyramid(vec2 uv,float lod){ return textureLod(col,uv,lod).rgb;}
 uniform float wet,wind,quay,tide;
 uniform vec4 shade,light;
 uniform sampler2D coverMap;
 float puddle(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
 }
 // Continue past a screen edge with a rough world-space reflection.
 // The footprint grows with distance, then blends into the open sky.
 vec3 reflectedWorld(vec3 start,vec3 axis){
    vec4 sum=vec4(0.);
    for(int i=0;i<14;i++){
       float stepIndex=float(i);
       float dist=.42+stepIndex*(.47+.112*stepIndex);
       vec3 q=start+axis*dist;
       if(q.y>=22.)break;
       sum+=(1.-sum.a)*radiance(q,clamp(log2(.74+.17*dist),0.,2.55));
       if(sum.a>.96)break;
    }
    float disc=pow(max(0.,dot(axis,dir)),96.);
    vec3 sky=haze*(.32+.54*max(axis.y,0.)+disc*2.8)*(1.-night*.76);
    return sum.rgb+sky*(1.-sum.a);
 }
 vec3 pavement(vec3 base,vec3 p,vec3 ray){
    vec3 surface=eye+toWorld*p;
    bool water=surface.z>=quay&&abs(surface.y-tide)<.035;
    float plane=min(abs(surface.y-.006),abs(surface.y-${roofFinish.toFixed(3)}));
    bool crater=surface.y<-.012&&surface.y>=-.28;
    if((!water&&((plane>.019&&!crater)||wet==0.))||ray.y>-.044)return base;
    float packedGround=floor(texture(coverMap,surface.xz/vec2(120.,80.)+.5).a*255.+.5);
    if(!water && floor(packedGround*.25)*.4>surface.y+.24)return base;
    float soil=surface.y<.021?mod(packedGround,4.):0.;
    vec2 tile=floor(surface.xz*15.)/15.;
    float pool=.6*puddle(tile*.57)+.27*puddle(tile*1.72)+.13*hash(tile*15.);
    if(!water&&(soil>0.||crater)){
        bool clay=soil==1.||crater;
        float film=wet*(.45+.35*pool+.2*hash(tile*15.));
        float grazing=pow(1.-min(1.,-ray.y),2.);
        vec3 tint=clay?vec3(.59,.57,.62):vec3(.72,.76,.71);
        return base*mix(vec3(1.),tint,film)+vec3(.046,.041,.035)*film*grazing*(clay?1.:.38);
    }
    float coat=water?1.:wet*smoothstep(.53-.285*wet,.68-.1*wet,pool);
    if(coat<.014)return base;
    base*=1.-.23*coat;
    // Small expanding rings break up the reflection while it rains.
    vec2 slope=(vec2(hash(tile*13.),hash(tile*7.))-.5)*.021;
    if(water){
        vec2 wave=tile*vec2(.73,3.8);
        float crest=puddle(wave+vec2(wind*.67,-wind*.79));
        float swell=puddle(wave*1.52-vec2(wind*.53,wind*.38));
        slope+=vec2(crest-.5,swell-.5)*vec2(.071,.119);
        base=base*(.79+.41*crest)+haze*(.026+.13*crest*swell);
    }else if(wet>.95&&wind>0.&&coat>.65&&length(p)<15.){
        vec2 cell=surface.xz*1.85;
        float seed=hash(floor(cell));
        vec2 d=fract(cell)-.5+.28*(vec2(seed,fract(7.*seed))-.5);
        float age=fract(wind*1.28+seed*3.);
        float r=length(d),x=(r-age*.29)*24.;
        float ring=sin(2.8*x)*exp(-x*x)*smoothstep(0.,.12,age)*(1.-age);
        float fade=smoothstep(.65,.95,coat)*(1.-smoothstep(6.,15.,length(p)));
        vec2 ripple=d*(.18*ring*fade/max(r,.001));
        slope+=ripple;
        base+=haze*(.44*max(0.,dot(-ray.xz,ripple)));
    }
    vec3 reflected=reflect(ray,normalize(vec3(slope.x,1.,slope.y)));
    vec3 dirView=reflected*toWorld;
    float fresnel=water?.43+.28*pow(max(0.,1.+ray.y),3.):.21+.43*pow(max(0.,1.+ray.y),3.);
    vec3 screen=vec3(0.);
    float confidence=0.;
    float low=0.;
    for(int i=1;i<=18;i++){
        float f=float(i)/18.;
        float high=.08+f*f*28.;
        vec3 q=p+dirView*high;
        if(q.z>-.06)break;
        vec2 uv=projectView(q);
        if(any(greaterThan(abs(uv-.5),vec2(.5))))break;
        if(high*reflected.y>.044&&-q.z>zAt(uv)){
            for(int j=0;j<5;j++){
                float mid=(low+high)*.5;
                vec3 m=p+dirView*mid;
                if(-m.z>zAt(projectView(m)))high=mid;
                else low=mid;
            }
            q=p+dirView*high;
            uv=projectView(q);
            float gap=-q.z-zAt(uv);
            float fade=(1.-smoothstep(.15,.83,gap))*(1.-smoothstep(.415,.5,max(abs(uv.x-.5),abs(uv.y-.5))));
            screen=min(pyramid(uv,1.08+(1.-pool)*1.62+high*.035),vec3(3.35));
            confidence=fade;
            break;
        }
        low=high;
    }
    if(confidence<.995){
        float lift=surface.y>10.?.38:.065;
        vec3 world=reflectedWorld(surface+vec3(0.,lift,0.),reflected);
        screen=mix(world,screen,confidence);
    }
    return mix(base,screen,coat*fresnel);
 }
 vec3 film(vec3 x){return clamp(x*(2.43*x+.057)/(x*(2.27*x+.57)+.162),0.,1.);}
 vec3 highlight(vec3 x){return max(vec3(0.),x-.71)*smoothstep(.68,1.54,max(x.r,max(x.g,x.b)));}
 void main(){
    vec4 scene=texture2D(col,v);
    vec3 c=scene.rgb;
    float clarity=scene.a;
    float z=zAt(v);
    float s=0.,occ=0.,rays=0.,mist=0.;
    vec4 around=vec4(0.);
    vec2 delta=texel*1.85;
    for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
        vec2 uv=v+delta*vec2(float(i),float(j));
        vec4 a=texture2D(mask,uv);
        float w=exp2(-abs(z-a.z)/(.036+.011*z))*(i==0&&j==0?2.:1.);
        occ+=w*a.x;rays+=w*a.y;s+=w;
        around+=w*texture2D(indirect,uv);
        mist+=w*a.w;
    }
    occ/=max(.001,s);rays/=max(.001,s);
    around/=max(.001,s);
    float response=clarity*(1.-smoothstep(.38,1.42,max(c.r,max(c.g,c.b))));
    c*=1.-response*around.a*mix(.32,.12,night);
    c+=response*around.rgb*min(vec3(.74),sqrt(max(c,vec3(0.)))+.065);
    float ao=clamp(1.-2.32*occ*clarity,.31,1.);
    c*=mix(ao,1.,smoothstep(.38,1.2,dot(c,vec3(.25,.65,.1)))*.72);
    vec3 ray=normalize(toWorld*unproject(v,1.));
    if(clarity>.005&&(wet>0.||quay<100.)&&z<32.)
        c=mix(c,pavement(c,unproject(v,z),ray),clarity);
    c+=vec3(1.,.51,.21)*clarity*min(.13,mist/max(.001,s));
    float glow=pow(max(0.,dot(ray,dir)),5.);
    c+=rays*clarity*haze*humidity*(.245+glow*1.55)*(1.-night*.75);
    vec3 bloom=vec3(0.);
    // Interleave the three filtered rings while preserving total glow.
    for(int i=0;i<5;i++){
        float a=float(i)*1.256637;
        vec2 d=vec2(cos(a),sin(a));
        bloom+=highlight(pyramid(v+texel*d*3.4,2.4))*.36;
        bloom+=highlight(pyramid(v-texel*d*11.,3.8))*.51;
        bloom+=highlight(pyramid(v+texel*vec2(-d.y,d.x)*34.,5.2))*.67;
    }
    c+=bloom*.0784;
    float rim=dot(v-.5,v-.5);
    c*=mix(.91,1.07,night)*max(.61,1.046-.61*rim);
    c=film(max(vec3(0.),c-.0022));
    // The print of the WebGPU path: saturation, a soft S, tinted shades and lights.
    c+=vec3(.004,.0065,.011)*max(0.,1.-3.*dot(c,vec3(.24,.68,.08)));
    c=pow(c,vec3(.43));
    float lum=dot(c,vec3(.24,.68,.08));
    c=max(vec3(0.),mix(vec3(lum),c,light.w));
    c=mix(c,c*c*(3.-2.*c),shade.w);
    c*=mix(shade.rgb,light.rgb,smoothstep(.08,.8,lum));
    c=pow(c,vec3(2.2));
    c+=(hash(gl_FragCoord.xy)-.5)*.004;
    gl_FragColor=vec4(max(c,vec3(0.)),1.);
    #include <colorspace_fragment>
 }
`;
// A CPU renderer can expose the same extensions as a GPU yet take seconds
// to draw a menu frame. Limit its initial resolution in Automatic only.
export function softwareRenderer(renderer) {
    const gl = renderer.getContext();
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const name = gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
    return /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render driver|\bwarp\b/i.test(name);
}

// The volume needs a 384-texel 3D axis. Bloom reads mip levels of an HDR
// colour target. Check those independent capabilities before allocating either.
export function supportsUltra(renderer) {
    const gl = renderer.getContext();
    return (
        renderer.extensions.has('EXT_color_buffer_float') &&
        gl.getParameter(gl.MAX_3D_TEXTURE_SIZE) >= 384 &&
        renderer.capabilities.maxTextureSize >= 3072
    );
}
export function lens(renderer) {
    const type = T.HalfFloatType;
    const gl = renderer.getContext();
    const samples = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
    const main = new T.WebGLRenderTarget(1, 1, {
        type,
        samples: samples?.some((n) => n >= 2) ? 2 : 0,
        depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    });
    main.texture.generateMipmaps = true;
    main.texture.minFilter = T.LinearMipmapLinearFilter;
    const mask = new T.WebGLRenderTarget(1, 1, { type, count: 2, depthBuffer: false });
    const uniforms = {
        field: { value: null },
        bounce: { value: null },
        texel: { value: new T.Vector2() },
        tanF: { value: new T.Vector2() },
        toWorld: { value: new T.Matrix3() },
        dir: { value: new T.Vector3() },
        eye: { value: new T.Vector3() },
        night: { value: 0 },
        haze: { value: new T.Color() },
        humidity: { value: 0 },
        coverMap: { value: null },
        shade: { value: new T.Vector4(1, 1, 1, 0) },
        light: { value: new T.Vector4(1, 1, 1, 1.065) },
        wet: { value: 0 },
        quay: { value: 1000 },
        tide: { value: 0 },
        wind: { value: 0 },
        col: { value: main.texture },
        zmap: { value: main.depthTexture },
        mask: { value: mask.texture },
        indirect: { value: mask.textures[1] },
    };
    const quad = new T.PlaneGeometry(2, 2);
    const cam = new T.Camera();
    const pass = (frag) =>
        new T.ShaderMaterial({
            depthWrite: false,
            depthTest: false,
            uniforms,
            vertexShader: vertex,
            fragmentShader: frag,
        });
    const shadowPass = pass(shadows),
        colourPass = pass(grade);
    const plane = new T.Mesh(quad, shadowPass);
    plane.frustumCulled = false;
    const draw = (scene, camera, output = null) => {
        const { width: w, height: h } = renderer.domElement;
        if (main.width !== w || main.height !== h) {
            main.setSize(w, h);
            mask.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
        }
        uniforms.texel.value.set(1 / w, 1 / h);
        const y = 1 / camera.projectionMatrix.elements[5];
        uniforms.tanF.value.set(y * camera.aspect, y);
        uniforms.eye.value.copy(camera.position);
        renderer.setRenderTarget(main);
        renderer.clear();
        renderer.render(scene, camera);
        uniforms.toWorld.value.setFromMatrix4(camera.matrixWorld);
        renderer.setRenderTarget(mask);
        plane.material = shadowPass;
        renderer.render(plane, cam);
        renderer.setRenderTarget(output);
        renderer.clear();
        plane.material = colourPass;
        renderer.render(plane, cam);
    };
    return {
        draw,
        uniforms,
        dispose() {
            main.dispose();
            mask.dispose();
            quad.dispose();
            shadowPass.dispose();
            colourPass.dispose();
            uniforms.field.value?.dispose();
            uniforms.bounce.value?.dispose();
        },
    };
}
