// Coloured light from the leaded windows of the church. Their glass is painted on
// solid walls: a sun ray from indoors that meets a window is continued behind the
// wall, in the colour of the piece of glass it passed.
const limit = 16;

export const leadedWGSL = /* wgsl */ `
struct Pane { place: vec4f, size: vec4f }
struct Panes { low: vec4f, high: vec4f, list: array<Pane, ${limit}> }
@group(3) @binding(0) var<uniform> panes: Panes;
@group(3) @binding(1) var leaded: texture_2d<f32>;

// The colour of the glass and where the ray enters and leaves the wall around it.
// The entry is 0 where the ray meets no window.
struct Through { colour: vec3f, near: f32, far: f32 }
fn throughGlass(p: vec3f, d: vec3f) -> Through {
    var out: Through;
    if(panes.low.w==0. || any(p<panes.low.xyz) || any(p>panes.high.xyz)){return out;}
    for(var i=0u;i<u32(panes.low.w);i++){
        let place=panes.list[i].place;
        let size=panes.list[i].size;
        // w: 1 for windows that face along x, 0 for those that face along z.
        let across=place.w>0.5;
        let pace=select(d.z,d.x,across);
        if(abs(pace)<0.02){continue;}
        let t=select(place.z-p.z,place.x-p.x,across)/pace;
        if(t<=0.){continue;}
        let q=p+d*t-place.xyz;
        let at=vec2f(select(q.x,q.z,across)/size.x,q.y/size.y)+0.5;
        if(any(at<vec2f(0)) || any(at>vec2f(1))){continue;}
        let u=select(at.x,1.-at.x,(pace>0.)!=across);
        let texels=vec2f(textureDimensions(leaded));
        let c=textureLoad(leaded,vec2i(vec2f((size.z+0.005+0.99*u)/3.,0.005+0.99*at.y)*texels),0);
        if(c.a<0.48){return out;}
        // Light passes the full thickness of the glass: deeper than its paint.
        out.colour=pow(c.rgb,vec3f(1.2))*1.7;
        // The wall with its frames is 0.6 m thick.
        out.near=t-0.32/abs(pace);
        out.far=t+0.32/abs(pace);
        return out;
    }
    return out;
}
`;

export function leadedLayout(device) {
    return device.createBindGroupLayout({ label: 'Leaded windows', entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: {} },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, texture: {} },
    ] });
}

// `leaded` is { map, windows } of the current map, or undefined without a church.
export function leadedWindows(device, layout) {
    const data = new Float32Array(8 + limit * 8);
    const buffer = device.createBuffer({ label: 'Leaded windows', size: data.byteLength,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    let known, textures, bound;
    return {
        group(leaded, maps) {
            if (bound && known === leaded && textures === maps) return bound;
            known = leaded;
            textures = maps;
            data.fill(0);
            const list = (leaded?.windows ?? []).slice(0, limit);
            if (list.length) {
                const xs = list.map(p => p.x), zs = list.map(p => p.z);
                data.set([Math.min(...xs), -0.5, Math.min(...zs), list.length], 0);
                data.set([Math.max(...xs), 14, Math.max(...zs), 0], 4);
                list.forEach((p, i) => data.set([p.x, p.y, p.z, +!!p.axis, p.w, p.h, p.id, 0], 8 + i * 8));
            }
            device.queue.writeBuffer(buffer, 0, data);
            bound = device.createBindGroup({ layout, entries: [
                { binding: 0, resource: { buffer } },
                { binding: 1, resource: maps.print(leaded?.map) },
            ] });
            return bound;
        },
        dispose() { buffer.destroy(); },
    };
}
