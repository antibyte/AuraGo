import { Color, Matrix4, Vector3 } from 'three';
import { bindings, pipelines } from './gpu-pipelines.js';
import { drawLists, meshCache } from './gpu-batches.js';
import { mapTextures, targets } from './gpu-targets.js';
import { smokeBudget } from './graphics.js';

import { comicGPU } from './comic.js';

// The existing voxel baker writes these textures on both rendering paths.
// No WebGL context, WebGL render targets or pixel transfers on this path.
export function gpuLight() {
    const uniforms = {
        field: { value: null }, bounce: { value: null }, dir: { value: new Vector3() },
        haze: { value: new Color() }, humidity: {}, night: {}, wind: {}, tide: {}, quay: {}, wet: {},
    };
    return { uniforms, dispose() {
        uniforms.field.value?.dispose();
        uniforms.bounce.value?.dispose();
    } };
}

// Finish pipeline validation before requesting a presentation context. A
// rejected adapter, cancellation or late startup leaves the canvas unbound.
export async function prepareWebGPU(signal, api = globalThis.navigator?.gpu) {
    if (!api || signal?.aborted) return null;
    let device, timeout, cancelled = false, fault = null, destroyed = false;
    // Timeout, late initialization and fallback share ownership of one device.
    function destroy() {
        if (!device || destroyed) return;
        destroyed = true;
        device.destroy();
    }
    const init = async () => {
        const adapter = await api.requestAdapter({ powerPreference: 'high-performance' });
        if (!adapter || cancelled || signal?.aborted || adapter.info?.isFallbackAdapter || adapter.isFallbackAdapter) return null;
        device = await adapter.requestDevice();
        if (cancelled || signal?.aborted) { destroy(); return null; }
        device.lost.then(info => { fault ??= info.message || info.reason; });
        device.addEventListener('uncapturederror', event => { fault ??= event.error.message; });
        const format = api.getPreferredCanvasFormat();
        const pipes = await pipelines(device, format);
        if (cancelled || signal?.aborted || fault) { destroy(); return null; }
        return { device, destroy, format, pipes, error: () => fault,
            adapter: [adapter.info?.vendor, adapter.info?.architecture].filter(Boolean).join(' ') || 'WebGPU' };
    };
    try {
        return await Promise.race([init(), new Promise(resolve => {
            timeout = setTimeout(() => { cancelled = true; destroy(); resolve(null); }, 10000);
        })]);
    } catch (error) {
        destroy();
        console.warn('Voxel Territory WebGPU initialization failed', error.message);
        return null;
    } finally { clearTimeout(timeout); }
}

const colour = view => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] });
const depth = (view, depthClearValue = 0) => ({ view, depthLoadOp: 'clear', depthStoreOp: 'store', depthClearValue });

// Three.js uses [-w, w]. Convert the camera to [w, 0] while the matrix
// coefficients are still doubles. Subtracting projected z from w in the
// vertex shader would already have lost the separation of distant faces.
export function reverseCameraDepth(matrix) {
    const m = matrix.elements;
    for (let i = 2; i < 16; i += 4) m[i] = (m[i + 1] - m[i]) * 0.5;
    return matrix;
}

const hudInverseOffset = 124 + 16 * 8;
const frameFloats = hudInverseOffset + 16;
function frameBuffers(device, layout) {
    const create = (size, usage) => device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
    const frame = create(frameFloats * 4, GPUBufferUsage.UNIFORM);
    let transforms, volumes, group;
    let clouds = new Float32Array(12 * 256);
    return (settings, items) => {
        function grow(buffer, length) {
            if (buffer && buffer.size >= length) return buffer;
            group = null;
            buffer?.destroy();
            return create(Math.max(4096, 2 ** Math.ceil(Math.log2(length))), GPUBufferUsage.STORAGE);
        }
        const count = items.volumes.length;
        if (count * 12 > clouds.length) clouds = new Float32Array(count * 24);
        for (let i = 0; i < count; i++) clouds.set(items.volumes[i], i * 12);
        transforms = grow(transforms, items.data.byteLength);
        volumes = grow(volumes, count * 48);
        device.queue.writeBuffer(frame, 0, settings);
        if (items.data.length) device.queue.writeBuffer(transforms, 0, items.data);
        if (count) device.queue.writeBuffer(volumes, 0, clouds, 0, count * 12);
        return group ??= bindings(device, layout, [{ buffer: frame }, { buffer: transforms }, { buffer: volumes }]);
    };
}

