import * as T from 'three';

// Print the resolved colour, including the hands and translucent effects.
// The two backends share exactly the same inks, screens and edge weights.
// Pixel coordinates start at the upper left on both. The screen does not
// swim with camera motion, temporal jitter or the weather clock.
const print = `
    let pitch: f32 = clamp(size.y / 900.0, 0.87, 1.8);
    let stepUV: vec2f = vec2f(pitch * 1.15) / size;
    let dx: vec2f = vec2f(stepUV.x, 0.0);
    let dy: vec2f = vec2f(0.0, stepUV.y);
    let weights: vec3f = vec3f(0.265, 0.63, 0.105);
    let c: vec3f = readAt(uv);
    let l: vec3f = readAt(uv - dx);
    let r: vec3f = readAt(uv + dx);
    let t: vec3f = readAt(uv - dy);
    let b: vec3f = readAt(uv + dy);
    let tl: f32 = dot(readAt(uv - dx - dy), weights);
    let tr: f32 = dot(readAt(uv + dx - dy), weights);
    let bl: f32 = dot(readAt(uv - dx + dy), weights);
    let br: f32 = dot(readAt(uv + dx + dy), weights);

    // Firm outlines on silhouettes and colour boundaries. A finer nib
    // catches thin rails and wires where opposite Sobel taps cancel.
    let grad: vec2f = vec2f(2.0 * dot(r - l, weights) + tr + br - tl - bl,
                            2.0 * dot(b - t, weights) + bl + br - tl - tr);
    let mean: vec3f = (l + r + t + b) * 0.25;
    let base: vec3f = mix(c, mean, 0.34);
    let y: f32 = dot(base, weights);
    let contrast: f32 = 0.68 + y * 0.62;
    let contour: f32 = max(length(grad) * 0.25, 0.30 * max(length(r - l), length(t - b)));
    let edge: f32 = smoothstep(0.095, 0.28, contour / contrast);
    let detail: f32 = smoothstep(0.15, 0.37, length(c - mean) / contrast);
    let stroke: f32 = max(edge, 0.87 * detail);

    // Stepped value plates. Preserve hue and lift the blue-black plate
    // so night maps and the inside of a building remain playable.
    let v: f32 = clamp(y * 1.04 + 0.035, 0.0, 1.0);
    let band: f32 = 0.085 + 0.15 * smoothstep(0.135, 0.166, v)
        + 0.17 * smoothstep(0.29, 0.327, v) + 0.175 * smoothstep(0.444, 0.482, v)
        + 0.172 * smoothstep(0.61, 0.647, v) + 0.19 * smoothstep(0.787, 0.826, v);
    let hue: vec3f = (base - vec3f(y)) * (1.55 + 0.44 * (1.0 - v));
    let tint: vec3f = mix(vec3f(-0.035, 0.006, 0.074), vec3f(0.074, 0.037, -0.035), band);
    let fill: vec3f = clamp(vec3f(band * 0.88 + v * 0.12) + hue + tint, vec3f(0.026), vec3f(1.0));
    let ink: vec3f = vec3f(0.019, 0.025, 0.055);
    let paper: vec3f = vec3f(1.0, 0.974, 0.915);

    // A rotated Ben-Day screen across midtones and separate pen hatching
    // under ledges. Keep the screen coarser than individual voxel faces.
    let p: vec2f = xy / pitch;
    let dotUV: vec2f = vec2f(dot(p, vec2f(0.866, 0.5)), dot(p, vec2f(-0.5, 0.866))) / 4.65;
    let rad: f32 = length(fract(dotUV) - vec2f(0.5));
    let dots: f32 = 1.0 - smoothstep(0.29 - 0.24 * v, 0.425 - 0.24 * v, rad);
    let tone: f32 = dots * 0.44 * smoothstep(0.15, 0.35, v) * (1.0 - smoothstep(0.64, 0.95, v));
    let line: f32 = abs(fract((p.x + p.y * 0.73) / 6.8) - 0.5);
    let hatch: f32 = (1.0 - smoothstep(0.024, 0.135, line)) * (1.0 - smoothstep(0.17, 0.42, v));
    let fibre: f32 = fract(52.982 * fract(dot(xy, vec2f(0.06711, 0.005838)))) - 0.5;
    let printed: vec3f = mix(fill * paper, ink, max(tone, 0.52 * hatch)) + vec3f(fibre * 0.026);
    let result: vec3f = mix(printed, ink, stroke);
`;

export function comicGL(renderer) {
    const target = new T.WebGLRenderTarget(1, 1, { colorSpace: T.SRGBColorSpace });
    const size = new T.Vector2();
    const camera = new T.Camera();
    const material = new T.ShaderMaterial({
        uniforms: { source: { value: target.texture }, size: { value: size } },
        depthTest: false, depthWrite: false, toneMapped: false,
        vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader: `
            uniform sampler2D source;
            uniform vec2 size;
            vec3 readAt(vec2 pos){
                vec3 rgb = texture2D(source, vec2(pos.x, 1.0-pos.y)).rgb;
                return sRGBTransferOETF(vec4(rgb,1.0)).rgb;
            }
            void main(){
                vec2 xy = vec2(gl_FragCoord.x, size.y-gl_FragCoord.y);
                vec2 uv = xy / size;
                ${print.replace(/let (\w+): (\w+) =/g, '$2 $1 =').replaceAll('f32', 'float')
                    .replaceAll('vec2f', 'vec2').replaceAll('vec3f', 'vec3')}
                gl_FragColor = vec4(result,1.0);
            }`,
    });
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    return {
        begin() {
            renderer.getDrawingBufferSize(size);
            target.setSize(size.x, size.y);
            renderer.setRenderTarget(target);
            return target;
        },
        finish() {
            renderer.setRenderTarget(null);
            renderer.render(quad, camera);
        },
        dispose() {
            target.dispose();
            quad.geometry.dispose();
            material.dispose();
        },
    };
}

export function comicGPU(device, format) {
    const module = device.createShaderModule({ label: 'Comic print', code: `
        @group(0) @binding(0) var source: texture_2d<f32>;
        @group(0) @binding(1) var linearSampler: sampler;
        fn readAt(pos: vec2f) -> vec3f {
            return textureSampleLevel(source, linearSampler, pos, 0.0).rgb;
        }
        @vertex fn vertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
            return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
        }
        @fragment fn fragment(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
            let size = vec2f(textureDimensions(source));
            let xy = pixel.xy;
            let uv = xy / size;
            ${print}
            return vec4f(result, 1.0);
        }` });
    const pipeline = device.createRenderPipeline({
        layout: 'auto', vertex: { module, entryPoint: 'vertex' },
        fragment: { module, entryPoint: 'fragment', targets: [{ format }] },
    });
    const sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
    let target, view, group;
    return {
        begin(width, height) {
            if (target?.width === width && target.height === height) return view;
            target?.destroy();
            target = device.createTexture({ format, size: [width, height],
                usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
            view = target.createView();
            group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
                { binding: 0, resource: view }, { binding: 1, resource: sampler },
            ] });
            return view;
        },
        finish(encoder, output) {
            const pass = encoder.beginRenderPass({ colorAttachments: [
                { view: output, loadOp: 'clear', storeOp: 'store' },
            ] });
            pass.setPipeline(pipeline);
            pass.setBindGroup(0, group);
            pass.draw(3);
            pass.end();
        },
        dispose() { target?.destroy(); },
    };
}
