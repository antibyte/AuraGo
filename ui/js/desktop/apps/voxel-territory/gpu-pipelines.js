import { surfaces } from './gpu-surfaces.js';
import { vertexLayout } from './gpu-batches.js';
import { rays } from './gpu-rays.js';
import { mist, sprites } from './gpu-mist.js';
import { finish, imageFilters } from './gpu-compose.js';

export function bindings(device, layout, resources) {
    return device.createBindGroup({ layout, entries: resources.map((resource, binding) => ({ binding, resource })) });
}

export function filterImage(encoder, pipeline, group, view) {
    const pass = encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }] });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    pass.draw(3);
    pass.end();
}

export async function pipelines(device, format) {
    const { VERTEX, FRAGMENT, COMPUTE } = GPUShaderStage;
    const shader = (label, code) => device.createShaderModule({ label, code });
    const main = shader('Territory surfaces', surfaces), spray = shader('Particles', sprites);
    const volume = shader('Smoke and fire', mist), final = shader('Exposure', finish);
    const tracer = shader('Voxel tracing', rays);
    const frame = device.createBindGroupLayout({ entries: [
        { binding: 0, visibility: VERTEX | FRAGMENT | COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: VERTEX | FRAGMENT, buffer: { type: 'read-only-storage' } },
        { binding: 2, visibility: VERTEX | FRAGMENT, buffer: { type: 'read-only-storage' } },
    ] });
    function group(types, visibility = FRAGMENT) {
        return device.createBindGroupLayout({ entries: types.map((type, binding) => {
            const entry = { binding, visibility };
            if (type === 'filter' || type === 'compare') entry.sampler = { type: type === 'compare' ? 'comparison' : 'filtering' };
            else if (type === 'write') entry.storageTexture = { format: 'rgba16float', access: 'write-only' };
            else entry.texture = { viewDimension: type === '3d' ? '3d' : '2d', sampleType: type === 'depth' ? 'depth' : 'float' };
            return entry;
        }) });
    }
    const scene = group(['filter', 'depth', 'compare', '3d', '3d', '2d', '2d', '3d', 'depth']);
    const trace = group(['2d', '2d', 'depth', '3d', '2d', 'write', '2d', 'filter'], COMPUTE);
    const veil = group(['depth', '3d', 'filter', '3d', 'filter']);
    const resolve = group(['2d', 'depth', '2d', '2d', 'filter', '3d', '2d', '2d']);
    const layout = resources => device.createPipelineLayout({ bindGroupLayouts: resources ? [frame, resources] : [frame] });
    const hdr = { format: 'rgba16float' }, normal = { format: 'rgba8unorm' };
    const screen = { format };
    const blend = (target, pre = false) => ({ ...target, blend: {
        color: { srcFactor: pre ? 'one' : 'src-alpha', dstFactor: 'one-minus-src-alpha' },
        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    } });
    const transparent = [blend(hdr), { ...normal, writeMask: 0 }];
    function render(module, resources, vs, fs, targets, topology = 'triangle-list', write = true, both = false) {
        const shadow = vs === 'shadow';
        const descriptor = {
            label: vs + '/' + fs,
            layout: layout(resources),
            vertex: { module, entryPoint: vs, buffers: module === main ? [vertexLayout] : [] },
            primitive: { topology, cullMode: !both && module === main && topology === 'triangle-list' ? 'back' : 'none' },
        };
        if (fs) descriptor.fragment = { module, entryPoint: fs, targets };
        if (module === main || module === spray) descriptor.depthStencil = {
            format: 'depth32float', depthWriteEnabled: write, depthCompare: shadow ? 'less-equal' : 'greater-equal',
            depthBias: shadow ? 1 : 0, depthBiasSlopeScale: shadow ? 1.3 : 0,
        };
        return device.createRenderPipelineAsync(descriptor);
    }
    const filters = shader('Image filters', imageFilters);
    const filter = (entryPoint, target) => device.createRenderPipelineAsync({
        label: entryPoint, layout: 'auto',
        vertex: { module: final, entryPoint: 'fullscreen' },
        fragment: { module: filters, entryPoint, targets: [target] },
    });
    const jobs = {
        reducePrint: filter('halve', { format: 'rgba8unorm-srgb' }),
        highlights: filter('highlights', hdr),
        glow: filter('diffuseGlow', hdr),
        shadow: render(main, null, 'shadow'),
        front: render(main, null, 'visibleDepth'),
        world: render(main, scene, 'mesh', 'shade', [hdr, normal]),
        glass: render(main, scene, 'mesh', 'shade', transparent, 'triangle-list', false),
        glassBoth: render(main, scene, 'mesh', 'shade', transparent, 'triangle-list', false, true),
        additive: render(main, scene, 'mesh', 'shade', [{ ...hdr, blend: {
            color: { srcFactor: 'src-alpha', dstFactor: 'one' },
            alpha: { srcFactor: 'zero', dstFactor: 'one' },
        } }, transparent[1]], 'triangle-list', false),
        lines: render(main, scene, 'mesh', 'shade', transparent, 'line-list', false),
        overlay: render(main, null, 'mesh', 'hands', [blend(screen)]),
        particles: render(spray, null, 'sprite', 'glow', transparent, 'triangle-strip', false),
        flash: render(spray, null, 'sprite', 'glow', [blend(screen)], 'triangle-strip', false),
        smoke: render(volume, veil, 'bounds', 'integrate', [blend(hdr, true)], 'triangle-strip'),
        present: render(final, resolve, 'fullscreen', 'composite', [screen]),
        transport: device.createComputePipelineAsync({ layout: layout(trace), compute: { module: tracer, entryPoint: 'transport' } }),
    };
    const values = await Promise.all(Object.values(jobs));
    return { frame, scene, trace, veil, resolve,
        ...Object.fromEntries(Object.keys(jobs).map((name, i) => [name, values[i]])) };
}
