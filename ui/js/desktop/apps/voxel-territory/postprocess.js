import * as T from 'three';
const vertex = `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const shared = `
 varying vec2 v;
 uniform vec2 texel,tanF;
 uniform mat3 toWorld;
 uniform vec3 eye,haze,dir;
 uniform highp sampler3D field;
 uniform sampler2D col,zmap,mask;
 uniform float night,humidity;
 float zAt(vec2 uv){return 10./(250.-texture2D(zmap,uv).r*249.96);}
 vec3 unproject(vec2 uv,float z){return vec3((uv*2.-1.)*tanF,-1.)*z;}
 float hash(vec2 p){return fract(52.982*.999*fract(dot(p,vec2(.06711056,.00583715))));}
`;
const shadows =
    shared +
    `
 void main(){
    float z=zAt(v);
    vec3 p=unproject(v,z);
    float jitter=hash(gl_FragCoord.xy);
    float ao=0.;
    if(z<49.){
       vec2 ex=vec2(texel.x,0.),ey=vec2(0.,texel.y);
       vec3 l=p-unproject(v-ex,zAt(v-ex)),r=unproject(v+ex,zAt(v+ex))-p;
       vec3 b=p-unproject(v-ey,zAt(v-ey)),t=unproject(v+ey,zAt(v+ey))-p;
       vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(b.z)<abs(t.z)?b:t));
       float phase=6.283*jitter;
       vec2 axis=vec2(cos(phase),sin(phase));
       for(int i=0;i<20;i++){
          float f=(float(i)+.52)/20.;
          vec2 off=axis*(.051+f*f*1.57)/max(.55,z)/tanF*.5;
          axis=mat2(-.73737,.67549,-.67549,-.73737)*axis;
          vec3 q=unproject(v+off,zAt(v+off))-p;
          float d=max(.001,length(q));
          ao+=max(0.,dot(n,q)/d-.075)*smoothstep(.007,.067,d)*(1.-smoothstep(.27,1.85,d));
       }
       ao*=.05*(1.-smoothstep(27.,49.,z));
    }
    vec3 ray=toWorld*p;
    float dist=min(length(ray),48.);
    vec3 stepRay=normalize(ray)*(dist/12.);
    vec3 pos=eye+stepRay*(.23+.6*jitter);
    float scatter=0.;
    for(int i=0;i<12;i++){
       vec3 tc=pos.xzy/vec3(128.,85.3333,22.)+vec3(.5,.5,0.);
       float sun=texture(field,tc).r;
       scatter+=sun*exp(-.108*max(0.,pos.y));
       pos+=stepRay;
    }
    gl_FragColor=vec4(ao,scatter*dist*(1./576.),z,1.);
 }
`;
const grade =
    shared +
    `
 vec3 pyramid(vec2 uv,float lod){ return textureLod(col,uv,lod).rgb;}
 vec3 film(vec3 x){return clamp(x*(2.43*x+.057)/(x*(2.27*x+.57)+.162),0.,1.);}
 vec3 highlight(vec3 x){return max(vec3(0.),x-.71)*smoothstep(.68,1.54,max(x.r,max(x.g,x.b)));}
 void main(){
    vec3 c=texture2D(col,v).rgb;
    float z=zAt(v);
    float s=0.,occ=0.,rays=0.;
    vec2 delta=texel*1.85;
    for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
        vec3 a=texture2D(mask,v+delta*vec2(float(i),float(j))).rgb;
        float w=exp2(-abs(z-a.z)/(.036+.011*z))*(i==0&&j==0?2.:1.);
        occ+=w*a.x;rays+=w*a.y;s+=w;
    }
    occ/=max(.001,s);rays/=max(.001,s);
    float ao=clamp(1.-2.32*occ,.31,1.);
    c*=mix(ao,1.,smoothstep(.38,1.2,dot(c,vec3(.25,.65,.1)))*.72);
    vec3 ray=normalize(toWorld*unproject(v,1.));
    float glow=pow(max(0.,dot(ray,dir)),5.);
    c+=rays*haze*humidity*(.29+glow*1.1)*(1.-night*.75);
    vec3 bloom=vec3(0.);
    for(int i=0;i<7;i++){
        float a=float(i)*.8976;
        vec2 uv=texel*vec2(cos(a),sin(a));
        bloom+=highlight(pyramid(v+uv*3.4,2.4))*.36;
        bloom+=highlight(pyramid(v+uv*11.,3.8))*.51;
        bloom+=highlight(pyramid(v+uv*34.,5.2))*.67;
    }
    c+=bloom*.056;
    float rim=dot(v-.5,v-.5);
    c*=mix(.91,1.07,night)*max(.61,1.046-.61*rim);
    c=film(max(vec3(0.),c-.0022));
    float lum=dot(c,vec3(.24,.68,.08));
    c=mix(vec3(lum),c,1.046);
    c+=vec3(.004,.0065,.011)*max(0.,1.-lum*3.);
    c+=(hash(gl_FragCoord.xy)-.5)*.004;
    gl_FragColor=vec4(max(c,vec3(0.)),1.);
    #include <colorspace_fragment>
 }
`;
// A CPU renderer can expose the same extensions as a GPU yet take seconds
// to draw a menu frame. Only use this hint for the initial automatic level.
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
    const mask = new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
    const uniforms = {
        field: { value: null },
        texel: { value: new T.Vector2() },
        tanF: { value: new T.Vector2() },
        toWorld: { value: new T.Matrix3() },
        dir: { value: new T.Vector3() },
        eye: { value: new T.Vector3() },
        night: { value: 0 },
        haze: { value: new T.Color() },
        humidity: { value: 0 },
        col: { value: main.texture },
        zmap: { value: main.depthTexture },
        mask: { value: mask.texture },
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
    const draw = (scene, camera) => {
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
        renderer.setRenderTarget(null);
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
        },
    };
}
