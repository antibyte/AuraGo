// The ray-traced Ultra level: pipelines, per-window targets and the frame graph.
// webgpu.js gathers the scene and fills the frame uniform. Raster passes find
// the visible surfaces, compute passes trace and filter their light.
import { common } from './gpu-common.js';
import { surfaces, gbufferEntry, paneEntry, lensEntry } from './gpu-surfaces.js';
import { vertexLayout, maxMoves } from './gpu-batches.js';
import { sprites } from './gpu-mist.js';
import { createRayScene, traceLayouts, tracingView } from './gpu-trace.js';
import { createSky } from './gpu-sky.js';
import { createFog } from './gpu-fog.js';
import { createSmoke } from './gpu-smoke.js';
import { createPost } from './gpu-post.js';
import { leadedLayout, leadedWindows } from './gpu-leaded.js';
import { composeShader, diffuseShader, directShader, resolveShader, specularShader } from './gpu-raylight.js';
import { atrousDiffuseShader, atrousDirectShader, motionShader, spatialSpecularShader, temporalDiffuseShader,
    temporalDirectShader, temporalSpecularShader } from './gpu-denoise.js';

const HDR = 'rgba16float';

const entries = (device, label, visibility, types) => device.createBindGroupLayout({ label,
    entries: types.map((type, binding) => {
        const entry = { binding, visibility };
        if (type === 'filter') entry.sampler = {};
        else if (type === 'write') entry.storageTexture = { format: HDR, access: 'write-only' };
        else if (type === 'volume') entry.texture = { viewDimension: '3d' };
        else if (type === 'storage' || type === 'read-only-storage') entry.buffer = { type };
        else entry.texture = { sampleType: type };
        return entry;
    }) });
const group = (device, layout, resources) => device.createBindGroup({ layout,
    entries: resources.map((resource, binding) => ({ binding, resource })) });

// Compile everything in the background. The promise resolves to null when any
// part fails: Ultra then keeps the classic path, and the device stays healthy.
export function ultraPipelines(device, format, { frame, scene }) {
    let jobs;
    const checks = [];
    try {
        device.pushErrorScope('validation');
        device.pushErrorScope('out-of-memory');
        try {
            jobs = build(device, format, frame, scene);
        } finally {
            for (let i = 0; i < 2; i++) checks[i] = device.popErrorScope().then(error => {
                if (error && jobs) jobs.failed = error.message;
                else if (error) console.warn('Voxel Territory ray tracing unavailable', error.message);
            }, () => {});
        }
    } catch (error) {
        console.warn('Voxel Territory ray tracing unavailable', error.message);
        return Promise.resolve(null);
    }
    return jobs.ready.then(async value => {
        await Promise.all(checks);
        if (jobs.failed) throw Error(jobs.failed);
        return value;
    }).catch(error => {
        console.warn('Voxel Territory ray tracing unavailable', error.message);
        return null;
    });
}

