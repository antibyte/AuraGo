// The proxy only bounds the camera rays. Render back to front in depth-tested
// intervals so solid cover still cuts the flame on WebGL without a depth texture.
export const jetBase = 0.088;
export const jetSlope = 0.194;

export const jetVertex = /* glsl */ `
    varying vec3 eye, exitPoint;
    flat varying vec2 projection, state;
    flat varying float span, layer;
    void main() {
        vec3 axis = instanceMatrix[2].xyz;
        span = length(axis);
        mat3 basis = mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, axis / span);
        vec3 origin = instanceMatrix[3].xyz;
        eye = transpose(basis) * (cameraPosition-origin);
        float z = (position.z + 1.) * .5 * span;
        exitPoint = vec3(position.xy * (${jetBase} + z * ${jetSlope}), z);
        projection = vec2(projectionMatrix[2].z, projectionMatrix[3].z);
        state = instanceColor.rg;
        layer = float(gl_InstanceID % INTERVALS);
        gl_Position = projectionMatrix * viewMatrix * vec4(origin + basis * exitPoint, 1.);
    }
`;

export const jetFragment = /* glsl */ `
    uniform highp sampler3D field;
    uniform vec3 haze;
    uniform float fogDensity;
    varying vec3 eye, exitPoint;
    flat varying vec2 projection, state;
    flat varying float span, layer;

    // Distance along the nozzle is the advection axis. Stretch the eddies
    // downstream, then lift their cool edges as the fuel loses momentum.
    vec4 jetSample(vec3 p) {
        float z = p.z, t = state.x;
        float u = z/span;
        float splash = state.y*smoothstep(.64,1.,u);
        float r = (.045 + .088*z)*(1.+.21*splash);
        vec2 crossSection = (p.xy - vec2(0., .007*z*z)) / r;
        vec3 q = vec3(crossSection*.27, .235*z-1.98*t);
        q.y -= .23*t;
        q.z += .06*crossSection.y;
        float swirl = texture(field,q).r;
        float eddy = texture(field,q.zxy*1.93 + .86*swirl + vec3(.32*t,1.6,.4)).r;
        float fine = texture(field,q.yzx*4.86 + .58*eddy + vec3(.21,-.37*t,1.3)).r;
        float folds = (swirl-.5)*1.65 + (eddy-.5)*1.24 + (fine-.5)*.61;
        vec2 offset = (vec2(swirl,eddy)-.5) * (.24+2.46*u);
        float radius = length(crossSection-offset-vec2(0.,u*u*(.13+1.24*swirl)));
        float tip = smoothstep(.62,1.,u);
        float breakup = .38+.94*smoothstep(0.,1.95,z);
        float pockets = .24*smoothstep(.15,.55,u) + tip*(1.04-.94*state.y);
        float fuel = 1.-radius + folds*breakup - pockets;
        float tipEdge = smoothstep(.83+.10*(eddy-.5),1.,u);
        float wall = max(abs(p.x),abs(p.y)) / (${jetBase}+${jetSlope}*z);
        float density = smoothstep(-.13,.37,fuel) * (1.-tipEdge) * (1.-smoothstep(.83,1.,wall));
        float heat = clamp(.12+.77*fuel+.57*(fine-.5)-.26*u,.0,1.);
        vec3 flame = mix(vec3(1.04,.064,.005),vec3(4.72,.52,.014),smoothstep(.03,.56,heat));
        flame = mix(flame,vec3(8.7,4.34,1.31),smoothstep(.54,.98,heat));
        #ifndef HDR
            flame = mix(vec3(.86,.042,.002),vec3(1.42,.51,.01),smoothstep(.01,.53,heat));
            flame = mix(flame,vec3(1.62,1.27,.64),smoothstep(.47,1.,heat));
        #endif
        float soot = smoothstep(.33,.9,u)*smoothstep(.0,.65,.56-heat+.4*crossSection.y);
        flame = mix(flame,vec3(.055,.041,.035),soot);
        return vec4(flame, density*(1.75+2.95*heat)/r);
    }
    void main() {
        vec3 ray = normalize(exitPoint-eye);
        // Entry through any of the four sloped sides or either end cap.
        float radius = ${jetBase} + ${jetSlope}*eye.z;
        vec3 slope = vec3(vec2(${jetSlope}*ray.z),0.);
        vec3 lo = (-vec3(radius,radius,0.)-eye) / max(vec3(.000001),ray+slope);
        vec3 hi = (eye-vec3(radius,radius,span)) / max(vec3(.000001),slope-ray);
        vec3 enter = max(lo,hi);
        float front = max(.032,max(enter.x,max(enter.y,enter.z)));
        float back = length(exitPoint-eye);
        if (front>=back) discard;
        float stepSize = (back-front) / float(INTERVALS);
        float start = back-(layer+1.)*stepSize;
        float ds = stepSize / float(SAMPLES);
        // Inside a jet, leave a translucent amber veil near the eye instead
        // of integrating a whole screen of white-hot fuel up to the lens.
        float clearance = smoothstep(.035,.76,front);
        vec3 exposure = mix(vec3(.29,.094,.035),vec3(1.),clearance);
        float path = ds * mix(.052,1.,clearance);
        vec3 colour = vec3(0.);
        float trans = 1.;
        // Stable sub-step jitter breaks up bands in thin, oblique wisps.
        float jitter = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        for(int i=0; i<SAMPLES; i++){
            vec4 value = jetSample(eye + ray*(start+(float(i)+.27+.46*jitter)*ds));
            float alpha = 1.-exp(-value.a*path);
            colour += trans*alpha*value.rgb;
            trans *= 1.-alpha;
        }
        if(trans>.998) discard;
        float depth = (start+.5*stepSize)/(back*gl_FragCoord.w);
        gl_FragDepth = .5*(1.-projection.x+projection.y/max(.041,depth));
        float fog = depth*fogDensity;
        gl_FragColor = vec4(mix(haze,exposure*colour/(1.-trans),exp(-fog*fog)),1.-trans);
        #include <colorspace_fragment>
    }
`;

