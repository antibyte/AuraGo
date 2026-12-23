import { Color, Matrix4, Vector3 } from 'three';
import { bindings, pipelines } from './gpu-pipelines.js';
import { drawLists, meshCache } from './gpu-batches.js';
import { mapTextures, targets } from './gpu-targets.js';
import { smokeBudget } from './graphics.js';
import { rayQuality } from './ray-quality.js';
import { ultraPipelines, ultraRenderer } from './gpu-ultra.js';
import { jitterSequence } from './gpu-post.js';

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

// Ignore compiler results after timeout or cancellation.
export async function readyRayKit(pending, signal, limit = 10000) {
    if (!pending || signal?.aborted) return null;
    let timer, cancel;
    try {
        return await Promise.race([pending, new Promise(resolve => {
            cancel = () => resolve(null);
            timer = setTimeout(cancel, limit);
            signal?.addEventListener('abort', cancel, { once: true });
        })]);
    } catch (error) {
        console.warn('Voxel Territory ray tracing unavailable', error);
        return null;
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
    }
}

// One lazy compilation per device. A cold kit is selectable. A failed one
// stays disabled, even if the driver finishes after the deadline.
export function rayKit(compile, signal) {
    let kit, pending;
    function prepare() {
        if (kit !== undefined || signal?.aborted) return;
        return pending ??= readyRayKit(Promise.resolve().then(() => signal?.aborted ? null : compile()), signal)
            .then(result => { kit = signal?.aborted ? null : result; });
    }
    return {
        prepare,
        get kit() { return kit; },
        get available() { return kit !== null && !signal?.aborted; },
        get idle() { return !pending && !signal?.aborted; },
    };
}