function submitMeshes(pass, jobs, pipeline, material, alpha) {
    let lastPipeline, lastGroup;
    for (const item of jobs) {
        const next = !alpha ? pipeline : item.lines ? alpha.lines : item.additive ? alpha.additive :
            item.doubleSided ? alpha.glassBoth : pipeline;
        if (lastPipeline !== next) {
            pass.setPipeline(next);
            lastPipeline = next;
        }
        if (material) {
            const group = material(item.map);
            if (lastGroup !== group) {
                pass.setBindGroup(1, group);
                lastGroup = group;
            }
        }
        const { vertices, indices, format } = item.record;
        pass.setVertexBuffer(0, vertices);
        if (indices) {
            pass.setIndexBuffer(indices, format);
            pass.drawIndexed(item.length, item.instances, item.offset, 0, item.start);
        } else pass.draw(item.length, item.instances, item.offset, item.start);
    }
}

export function nativeRenderer(canvas, { device, destroy, format, pipes, adapter, error }) {
    const context = canvas.getContext('webgpu');
    if (!context) throw Error('WebGPU presentation is unavailable');
    context.configure({ device, format, alphaMode: 'opaque' });
    const geometry = meshCache(device), gather = drawLists(geometry);
    const upload = frameBuffers(device, pipes.frame);
    const frame = new Float32Array(frameFloats);
    const vp = new Matrix4(), inverse = new Matrix4(), previous = new Matrix4(), sunVP = new Matrix4();
    const last = new Vector3(), direction = new Vector3();
    let map, textures, buffer, groups, history = false, edits = 0, serial = 0, volumeCount = 0;

    // Bound the queue on high-refresh screens. Leave input, events and
    // motion sampling in the game loop until another frame can be submitted.
    let pending = 0, millis = 0, completed = 0, stalled, comic;
    let budget = smokeBudget();
    function draw(scene, camera, overlay, hud, sun, lamp, mat, world, soot, post, time, quality, scale, started, illustrated, automatic) {
        if (error() || stalled) throw Error(error() || stalled);
        const w = canvas.width, h = canvas.height;
        if (map !== world) {
            budget = smokeBudget();
            textures?.dispose();
            map = world;
            textures = mapTextures(device, world.exposure.texture, post, soot, pipes);
            groups = null;
        }
        if (!buffer || buffer.w !== w || buffer.h !== h || buffer.quality !== quality) {
            buffer?.dispose();
            buffer = targets(device, w, h, quality, scale);
            groups = null;
        }
        if (!groups) {
            groups = textures.bind(buffer);
            history = false;
        }
        textures.sync();
        camera.updateMatrixWorld();
        hud.updateMatrixWorld();
        vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        const eye = camera.position;
        // Stabilize the shadow projection on a texel grid while walking.
        direction.subVectors(sun.position, sun.target.position).normalize();
        const light = sun.shadow.camera;
        light.position.copy(sun.position);
        light.lookAt(sun.target.position);
        light.updateMatrixWorld();
        sunVP.multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse);
        const resolution = quality === 3 ? 2048 : quality === 2 ? 1536 : 1024;
        for (const i of [12, 13]) sunVP.elements[i] = Math.round(sunVP.elements[i] * resolution * 0.5) * 2 / resolution;
        const items = gather(scene, overlay, world, mat, vp, sunVP, eye, time);
        const count = Math.min(16, items.lamps.length);
        // Frustum culling above needs the original Three.js convention.
        reverseCameraDepth(vp).toArray(frame);
        inverse.copy(vp).invert().toArray(frame, 16);
        sunVP.toArray(frame, 32);
        previous.toArray(frame, 48);
        reverseCameraDepth(inverse.multiplyMatrices(hud.projectionMatrix, hud.matrixWorldInverse)).toArray(frame, 64);
        inverse.invert().toArray(frame, hudInverseOffset);
        eye.toArray(frame, 80); frame[83] = time;
        last.toArray(frame, 84);
        frame[87] = +(history && edits === world.cuts.length && last.distanceToSquared(eye) < 6.25);
        direction.toArray(frame, 88); frame[91] = sun.intensity * 0.33;
        sun.color.toArray(frame, 92);
        scene.fog.color.toArray(frame, 96); frame[99] = scene.fog.density;
        const night = world.index === 0 || world.index === 4;
        new Color(world.site.sky).toArray(frame, 100); frame[103] = +night;
        frame.set(night ? [0.153, 0.212, 0.297] : [0.334, 0.361, 0.397], 104);
        const bounce = (scene.userData.blastBounce || 0) / Math.PI;
        frame[104] += bounce;
        frame[105] += bounce * 0.50;
        frame[106] += bounce * 0.19;
        frame.set([w, h, camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]], 108);
        frame.set([post?.wet.value ?? 0, post?.humidity.value ?? 0, 0, world.index], 112);
        frame.set([count, quality, time === 0 ? 0 : serial % 128, 0], 116);
        frame.set([lamp.intensity, lamp.intensity * 0.54, lamp.intensity * 0.18], 120);
        for (let i = 0; i < count; i++) {
            const source = items.lamps[i], k = 124 + i * 8;
            const m = source.matrixWorld.elements;
            frame.set([m[12], m[13], m[14], source.distance || 9], k);
            // Match the softer 1.8 falloff of the WebGL flashes at street distances.
            const intensity = source.intensity * (source.userData.blast ? 0.61 : 0.38);
            frame.set([source.color.r * intensity, source.color.g * intensity, source.color.b * intensity], k + 4);
        }
        const shared = upload(frame, items);
        const encoder = device.createCommandEncoder();
        function begin(attachments, z) {
            const pass = encoder.beginRenderPass({ colorAttachments: attachments, depthStencilAttachment: z });
            pass.setBindGroup(0, shared);
            return pass;
        }
        if (quality) {
            const shadows = begin([], depth(buffer.shadow, 1));
            submitMeshes(shadows, items.shade, pipes.shadow);
            shadows.end();
        }
        // Use the live index ranges and instance transforms, including cuts
        // made this frame. Keep the final corrected depth for the other passes.
        const front = begin([], depth(buffer.front));
        submitMeshes(front, items.occluders, pipes.front);
        front.end();
        const solid = begin([colour(buffer.lit), colour(buffer.material)], depth(buffer.depth));
        submitMeshes(solid, items.solid, pipes.world, groups.material);
        submitMeshes(solid, items.transparent, pipes.glass, groups.material, pipes);
        if (items.sprites) {
            solid.setPipeline(pipes.particles);
            solid.draw(4, items.sprites, 0, items.first);
        }
        solid.end();

        const compact = budget(started, millis, automatic, items.volumes, eye);
        const mist = begin([colour(compact ? buffer.compactSmoke : buffer.smoke)]);
        volumeCount = items.volumes.length;
        if (volumeCount) {
            mist.setPipeline(pipes.smoke);
            mist.setBindGroup(1, groups.veil);
            mist.draw(4, volumeCount);
        }
        mist.end();
        const current = (compact ? groups.compactGroups : groups.groupsFor)[serial % 2];
        if (quality >= 2) {
            const bounce = encoder.beginComputePass();
            bounce.setPipeline(pipes.transport);
            bounce.setBindGroup(0, shared);
            bounce.setBindGroup(1, current.trace);
            bounce.dispatchWorkgroups(Math.ceil(buffer.rw / 8), Math.ceil(buffer.rh / 8));
            bounce.end();
        }
        if (illustrated) comic ??= comicGPU(device, format);
        else if (comic) {
            comic.dispose();
            comic = null;
        }
        const output = context.getCurrentTexture().createView();
        const screen = comic ? comic.begin(w, h) : output;
        const compose = begin([colour(screen)]);
        compose.setPipeline(pipes.present);
        compose.setBindGroup(1, current.resolve);
        compose.draw(3);
        compose.end();
        const hands = begin([{ view: screen, loadOp: 'load', storeOp: 'store' }], depth(buffer.depth));
        submitMeshes(hands, items.hands, pipes.overlay);
        if (items.overlay) {
            hands.setPipeline(pipes.flash);
            hands.draw(4, items.overlay, 0, items.first + items.sprites);
        }
        hands.end();
        comic?.finish(encoder, output);
        device.queue.submit([encoder.finish()]);
        pending++;
        serial++;
        device.queue.onSubmittedWorkDone().then(() => {
            pending--;
            completed++;
            millis = performance.now() - started;
        }, reason => {
            pending--;
            stalled = reason?.message || 'WebGPU submission failed';
        });
        history = quality >= 2;
        edits = world.cuts.length;
        previous.copy(vp);
        last.copy(eye);
    }
    return {
        draw,
        ready: () => pending < 2 || !!error() || !!stalled,
        frameMillis: () => millis,
        status: () => ({ backend: 'WebGPU', adapter, traced: history, volumes: volumeCount,
            submissions: serial, completed, renderMs: Math.round(millis * 10) / 10 }),
        reset() { history = false; millis = 0; },
        dispose() {
            geometry.dispose();
            comic?.dispose();
            textures?.dispose();
            buffer?.dispose();
            context.unconfigure();
            destroy();
        },
    };
}