// Native depth clips the entire ray in one pass. Keep the local coordinates,
// downstream flow and heat ramp in sync with the WebGL sample above.
export const jetWGSL = /* wgsl */ `
fn jetFrame(axis:vec3f) -> mat3x3f {
    var right=vec3f(axis.z,0.,-axis.x);
    if(dot(right,right)<1e-8){right=vec3f(1.,0.,0.);}
    right=normalize(right);
    return mat3x3f(right,normalize(cross(axis,right)),normalize(axis));
}
fn jetBounds(c:Cloud,xy:vec2f) -> vec2f {
    let axis=c.params.xyz;
    let basis=jetFrame(axis);
    var lo=vec2f(1.);
    var hi=vec2f(-1.);
    for(var i=0u;i<8u;i++){
        let z=f32(i>>2u);
        let r=${jetBase}+z*length(axis)*${jetSlope};
        let off=corner(i&3u)*r;
        let pos=c.center.xyz+(z-.5)*axis+off.x*basis[0]+off.y*basis[1];
        let h=f.vp*vec4f(pos,1.);
        if(h.w<.001){return xy;}
        lo=min(lo,h.xy/h.w);
        hi=max(hi,h.xy/h.w);
    }
    return clamp(select(lo,hi,xy>vec2f(0.)),vec2f(-1.),vec2f(1.));
}
fn jetSample(p:vec3f,span:f32,t:f32,hit:f32) -> vec4f {
    let z = p.z;
    let u = z/span;
    let splash = hit*smoothstep(.64,1.,u);
    let r = (.045 + .088*z)*(1.+.21*splash);
    let crossSection = (p.xy - vec2f(0., .007*z*z)) / r;
    var q = vec3f(crossSection*.27, .235*z-1.98*t);
    q.y -= .23*t;
    q.z += .06*crossSection.y;
    let swirl = curl(q);
    let eddy = curl(q.zxy*1.93 + .86*swirl + vec3f(.32*t,1.6,.4));
    let fine = curl(q.yzx*4.86 + .58*eddy + vec3f(.21,-.37*t,1.3));
    let folds = (swirl-.5)*1.65 + (eddy-.5)*1.24 + (fine-.5)*.61;
    let offset = (vec2f(swirl,eddy)-.5) * (.24+2.46*u);
    let radius = length(crossSection-offset-vec2f(0.,u*u*(.13+1.24*swirl)));
    let tip = smoothstep(.62,1.,u);
    let breakup = .38+.94*smoothstep(0.,1.95,z);
    let pockets = .24*smoothstep(.15,.55,u) + tip*(1.04-.94*hit);
    let fuel = 1.-radius + folds*breakup - pockets;
    let tipEdge = smoothstep(.83+.10*(eddy-.5),1.,u);
    let wall = max(abs(p.x),abs(p.y)) / (${jetBase}+${jetSlope}*z);
    let density = smoothstep(-.13,.37,fuel) * (1.-tipEdge) * (1.-smoothstep(.83,1.,wall));
    let heat = clamp(.12+.77*fuel+.57*(fine-.5)-.26*u,.0,1.);
    var flame = mix(vec3f(1.04,.064,.005),vec3f(4.72,.52,.014),smoothstep(.03,.56,heat));
    flame = mix(flame,vec3f(8.7,4.34,1.31),smoothstep(.54,.98,heat));
    let soot = smoothstep(.33,.9,u)*smoothstep(.0,.65,.56-heat+.4*crossSection.y);
    flame = mix(flame,vec3f(.055,.041,.035),soot);
    return vec4f(flame,density*(1.75+2.95*heat)/r);
}
fn integrateJet(c:Cloud,ray:vec3f,limit:f32,pixel:vec2f) -> vec4f {
    let axis=c.params.xyz;
    let span=length(axis);
    let frame=transpose(jetFrame(axis));
    let o=frame*(f.eye.xyz-c.center.xyz+0.5*axis);
    let d=frame*ray;
    let r=${jetBase}+${jetSlope}*o.z;
    let slope=vec3f(vec2f(${jetSlope}*d.z),0.);
    // Intersect six half spaces, including parallel rays inside the volume.
    let low=vec3f(r,r,0.)+o;
    let high=vec3f(r,r,span)-o;
    let eps=vec3f(1e-6);
    let enter=max(-low/max(eps,d+slope),-high/max(eps,slope-d));
    let leave=min(select(low/max(eps,-d-slope),vec3f(1e6),d+slope>=vec3f(0.)),
                  select(high/max(eps,d-slope),vec3f(1e6),slope-d>=vec3f(0.)));
    let front=max(.032,max(enter.x,max(enter.y,enter.z)));
    let back=min(limit,min(leave.x,min(leave.y,leave.z)));
    if(back<=front){discard;}
    let steps=select(16,30,f.counts.y>=2.);
    let ds=(back-front)/f32(steps);
    let clearance=smoothstep(.035,.76,front);
    let exposure=mix(vec3f(.29,.094,.035),vec3f(1.),clearance);
    let path=ds*mix(.052,1.,clearance);
    var trans=1.;
    var total=vec3f(0.);
    let jitter=fract(52.982*fract(dot(pixel,vec2f(.06711,.00584))));
    for(var i=0;i<steps;i++){
        let p=o+d*(front+(f32(i)+.27+.46*jitter)*ds);
        let sample=jetSample(p,span,c.params.w,c.extent.w-1.);
        let opacity=1.-exp(-sample.w*path);
        total+=trans*opacity*sample.rgb;
        trans*=1.-opacity;
        if(trans<.005){break;}
    }
    let air=exp(-pow(f.fog.w*front,2.));
    return vec4f(mix(f.fog.rgb*(1.-trans),exposure*total,air),1.-trans);
}
`;
