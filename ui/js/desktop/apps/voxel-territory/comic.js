import * as T from 'three';

// Print the resolved colour, including the hands and translucent effects.
// The two backends share exactly the same inks, screens and edge weights.
// Pixel coordinates start at the upper left on both. The screen does not
// swim with camera motion, temporal jitter or the weather clock.
const print = `
    let scale: f32 = clamp(size.y / 900.0, 0.68, 2.10);
    let stride: vec2f = vec2f(scale) / size;
    let dx: vec2f = vec2f(stride.x, 0.0);
    let dy: vec2f = vec2f(0.0, stride.y);
    let weights: vec3f = vec3f(0.25, 0.65, 0.10);
    let c: vec3f = readAt(uv);
    let l: vec3f = readAt(uv - 1.54 * dx);
    let r: vec3f = readAt(uv + 1.54 * dx);
    let t: vec3f = readAt(uv - 1.54 * dy);
    let b: vec3f = readAt(uv + 1.54 * dy);
    let tl: vec3f = readAt(uv - 2.18 * (dx + dy));
    let tr: vec3f = readAt(uv + 2.18 * (dx - dy));
    let bl: vec3f = readAt(uv - 2.18 * (dx - dy));
    let br: vec3f = readAt(uv + 2.18 * (dx + dy));

    // Ink edges only where the inner and outer RGB gradients agree. Dark wires
    // can cancel in both gradients, so give local minima a finer stroke.
    let close: vec3f = (l + r + t + b) * 0.25;
    let ring: vec3f = (tl + tr + bl + br) * 0.25;
    let mean: vec3f = mix(close, ring, 0.46);
    let ax: vec3f = r - l;
    let ay: vec3f = b - t;
    let gx: vec3f = (br - tl + tr - bl) * 0.5;
    let gy: vec3f = (br - tl + bl - tr) * 0.5;
    let gain: f32 = 1.0 / (0.430 + 0.95 * dot(mean, weights));
    let delta: f32 = dot(c - mean, weights) * gain;
    let along: f32 = max(0.0, dot(ax, gx) + dot(ay, gy));
    let energy: f32 = dot(ax, ax) + dot(ay, ay) + dot(gx, gx) + dot(gy, gy);
    let aligned: f32 = 2.0 * along / (energy + 0.0008);
    let edge: f32 = sqrt(0.3333 * along) * gain;
    let shade: f32 = 1.0 - smoothstep(-0.027, 0.091, delta);
    let contour: f32 = smoothstep(0.048, 0.19, edge) * smoothstep(0.12, 0.62, aligned);
    let groove: f32 = min(dot(close - c, weights), dot(ring - c, weights));
    let thin: f32 = smoothstep(0.072, 0.218, groove * gain);

    // A flake or glint goes dark again just beyond its bright side. Preserve
    // that light without losing the outline of a helmet against snow.
    let light: vec3f = max(max(max(l, r), max(t, b)), c);
    let farLight: vec3f = max(max(tl, tr), max(bl, br));
    let peak: vec3f = max(light, farLight);
    let white: f32 = min(peak.r, min(peak.g, peak.b));
    let direction: vec2f = vec2f(dot(gx, weights), dot(gy, weights));
    let offset: vec2f = direction * (12.0 / max(0.032, length(direction)));
    let beyond: vec3f = readAt(uv + offset * stride);
    let glint: f32 = smoothstep(0.39, 0.69, white) * smoothstep(0.03, 0.18, white - dot(beyond, weights))
        * (1.0 - smoothstep(0.30, 0.52, edge));
    let stroke: f32 = max(0.82 * thin, contour * (0.72 + 0.28 * shade) * (1.0 - 0.96 * glint));
    let accent: f32 = smoothstep(0.028, 0.13, dot(c - ring, weights) * gain) * smoothstep(0.05, 0.23, edge) * aligned;

    // Smooth only low contrast texture before separating the six value plates.
    let base: vec3f = mix(c, mean, 0.88 * (1.0 - smoothstep(0.045, 0.18, length(c - mean))));
    let y: f32 = dot(base, weights);
    let v: f32 = clamp(1.10 * y + 0.023, 0.0, 1.0);
    let plate: f32 = 0.060 + 0.167 * smoothstep(0.11, 0.16, v)
        + 0.189 * smoothstep(0.269, 0.329, v) + 0.208 * smoothstep(0.473, 0.549, v)
        + 0.182 * smoothstep(0.658, 0.721, v) + 0.195 * smoothstep(0.807, 0.877, v);
    let tone: f32 = mix(v, plate, 0.81);
    let cool: vec3f = vec3f(-0.063, 0.014, 0.083);
    let amber: vec3f = vec3f(0.117, 0.019, -0.067);
    let tint: vec3f = mix(cool, amber, smoothstep(0.26, 0.75, tone));
    let chroma: vec3f = base - vec3f(y);
    let hue: vec3f = chroma * (1.87 - 1.32 * length(chroma));
    let ink: vec3f = vec3f(0.022, 0.023, 0.056);
    let lamp: vec3f = max(c, max(close, ring));
    let heat: f32 = smoothstep(0.73, 1.0, lamp.r) * smoothstep(0.41, 0.72, lamp.g)
        * smoothstep(0.13, 0.48, lamp.r - lamp.b);
    let key: vec3f = mix(ink, vec3f(0.92, 0.23, 0.037), heat);
    let paper: vec3f = vec3f(1.0, 0.98, 0.937);
    let colour: vec3f = clamp(vec3f(tone) + hue + tint, ink, vec3f(1.0));
    let fill: vec3f = mix(colour, paper, 0.57 * accent);

    // Vary dot area and hatch width within each plate. Feather at pixel scale
    // and back off near ink, hot light and the smallest render targets.
    let p: vec2f = xy / scale;
    let screen: vec2f = vec2f(dot(p, vec2f(0.85, 0.526)), dot(p, vec2f(-0.526, 0.85))) / 6.62;
    let dotRadius: f32 = length(fract(screen) - vec2f(0.5));
    let aa: f32 = 0.091 / scale;
    let radius: f32 = 0.28 - 0.136 * v + (plate - v) * 0.96;
    let dots: f32 = 1.0 - smoothstep(radius - aa, radius + aa, dotRadius);
    let screenMix: f32 = smoothstep(0.17, 0.32, v) * (1.0 - smoothstep(0.57, 0.90, v));
    let cut: vec2f = abs(fract(vec2f(dot(p, vec2f(0.099, 0.072)), dot(p, vec2f(0.068, -0.087)))) - vec2f(0.5));
    let hatchPos: f32 = min(cut.x, cut.y + v * 0.86);
    let width: f32 = 0.225 - v * 0.76 + 0.42 * (plate - v);
    let hatch: f32 = 1.0 - smoothstep(width - aa, width + aa, hatchPos);
    let density: f32 = (1.0 - smoothstep(0.038, 0.23, edge)) * (1.0 - 0.9 * heat)
        * mix(0.65, 1.0, smoothstep(0.66, 1.0, scale));
    let printMix: f32 = max(0.30 * screenMix * dots, 0.63 * hatch * smoothstep(0.026, 0.12, v));
    let grain: f32 = fract(52.982 * fract(dot(xy, vec2f(0.06711, 0.005838)))) - 0.5;
    let printed: vec3f = mix(fill * paper, ink, printMix * density);
    let result: vec3f = mix(printed, key, stroke) + vec3f(grain * 0.022);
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