// Finish classic validation before requesting a presentation context. A
// rejected adapter, cancellation or late startup leaves the canvas unbound.
export async function prepareWebGPU(signal, api = globalThis.navigator?.gpu) {
    if (!api || signal?.aborted) return null;
    let device, timeout, cancelled = false, fault = null, destroyed = false;
    const lifetime = new AbortController();
    // Timeout, late initialization and fallback share ownership of one device.
    function destroy() {
        if (!device || destroyed) return;
        destroyed = true;
        lifetime.abort();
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
        const ray = rayKit(() => ultraPipelines(device, format, pipes), lifetime.signal);
        return { device, destroy, format, pipes, ray, error: () => fault,
            adapter: [adapter.info?.vendor, adapter.info?.architecture].filter(Boolean).join(' ') || 'WebGPU' };
    };
    try {
        const result = await Promise.race([init(), new Promise(resolve => {
            timeout = setTimeout(() => { cancelled = true; destroy(); resolve(null); }, 10000);
        })]);
        clearTimeout(timeout);
        if (!result) return null;
        if (signal?.aborted || fault) { destroy(); return null; }
        return result;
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
// still, oldStill, look, ray, lens, glow, air, oldInverse, oldLook: see gpu-common.js.
const traceOffset = hudInverseOffset + 16;
const frameFloats = traceOffset + 16 * 3 + 4 * 4 + 16 * 2 + 4;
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

export function nativeRenderer(canvas, { device, destroy, format, pipes, ray, adapter, error }) {
    const context = canvas.getContext('webgpu');
    if (!context) throw Error('WebGPU presentation is unavailable');
    context.configure({ device, format, alphaMode: 'opaque' });
    const geometry = meshCache(device), gather = drawLists(geometry);
    const upload = frameBuffers(device, pipes.frame);
    const frame = new Float32Array(frameFloats);
    const vp = new Matrix4(), inverse = new Matrix4(), previous = new Matrix4(), sunVP = new Matrix4();
    const still = new Matrix4(), oldStill = new Matrix4(), turn = new Matrix4(), held = new Matrix4(),
        lastInverse = new Matrix4(), lastTurn = new Matrix4();
    const jitter = new Float32Array(2), lastJitter = new Float32Array(2);
    const last = new Vector3(), direction = new Vector3();
    let map, textures, buffer, groups, history = false, edits = 0, serial = 0, volumeCount = 0;

    // Bound the queue on high-refresh screens. Leave input, events and
    // motion sampling in the game loop until another frame can be submitted.
    let pending = 0, millis = 0, completed = 0, stalled, comic;
    let bounceMode = 'full', hadBlast = false;
    const qualityForView = rayQuality();
    let effects;
    let budget = smokeBudget();
    let ultra = null, broken = false, traced = false, adapting = 0, lastClock = 0;
    function fail(reason) {
        broken = true;
        console.warn('Voxel Territory ray tracing stopped', reason);
    }
    // Shift the picture by a sub-pixel offset in clip space.
    function shift(matrix, x, y) {
        const m = matrix.elements;
        for (let i = 0; i < 16; i += 4) {
            m[i] += x * m[i + 3];
            m[i + 1] += y * m[i + 3];
        }
        return matrix;
    }
    function draw(scene, camera, overlay, hud, sun, lamp, mat, world, soot, post, time,
        quality, scale, started, illustrated, automatic, rays, tier = 4) {
        if (error() || stalled) throw Error(error() || stalled);
        const w = canvas.width, h = canvas.height;
        // The comic look flattens light into steps and keeps its own balance.
        const rich = quality === 3 && rays && !!ray.kit && !broken && !illustrated;
        if (map !== world) {
            budget = smokeBudget();
            textures?.dispose();
            map = world;
            textures = mapTextures(device, world.exposure.texture, post, soot, pipes);
            groups = null;
            history = false;
        }
        if (rich) {
            // Only one path keeps its targets.
            buffer?.dispose();
            buffer = groups = null;
        } else {
            ultra?.release();
            if (!buffer || buffer.w !== w || buffer.h !== h || buffer.quality !== quality) {
                buffer?.dispose();
                buffer = targets(device, w, h, quality, scale);
                groups = null;
            }
            if (!groups) {
                groups = textures.bind(buffer);
                history = false;
            }
        }
        if (traced !== rich) history = false;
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
        const items = gather(scene, overlay, world, mat, vp, sunVP, eye, time, rich);
        const count = Math.min(16, items.lamps.length);
        // Frustum culling above needs the original Three.js convention.
        still.copy(reverseCameraDepth(vp));
        jitter[0] = rich ? jitterSequence[(serial % (jitterSequence.length / 2)) * 2] : 0;
        jitter[1] = rich ? jitterSequence[(serial % (jitterSequence.length / 2)) * 2 + 1] : 0;
        const jx = 2 * jitter[0] / w, jy = -2 * jitter[1] / h;
        if (rich) shift(vp, jx, jy);
        vp.toArray(frame);
        inverse.copy(vp).invert().toArray(frame, 16);
        held.copy(inverse);
        sunVP.toArray(frame, 32);
        previous.toArray(frame, 48);
        reverseCameraDepth(inverse.multiplyMatrices(hud.projectionMatrix, hud.matrixWorldInverse));
        if (rich) shift(inverse, jx, jy);
        inverse.toArray(frame, 64);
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
        let reset = false;
        if (rich) {
            device.pushErrorScope('validation');
            device.pushErrorScope('out-of-memory');
            try {
                ultra ??= ultraRenderer(device, ray.kit);
                // A cut only changes what rays find locally: keep the history.
                reset = !(history && last.distanceToSquared(eye) < 6.25);
                reset = ultra.resize(w, h) || reset;
                frame[87] = +!reset;
                ultra.rays.sync(scene, eye, items.lamps, world, time, overlay, camera);
                traceFrame(scene, camera, sun, world, time, started);
                effects = qualityForView(tier, world, eye, frame[112], direction.y, night, started, reset, !automatic);
                frame.set(effects.weights, frameFloats - 4);
                // Refresh newly exposed surfaces on camera cuts, abrupt turns (>5 degrees)
                // and the leading edge of a blast. Keep the budget during its tail.
                const a = turn.elements, b = lastTurn.elements;
                const sharpTurn = a[8] * b[8] + a[9] * b[9] + a[10] * b[10] < 0.9962;
                const blast = !!items.lamps[0]?.userData.blast;
                const fresh = effects.weights[3] & 1;
                bounceMode = !effects.weights[0] ? 'off'
                    : tier === 4 || fresh || sharpTurn || (blast && !hadBlast) ? 'full' : 'sparse';
                hadBlast = blast;
            } catch (error) {
                fail(error.message);
                scopes();
                return draw(...arguments);
            }
        }
        const shared = upload(frame, items);
        const encoder = device.createCommandEncoder();
        if (rich) {
            comic?.dispose();
            comic = null;
            const output = context.getCurrentTexture().createView();
            try {
                ultra.render(encoder, { shared, items, maps: textures, classic: pipes, draw: submitMeshes,
                    side: serial & 1, screen: output, reset, bounce: bounceMode, weights: effects.weights,
                    water: !!world.site.water, leaded: scene.userData.leaded });
            } catch (error) {
                fail(error.message);
                scopes();
                return draw(...arguments);
            }
            device.queue.submit([encoder.finish()]);
            scopes();
            settle(started);
            volumeCount = items.volumes.length;
            finishFrame(true, world, eye);
            return;
        }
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
        settle(started);
        finishFrame(false, world, eye);
    }
    // Errors of the ray-traced frame stay in these scopes and never set the
    // device fault: the next frame simply takes the classic path.
    function scopes() {
        for (let i = 0; i < 2; i++) device.popErrorScope().then(issue => { if (issue) fail(issue.message); }, () => {});
    }
    function settle(started) {
        pending++;
        device.queue.onSubmittedWorkDone().then(() => {
            pending--;
            completed++;
            millis = performance.now() - started;
        }, reason => {
            pending--;
            stalled = reason?.message || 'WebGPU submission failed';
        });
    }
    function finishFrame(rich, world, eye) {
        serial++;
        traced = rich;
        history = rich || buffer.quality >= 2;
        edits = world.cuts.length;
        previous.copy(vp);
        oldStill.copy(still);
        lastInverse.copy(held);
        lastTurn.copy(turn);
        lastJitter.set(jitter);
        last.copy(eye);
    }
    // The fields only the ray-traced shaders read.
    function traceFrame(scene, camera, sun, world, time, now) {
        const look = scene.userData.ultra;
        const dt = lastClock ? Math.min(0.25, Math.max(0, (now - lastClock) / 1000)) : 0;
        lastClock = now;
        adapting = edits !== world.cuts.length && history ? 1 : Math.max(0, adapting - dt * 0.6);
        let k = traceOffset;
        still.toArray(frame, k); k += 16;
        oldStill.toArray(frame, k); k += 16;
        turn.extractRotation(camera.matrixWorld).toArray(frame, k); k += 16;
        frame[k] = serial & 65535; frame[k + 1] = ultra.rays.lightCount; frame[k + 2] = adapting; frame[k + 3] = dt;
        k += 4;
        frame[k] = jitter[0]; frame[k + 1] = jitter[1]; frame[k + 2] = lastJitter[0]; frame[k + 3] = lastJitter[1];
        k += 4;
        const radiance = look?.sun ?? 2.5;
        const [red, green, blue] = look?.light ?? [sun.color.r, sun.color.g, sun.color.b];
        frame[k] = red * radiance; frame[k + 1] = green * radiance; frame[k + 2] = blue * radiance;
        frame[k + 3] = look?.size ?? 0.01;
        k += 4;
        // Tunnel air counts as indoor dust in the froxels and would swallow the
        // whole passage, so it is thinned as the eye goes below ground.
        const buried = Math.min(1, Math.max(0, -camera.matrixWorld.elements[13] - 0.4));
        frame[k] = look?.sky ?? 1; frame[k + 1] = (look?.fog ?? 1) * (1 - 0.88 * buried);
        frame[k + 2] = look?.exposure ?? 0;
        frame[k + 3] = look?.saturation ?? 1;
        k += 4;
        lastInverse.toArray(frame, k); k += 16;
        lastTurn.toArray(frame, k);
    }
    return {
        draw,
        ready: () => pending < 2 || !!error() || !!stalled,
        frameMillis: () => millis,
        traceable: () => !!ray.kit && !broken,
        get requestRays() { return !broken && ray.idle ? ray.prepare : undefined; },
        status: () => ({ backend: 'WebGPU', adapter, rayAvailable: ray.available && !broken,
            rayReady: !!ray.kit && !broken, traced: history, rays: traced,
            bounce: traced ? bounceMode : null, volumes: volumeCount,
            rtTier: traced ? effects.tier : 0, rayProfile: traced ? effects.profile : null,
            rayWeights: traced ? Array.from(effects.weights.subarray(0, 3)) : null,
            submissions: serial, completed, renderMs: Math.round(millis * 10) / 10 }),
        reset() { history = false; millis = 0; },
        dispose() {
            geometry.dispose();
            comic?.dispose();
            ultra?.dispose();
            textures?.dispose();
            buffer?.dispose();
            context.unconfigure();
            destroy();
        },
    };
}
