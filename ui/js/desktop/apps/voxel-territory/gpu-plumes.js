// Shared WebGPU density fields for the classic and ray-traced volume passes.
export const smokeField = /* wgsl */ `
// Use the same rising, sheared eddies for the light volume and the camera.
// The core stays dense while the outside separates into thin filaments.
struct Plume { q: vec3f, large: f32, small: f32 }
fn plume(p:vec3f, seed:vec3f, flow:vec3f) -> Plume {
    let lift=max(0.,p.y+0.35);
    let q=p*vec3f(0.82,0.68,0.82)+seed+flow+vec3f(-0.19,0.,0.084)*lift*lift;
    let large=curl(q);
    let small=curl(q.zxy*1.98+seed.yzx+vec3f(0.73,-0.49,0.33)*(large-0.5));
    return Plume(q,large,small);
}
fn smokeShape(p:vec3f, puff:Plume, erosion:f32) -> f32 {
    let radius=length(p);
    let edge=smoothstep(0.21,0.74,radius);
    // The top drifts downwind and spreads, the stem stays closer to the source.
    let lift=smoothstep(-0.45,0.92,p.y);
    let warp=(vec2f(puff.large,puff.small)-0.5)*lift*edge;
    let axis=p.xz-vec2f(0.29,0.10)*lift-0.83*warp;
    let shape=length(vec3f(axis*(1.17-0.29*lift),p.y*0.93+warp.y*0.81));
    let noise=(puff.large-0.5)*1.58+(puff.small-0.5)*1.16+erosion;
    let mass=smoothstep(-0.18,0.32,0.78-shape+noise*(0.57+0.69*edge));
    let wisps=smoothstep(0.18,0.67,puff.small+erosion);
    return mass*(1.-smoothstep(0.68,1.18,radius))*mix(1.,0.13+0.87*wisps,edge);
}
// A broad downwind roll and a smaller trailing one peel off the rising
// column. Warp them with the same samples as the internal folds.
fn driftingAsh(p:vec3f, large:f32, small:f32, fine:f32) -> f32 {
    let up=smoothstep(-0.54,0.68,p.y);
    let sweep=vec2f(0.45,0.19)*up*up;
    let offset=(vec2f(large,small)-0.5)*(0.18+0.69*up);
    let xz=p.xz-sweep-offset;
    let q=vec3f(xz.x,p.y+(small-0.5)*0.46,xz.y);
    let stem=0.51-length((q+vec3f(0.,0.19,0.))*vec3f(1.,0.67,1.));
    let head=0.53-length(q-vec3f(0.095,0.36,0.08));
    let side=0.39-length(q-vec3f(-0.58,0.16,-0.23));
    let rolls=max(stem,max(head,side));
    let tear=(large-0.5)*1.41+(small-0.5)*1.09+fine*0.71;
    let mass=smoothstep(-0.16,0.2,rolls+tear*(0.68+0.48*up));
    return mass*(1.-smoothstep(0.89,1.18,length(p)));
}
fn drift() -> vec3f { return vec3f(0.047,-0.12,0.036)*f.eye.w; }
`;

export const fireField = /* wgsl */ `
// Long turbulent filaments share one upward flow. Only their cool tips
// feed the dark column, so the outside of a flame cannot hide its core.
struct Flame { mass:f32, heat:f32, soot:f32, q:vec3f, roll:f32, fold:f32 }
fn burning(p:vec3f,seed:vec3f,fuel:f32) -> Flame {
    let h=clamp(0.5+0.5*p.y,0.,1.);
    let axis=p.xz-vec2f(0.26,0.09)*h*h;
    let q=vec3f(axis.x*0.93,p.y*0.51,axis.y*0.93)+seed+vec3f(0.028,-0.68,-0.037)*f.eye.w;
    let roll=curl(q);
    let fold=curl(q.zxy*2.15+vec3f(0.45,-0.58,0.31)*(roll-0.5)+seed.yzx);
    let bend=(vec2f(roll,fold)-0.5)*(0.18+0.56*h);
    let uv=axis-bend;
    let tip=curl(vec3f(uv.x*3.2,q.y*3.35,uv.y*3.2)+seed.zxy+0.42*fold);
    let radius=length(uv);
    let edge=1.-smoothstep(0.79,1.15,length(p*vec3f(1.13,0.99,1.13)));
    let flicker=(roll-0.5)*1.12+(fold-0.5)*1.8+(tip-0.5)*1.41;
    let body=1.055-1.51*radius-1.52*h+0.058*fuel+flicker*(0.79+0.98*h);
    let heat=smoothstep(-0.07,0.97,body)*(1.-smoothstep(0.46,0.94,h));
    let soot=smoothstep(0.16,0.57,h-0.4*heat);
    let column=smoothstep(-0.13,0.23,0.19+h*0.46+0.13*fuel-radius+(roll-0.5)*1.3+(fold-0.5)*0.84);
    let peel=smoothstep(0.24,0.69,p.y);
    let ash=driftingAsh(p,roll,fold,tip-0.5);
    let mass=mix(smoothstep(-0.15,0.21,body),mix(column,ash,peel),soot);
    return Flame(mass*edge,heat,soot,q,roll,fold);
}
`;