function build(device, format, frame, scene) {
    const { COMPUTE, FRAGMENT } = GPUShaderStage;
    const shader = (label, code) => device.createShaderModule({ label, code });
    const trace = traceLayouts(device);
    const sky = createSky(device, frame);
    const post = createPost(device, frame, format);
    const fog = createFog(device, frame, { sky });
    const smoke = createSmoke(device, frame);
    const layout = (...groups) => device.createPipelineLayout({ bindGroupLayouts: groups });

    // Group 1 of the compute passes, in the order of their shader bindings.
    const gbuffer = ['depth', 'float', 'float', 'float'];
    // The motion map stands in for the last depth and normals in most filters.
    const history = [...gbuffer, 'float'];
    const types = {
        motion: [...gbuffer, 'depth', 'float', 'float', 'read-only-storage', 'write'],
        direct: [...gbuffer, 'write', 'write'],
        diffuse: [...gbuffer, 'write'],
        specular: [...gbuffer, 'float', 'depth', 'write'],
        resolve: [...gbuffer, 'float', 'float', 'float', 'float', 'float', 'write', 'volume', 'filter'],
        temporalDirect: [...history, 'float', 'float', 'float', 'float', 'float', 'write', 'write', 'write'],
        temporalDiffuse: [...history, 'float', 'float', 'float', 'write', 'write'],
        temporalSpecular: [...gbuffer, 'depth', 'float', 'float', 'float', 'float', 'write'],
        atrousDirect: [...gbuffer, 'float', 'float', 'float', 'write', 'write', 'write'],
        atrousDiffuse: [...gbuffer, 'float', 'write'],
        spatialSpecular: [...gbuffer, 'float', 'float', 'write'],
    };
    const groups = Object.fromEntries(Object.entries(types).map(([name, list]) =>
        [name, entries(device, name, COMPUTE, list)]));
    const compose = entries(device, 'compose', FRAGMENT, ['depth', 'float', 'float', 'filter', 'volume', 'filter']);
    const leaded = leadedLayout(device);

    const pipes = {};
    const waiting = [];
    const add = (name, promise) => waiting.push(promise.then(pipeline => { pipes[name] = pipeline; }));
    function compute(name, code, entryPoint, traced, constants, kind = name, ...more) {
        const module = typeof code === 'string' ? shader(name, code) : code;
        add(name, device.createComputePipelineAsync({
            layout: traced ? layout(frame, groups[kind], trace.compute, ...more) : layout(frame, groups[kind]),
            compute: { module, entryPoint, constants },
        }));
    }
    compute('direct', directShader, 'direct', true, undefined, 'direct', leaded);
    const diffuse = shader('diffuse', diffuseShader);
    compute('diffuse', diffuse, 'diffuse', true, { STRIDE: 2 });
    compute('sparseDiffuse', diffuse, 'diffuse', true, { STRIDE: 4 }, 'diffuse');
    compute('water', diffuse, 'submerged', true, undefined, 'diffuse');
    compute('specular', specularShader, 'specular', true);
    compute('motion', motionShader, 'motion');
    compute('resolve', resolveShader, 'resolve');
    compute('temporalDirect', temporalDirectShader, 'temporal');
    compute('temporalDiffuse', temporalDiffuseShader, 'temporal');
    compute('temporalSpecular', temporalSpecularShader, 'temporal');
    compute('spatialSpecular', spatialSpecularShader, 'spatial');
    const atrousDirect = shader('atrousDirect', atrousDirectShader);
    for (const step of [1, 2])
        compute('atrousDirect' + step, atrousDirect, 'atrous', false, { STEP: step }, 'atrousDirect');
    const atrousDiffuse = shader('atrousDiffuse', atrousDiffuseShader);
    for (const step of [1, 2, 4, 8])
        compute('atrousDiffuse' + step, atrousDiffuse, 'atrous', false, { STEP: step }, 'atrousDiffuse');

    const surface = shader('Ray-traced surfaces', surfaces + gbufferEntry);
    const panes = shader('Ray-traced glass', surfaces + tracingView + paneEntry);
    const seen = entries(device, 'last frame', FRAGMENT, ['float', 'depth']);
    const lenses = shader('Glass in the hand', surfaces + lensEntry);
    const spray = shader('Linear particles', sprites);
    const depthStencil = write => ({ format: 'depth32float', depthWriteEnabled: write, depthCompare: 'greater-equal' });
    const blend = (color, alpha = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }) =>
        ({ format: HDR, blend: { color, alpha } });
    const over = blend({ srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' });
    const additive = blend({ srcFactor: 'src-alpha', dstFactor: 'one' }, { srcFactor: 'zero', dstFactor: 'one' });
    function render(name, module, pipelineLayout, vs, fs, targets, options = {}) {
        add(name, device.createRenderPipelineAsync({
            label: name,
            layout: pipelineLayout,
            vertex: { module, entryPoint: vs, buffers: options.sprites ? [] : [vertexLayout] },
            fragment: { module, entryPoint: fs, targets },
            primitive: { topology: options.topology ?? 'triangle-list', cullMode: options.cull ?? 'back' },
            depthStencil: options.flat ? undefined : depthStencil(options.write ?? false),
        }));
    }
    render('gbuffer', surface, layout(frame, scene), 'mesh', 'gbuffer',
        [{ format: 'rgba8unorm-srgb' }, { format: 'rgb10a2unorm' }, { format: 'rgba8unorm' }, { format: HDR }],
        { write: true });
    const glass = layout(frame, scene, trace.view, seen);
    render('pane', panes, glass, 'mesh', 'pane', [over]);
    render('paneBoth', panes, glass, 'mesh', 'pane', [over], { cull: 'none' });
    render('paneAdditive', panes, glass, 'mesh', 'pane', [additive]);
    render('paneLines', panes, glass, 'mesh', 'pane', [over], { topology: 'line-list', cull: 'none' });
    render('lens', lenses, layout(frame), 'mesh', 'lens', [over]);
    render('sparks', spray, layout(frame), 'sprite', 'glow', [over],
        { sprites: true, topology: 'triangle-strip', cull: 'none' });
    const merged = shader('compose', composeShader);
    add('compose', device.createRenderPipelineAsync({
        layout: layout(frame, compose),
        vertex: { module: merged, entryPoint: 'fullscreen' },
        fragment: { module: merged, entryPoint: 'compose', targets: [{ format: HDR }] },
    }));
    const ready = Promise.all([...waiting, sky.ready, fog.ready, smoke.ready, post.ready]).then(() =>
        ({ pipes, groups, compose, seen, trace, leaded, sky, fog, smoke, post }));
    return { ready };
}

// Targets and frame graph of one window.
export function ultraRenderer(device, kit) {
    const { pipes, groups, sky, fog, smoke, post } = kit;
    const rays = createRayScene(device);
    const windows = leadedWindows(device, kit.leaded);
    const linear = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
    const moves = device.createBuffer({ label: 'Motion of parts', size: maxMoves * 48,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const made = [];
    let size, views, bound, lastMaps, materials;

    function texture(label, format, width, height, usage) {
        const t = device.createTexture({ label, format, size: [width, height],
            usage: usage | GPUTextureUsage.TEXTURE_BINDING });
        made.push(t);
        return t.createView();
    }
    function release() {
        for (const t of made) t.destroy();
        made.length = 0;
        size = views = bound = materials = null;
    }
    function resize(w, h) {
        if (size?.w === w && size.h === h) return false;
        release();
        size = { w, h };
        const { RENDER_ATTACHMENT: DRAW, STORAGE_BINDING: STORE } = GPUTextureUsage;
        const store = (label, extra = 0) => texture(label, HDR, w, h, STORE | extra);
        const pair = make => [make(0), make(1)];
        views = {
            // Every shadow is a ray. The material group still names a shadow map.
            shadow: texture('No shadow map', 'depth32float', 1, 1, DRAW),
            front: texture('Visibility', 'depth32float', w, h, DRAW),
            motion: store('Motion'),
            depth: pair(i => texture('Surface depth ' + i, 'depth32float', w, h, DRAW)),
            normal: pair(i => texture('Surface normal ' + i, 'rgb10a2unorm', w, h, DRAW)),
            albedo: texture('Albedo', 'rgba8unorm-srgb', w, h, DRAW),
            params: texture('Material', 'rgba8unorm', w, h, DRAW),
            emission: texture('Emission', HDR, w, h, DRAW),
            rawLamp: store('Sun and lamps'), rawShine: store('Lamp highlights'),
            lampHistory: pair(() => store('Sun history')), shineHistory: pair(() => store('Highlight history')),
            moments: pair(() => store('Direct moments')),
            lamp: pair(() => store('Sun filtered')), shine: pair(() => store('Highlight filtered')),
            variance: pair(() => store('Direct variance')),
            rawBounce: store('Bounce ray'), bounceNew: store('Bounce accumulated'),
            bounceHistory: pair(() => store('Bounce history')), bounceMoments: pair(() => store('Bounce moments')),
            bounce: pair(() => store('Bounce filtered')),
            rawMirror: store('Mirror ray'), mirrorHistory: pair(() => store('Mirror history')),
            mirror: store('Mirror filtered'),
            lit: pair(() => store('Linear light', DRAW)),
            hdr: texture('Composed', HDR, w, h, DRAW),
        };
        smoke.resize(w, h);
        post.resize(w, h);
        return true;
    }
    // One set of bind groups per ping-pong side: i is written, 1 - i is history.
    function bind(i) {
        const v = views, j = 1 - i;
        const g = [v.depth[i], v.normal[i], v.albedo, v.params];
        const h = [...g, v.motion];
        const make = (name, resources) => group(device, groups[name], resources);
        return {
            motion: make('motion', [...g, v.depth[j], v.normal[j], v.emission, { buffer: moves }, v.motion]),
            direct: make('direct', [...g, v.rawLamp, v.rawShine]),
            diffuse: make('diffuse', [...g, v.rawBounce]),
            water: make('diffuse', [...g, v.bounce[0]]),
            specular: make('specular', [...g, v.lit[j], v.depth[j], v.rawMirror]),
            temporalDirect: make('temporalDirect', [...h, v.rawLamp, v.rawShine, v.lampHistory[j], v.shineHistory[j],
                v.moments[j], v.lampHistory[i], v.shineHistory[i], v.moments[i]]),
            temporalDiffuse: make('temporalDiffuse', [...h, v.rawBounce, v.bounceHistory[j], v.bounceMoments[j],
                v.bounceNew, v.bounceMoments[i]]),
            temporalSpecular: make('temporalSpecular', [...g, v.depth[j], v.normal[j], v.motion,
                v.rawMirror, v.mirrorHistory[j], v.mirrorHistory[i]]),
            atrousDirect: [
                make('atrousDirect', [...g, v.lampHistory[i], v.shineHistory[i], v.moments[i],
                    v.lamp[0], v.shine[0], v.variance[0]]),
                make('atrousDirect', [...g, v.lamp[0], v.shine[0], v.variance[0],
                    v.lamp[1], v.shine[1], v.variance[1]]),
            ],
            // The first pass feeds the history, which cleans it up over time.
            atrousDiffuse: [
                make('atrousDiffuse', [...g, v.bounceNew, v.bounceHistory[i]]),
                make('atrousDiffuse', [...g, v.bounceHistory[i], v.bounce[0]]),
                make('atrousDiffuse', [...g, v.bounce[0], v.bounce[1]]),
                make('atrousDiffuse', [...g, v.bounce[1], v.bounce[0]]),
            ],
            spatialSpecular: make('spatialSpecular', [...g, v.mirrorHistory[i], v.rawMirror, v.mirror]),
            resolve: make('resolve', [...g, v.emission, v.lamp[1], v.shine[1], v.bounce[0], v.mirror, v.lit[i],
                lastMaps.field, linear]),
            seen: group(device, kit.seen, [v.lit[j], v.depth[j]]),
            compose: group(device, kit.compose, [v.depth[i], v.lit[i], smoke.view, linear, fog.view, fog.sampler]),
        };
    }

    const colour = view => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] });
    const keep = view => ({ view, loadOp: 'load', storeOp: 'store' });
    const depth = (view, value = 0) => ({ view, depthLoadOp: 'clear', depthStoreOp: 'store', depthClearValue: value });
    const loadDepth = view => ({ view, depthLoadOp: 'load', depthStoreOp: 'store' });
    const visible = [], lenses = [], panes = [];

    // Encode one frame. `draw` submits a list of meshes, `maps` holds the
    // textures of the current map, `shared` the frame bind group.
    function render(encoder, { shared, items, maps, classic, draw, side, screen, reset, leaded, water, bounce, weights }) {
        const v = views, { w, h } = size;
        if (lastMaps !== maps) {
            lastMaps = maps;
            bound = materials = null;
        }
        materials ??= maps.material(v.shadow, v.front);
        bound ??= [bind(0), bind(1)];
        const b = bound[side];
        const traced = rays.group('compute', sky.view, sky.sampler);
        const viewed = rays.group('view', sky.view, sky.sampler);
        const coloured = windows.group(leaded, maps);
        function pass(label, colors, z) {
            const p = encoder.beginRenderPass({ label, colorAttachments: colors, depthStencilAttachment: z });
            p.setBindGroup(0, shared);
            return p;
        }
        function dispatch(label, list, x, y, tracing = false) {
            const p = encoder.beginComputePass({ label });
            p.setBindGroup(0, shared);
            if (tracing) {
                p.setBindGroup(2, traced);
                p.setBindGroup(3, coloured);
            }
            for (let n = 0; n < list.length; n += 2) {
                p.setPipeline(pipes[list[n]]);
                p.setBindGroup(1, list[n + 1]);
                p.dispatchWorkgroups(Math.ceil(x / 8), Math.ceil(y / 8));
            }
            p.end();
        }
        sky.encode(encoder, shared, reset);

        let p = pass('prepass', [], depth(v.front));
        draw(p, items.occluders, classic.front);
        p.end();
        p = pass('gbuffer', [colour(v.albedo), colour(v.normal[side]), colour(v.params), colour(v.emission)],
            depth(v.depth[side]));
        // What the player holds is lit like the room around it.
        visible.length = lenses.length = 0;
        for (const item of items.solid) visible.push(item);
        for (const item of items.hands) (item.node.material.transparent ? lenses : visible).push(item);
        draw(p, visible, pipes.gbuffer, materials);
        p.end();
        if (items.moves.length) device.queue.writeBuffer(moves, 0, items.moves);
        dispatch('motion', ['motion', b.motion], w, h);

        dispatch('direct', ['direct', b.direct], w, h, true);
        const [indirect, reflections, shafts, restart] = weights;
        if (indirect) {
            const sparse = bounce === 'sparse';
            dispatch('diffuse', [sparse ? 'sparseDiffuse' : 'diffuse', b.diffuse], w / (sparse ? 4 : 2), h, true);
        } else if (water) {
            // Refraction shares the bounce target but needs no surface rays or filtering.
            dispatch('water', ['water', b.water], w, h, true);
        }
        if (reflections) dispatch('specular', ['specular', b.specular], w, h, true);
        dispatch('denoise direct', ['temporalDirect', b.temporalDirect,
            'atrousDirect1', b.atrousDirect[0], 'atrousDirect2', b.atrousDirect[1]], w, h);
        if (indirect) dispatch('denoise diffuse', ['temporalDiffuse', b.temporalDiffuse,
            'atrousDiffuse1', b.atrousDiffuse[0], 'atrousDiffuse2', b.atrousDiffuse[1],
            'atrousDiffuse4', b.atrousDiffuse[2], 'atrousDiffuse8', b.atrousDiffuse[3]], w, h);
        if (reflections) dispatch('denoise specular', ['temporalSpecular', b.temporalSpecular,
            'spatialSpecular', b.spatialSpecular], w, h);
        dispatch('resolve', ['resolve', b.resolve], w, h);

        p = pass('glass', [keep(v.lit[side])], loadDepth(v.depth[side]));
        p.setBindGroup(2, viewed);
        p.setBindGroup(3, b.seen);
        // Painted-on water glints give way to the traced waves.
        panes.length = 0;
        for (const item of items.transparent) if (!item.node?.userData.painted) panes.push(item);
        draw(p, panes, pipes.pane, materials,
            { lines: pipes.paneLines, additive: pipes.paneAdditive, glassBoth: pipes.paneBoth });
        draw(p, lenses, pipes.lens);
        if (items.sprites) {
            p.setPipeline(pipes.sparks);
            p.draw(4, items.sprites, 0, items.first);
        }
        p.end();

        smoke.encode(encoder, { frameGroup: shared, computeGroup: traced, viewGroup: viewed,
            depth: v.depth[side], volumes: items.volumes });
        // Haze and light shafts in froxels around the eye.
        if (shafts) fog.encode(encoder, { frameGroup: shared, traceGroup: traced, glassGroup: coloured,
            reset: reset || !!(restart & 4) });
        p = pass('compose', [colour(v.hdr)]);
        p.setPipeline(pipes.compose);
        p.setBindGroup(1, b.compose);
        p.draw(3);
        p.end();

        post.encode(encoder, { frameGroup: shared, hdr: v.hdr, depth: v.depth[side], motion: v.motion,
            output: screen, reset });
        if (items.overlay) {
            p = pass('flash', [keep(screen)], loadDepth(v.depth[side]));
            // The depths of the hand start at one half.
            p.setViewport(0, 0, w, h, 0.5, 1);
            p.setPipeline(classic.flash);
            p.draw(4, items.overlay, 0, items.first + items.sprites);
            p.end();
        }
    }
    return {
        rays, resize, render, release,
        dispose() {
            release();
            rays.dispose();
            windows.dispose();
            sky.dispose();
            fog.dispose();
            smoke.dispose();
            post.dispose();
            moves.destroy();
        },
    };
}
