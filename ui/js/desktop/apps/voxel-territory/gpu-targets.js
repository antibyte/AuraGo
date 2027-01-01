import { textureUpload } from './texture-region.js';
import { turbulenceTexture } from './smoke.js';
import { bindings, filterImage } from './gpu-pipelines.js';

function image(device, name, size, format, usage, dimension = '2d', mipLevelCount = 1) {
    const texture = device.createTexture({ label: name, size, format, dimension, mipLevelCount,
        usage: usage | GPUTextureUsage.TEXTURE_BINDING });
    return { texture, view: texture.createView() };
}

// Render targets and history are per window. Resize never reallocates the
// scene geometry or uploads the voxel grid a second time.
export function targets(device, w, h, quality, scale) {
    const resources = [];
    function add(label, format, size = [w, h], usage = GPUTextureUsage.RENDER_ATTACHMENT) {
        const t = image(device, label, size, format, usage);
        resources.push(t.texture);
        return t.view;
    }
    const divisor = quality === 3 && scale >= 0.9 ? 2 : 3;
    const rw = quality < 2 ? 1 : Math.ceil(w / divisor);
    const rh = quality < 2 ? 1 : Math.ceil(h / divisor);
    const shadow = [1, 1024, 1536, 2048][quality];
    const quarter = [Math.ceil(w / 4), Math.ceil(h / 4)];
    let compact;
    return {
        highlights: quality >= 2 && add('Highlights', 'rgba16float', quarter),
        halo: quality >= 2 && add('Glow', 'rgba16float', quarter),
        front: add('Opaque visibility', 'depth32float'),
        depth: add('Depth', 'depth32float'), lit: add('Direct light', 'rgba16float'),
        material: add('Normal and reflectance', 'rgba8unorm'),
        shadow: add('Sun', 'depth32float', [shadow, shadow]),
        smoke: add('Atmosphere', 'rgba16float', [Math.ceil(w / 2), Math.ceil(h / 2)]),
        get compactSmoke() {
            return compact ??= add('Atmosphere (dense)', 'rgba16float', quarter);
        },
        traces: [0, 1].map(() => add('Bounce history', 'rgba16float', [rw, rh], GPUTextureUsage.STORAGE_BINDING)),
        w, h, rw, rh, quality, dispose() { for (const t of resources) t.destroy(); },
    };
}

export function mapTextures(device, atlas, post, soot, pipes) {
    const uploads = [], prints = new Map();
    const linear = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
    const ink = device.createSampler({ minFilter: 'linear', magFilter: 'linear',
        mipmapFilter: 'linear', maxAnisotropy: 4 });
    const repeat = device.createSampler({ minFilter: 'linear', magFilter: 'linear',
        addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });
    const shadow = device.createSampler({ compare: 'less-equal', minFilter: 'linear', magFilter: 'linear' });
    const copy = GPUTextureUsage.COPY_DST;
    function store(name, dims, format, extra = 0, levels = 1) {
        const t = image(device, name, dims, format, copy | extra, dims.length === 3 ? '3d' : '2d', levels);
        uploads.push(t.texture);
        return t;
    }
    const noise = turbulenceTexture();
    function volume(label, source, format, channels) {
        source ??= { image: { width: 1, height: 1, depth: 1, data: new Uint8Array(4) }, version: 0 };
        const { width, height, depth } = source.image;
        const size = [width, height, depth];
        const target = store(label, size, format);
        const sync = textureUpload(device.queue, target.texture, source, channels);
        sync();
        return { view: target.view, sync };
    }
    const field = volume('Sky visibility', post?.field.value, 'rg8unorm', 2);
    const bounce = volume('Voxel radiance', post?.bounce.value, 'rgba8unorm', 4);
    const char = volume('Surface soot', soot, 'r8unorm', 1);
    const turbulence = volume('Turbulence', noise, 'r8unorm', 1);
    const { width, height } = atlas.image;
    const ground = store('Ground', [width, height], 'rgba8unorm-srgb');
    const uploadGround = textureUpload(device.queue, ground.texture, atlas, 4);
    // Filter in linear light once per atlas. Each pass reads just the preceding level.
    function reducePrint(texture, levels) {
        const encoder = device.createCommandEncoder();
        const level = baseMipLevel => texture.createView({ baseMipLevel, mipLevelCount: 1 });
        const layout = pipes.reducePrint.getBindGroupLayout(0);
        let prev = level(0);
        for (let i = 1; i < levels; i++) {
            const view = level(i);
            filterImage(encoder, pipes.reducePrint, bindings(device, layout, [prev, linear]), view);
            prev = view;
        }
        device.queue.submit([encoder.finish()]);
    }
    function print(map) {
        if (!map) return ground.view;
        if (!prints.has(map)) {
            const source = map.image;
            const size = [source.width, source.height];
            const levels = Math.min(3, 1 + Math.floor(Math.log2(Math.min(...size))));
            const t = store('Print', size, 'rgba8unorm-srgb', GPUTextureUsage.RENDER_ATTACHMENT, levels);
            device.queue.copyExternalImageToTexture({ source, flipY: map.flipY }, { texture: t.texture }, size);
            if (levels > 1) reducePrint(t.texture, levels);
            prints.set(map, t.view);
        }
        return prints.get(map);
    }
    // Surface textures for one pair of shadow map and visibility targets.
    function material(sunMask, front) {
        const made = new Map();
        return map => {
            if (!made.has(map)) made.set(map, bindings(device, pipes.scene,
                [map ? ink : linear, sunMask, shadow, field.view, char.view, ground.view, print(map), bounce.view, front]));
            return made.get(map);
        };
    }
    const veil = depth => bindings(device, pipes.veil, [depth, turbulence.view, repeat, field.view, linear]);
    return {
        sync() { bounce.sync(); char.sync(); uploadGround(); },
        material, veil, print, field: field.view,
        bind(target) {
            const makeGroups = smoke => [0, 1].map(i => {
                const { lit, material, depth, traces } = target;
                return {
                    trace: bindings(device, pipes.trace, [lit, material, depth, bounce.view, traces[1 - i], traces[i], smoke, linear]),
                    resolve: bindings(device, pipes.resolve, [lit, depth, traces[i], smoke, linear, field.view, material, target.halo || lit]),
                };
            });
            let compact;
            return {
                highlights: target.highlights && bindings(device, pipes.highlights.getBindGroupLayout(0), [target.lit]),
                glow: target.halo && bindings(device, pipes.glow.getBindGroupLayout(0), [target.highlights, linear]),
                groupsFor: makeGroups(target.smoke),
                get compactGroups() { return compact ??= makeGroups(target.compactSmoke); },
                veil: veil(target.depth),
                material: material(target.shadow, target.front),
            };
        },
        dispose() {
            for (const texture of uploads) texture.destroy();
            noise.dispose();
            prints.clear();
        },
    };
}
