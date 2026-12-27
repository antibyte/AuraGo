import * as T from 'three';
import { comic } from './comic.js';
import { smoothing } from './smoothing.js';

const shaders = { comic, smoothing };

// Draw the ink on the smoothed image so the print pattern stays sharp.
export function screenEffects(create) {
    let edge, ink, inkTarget;
    function toggle(pass, name, on) {
        if (on) return pass ?? create(name);
        pass?.dispose();
    }
    return {
        begin(options, width, height) {
            edge = toggle(edge, 'smoothing', options?.smoothing);
            ink = toggle(ink, 'comic', options?.comic);
            inkTarget = ink?.begin(width, height);
            return edge?.begin(width, height) ?? inkTarget;
        },
        finish(encoder, output) {
            edge?.finish(encoder, inkTarget ?? output);
            ink?.finish(encoder, output);
        },
        dispose() {
            edge?.dispose();
            ink?.dispose();
        },
    };
}

export function screenGL(renderer, mode) {
    // Read the resolved back buffer after each pass to retain browser MSAA and display colours.
    const source = { value: null };
    const size = new T.Vector2();
    const camera = new T.Camera();
    const material = new T.ShaderMaterial({
        uniforms: { source, size: { value: size } },
        depthTest: false, depthWrite: false, toneMapped: false,
        vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader: `
            uniform sampler2D source;
            uniform vec2 size;
            vec3 readAt(vec2 pos){
                return texture2D(source, vec2(pos.x, 1.0-pos.y)).rgb;
            }
            void main(){
                vec2 xy = vec2(gl_FragCoord.x, size.y-gl_FragCoord.y);
                vec2 uv = xy / size;
                ${shaders[mode].replace(/(?:let|var) (\w+): (\w+) =/g, '$2 $1 =').replaceAll('f32', 'float')
                    .replaceAll('vec2f', 'vec2').replaceAll('vec3f', 'vec3')}
                gl_FragColor = vec4(result,1.0);
            }`,
    });
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    return {
        begin() {
            renderer.getDrawingBufferSize(size);
            if (source.value?.image.width !== size.x || source.value.image.height !== size.y) {
                source.value?.dispose();
                source.value = new T.FramebufferTexture(size.x, size.y);
                source.value.minFilter = source.value.magFilter = T.LinearFilter;
            }
        },
        finish() {
            renderer.copyFramebufferToTexture(source.value);
            renderer.render(quad, camera);
        },
        dispose() {
            source.value?.dispose();
            quad.geometry.dispose();
            material.dispose();
        },
    };
}

export function screenGPU(device, format, mode) {
    const module = device.createShaderModule({ label: mode === 'comic' ? 'Comic print' : 'Voxel edges', code: `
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
            ${shaders[mode]}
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
