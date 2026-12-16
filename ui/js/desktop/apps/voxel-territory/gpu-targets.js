import { turbulenceTexture } from './smoke.js';
import { bindings } from './gpu-pipelines.js';

function image(device, name, size, format, usage, dimension = '2d') {
    const texture = device.createTexture({ label: name, size, format, dimension,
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
    return {
        depth: add('Depth', 'depth32float'), lit: add('Direct light', 'rgba16float'),
        material: add('Normal and reflectance', 'rgba8unorm'),
        shadow: add('Sun', 'depth32float', [shadow, shadow]),
        smoke: add('Atmosphere', 'rgba16float', [Math.ceil(w / 2), Math.ceil(h / 2)]),
        traces: [0, 1].map(() => add('Bounce history', 'rgba16float', [rw, rh], GPUTextureUsage.STORAGE_BINDING)),
        w, h, rw, rh, quality, dispose() { for (const t of resources) t.destroy(); },
    };
}

export function mapTextures(device, atlas, post, soot, pipes) {
    const uploads = [], prints = new Map(), groups = new Map();
    const linear = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
    const repeat = device.createSampler({ minFilter: 'linear', magFilter: 'linear',
        addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });
    const shadow = device.createSampler({ compare: 'less-equal', minFilter: 'linear', magFilter: 'linear' });
    const copy = GPUTextureUsage.COPY_DST;
    function store(name, dims, format, extra = 0) {
        const t = image(device, name, dims, format, copy | extra, dims.length === 3 ? '3d' : '2d');
        uploads.push(t.texture);
        return t;
    }
    const noise = turbulenceTexture();
    function volume(label, source, format, channels) {
        const { width, height, depth, data } = source?.image ?? { width: 1, height: 1, depth: 1, data: new Uint8Array(4) };
        const size = [width, height, depth];
        const target = store(label, size, format);
        let version = -1;
        const sync = () => {
            if (version === source?.version) return;
            version = source?.version;
            device.queue.writeTexture({ texture: target.texture }, data,
                { bytesPerRow: width * channels, rowsPerImage: height }, size);
        };
        sync();
        return { view: target.view, sync };
    }
    const field = volume('Sky visibility', post?.field.value, 'rg8unorm', 2);
    const bounce = volume('Voxel radiance', post?.bounce.value, 'rgba8unorm', 4);
    const char = volume('Surface soot', soot, 'r8unorm', 1);
    const turbulence = volume('Turbulence', noise, 'r8unorm', 1);
    const { width, height, data: pixels } = atlas.image;
    const ground = store('Ground', [width, height], 'rgba8unorm-srgb');
    let uploaded = -1;
    function uploadGround() {
        if (uploaded === atlas.version) return;
        device.queue.writeTexture({ texture: ground.texture }, pixels, { bytesPerRow: width * 4 }, [width, height]);
        uploaded = atlas.version;
    }
    function print(map) {
        if (!map) return ground.view;
        if (!prints.has(map)) {
            const source = map.image;
            const size = [source.width, source.height];
            const t = store('Print', size, 'rgba8unorm-srgb', GPUTextureUsage.RENDER_ATTACHMENT);
            device.queue.copyExternalImageToTexture({ source, flipY: map.flipY }, { texture: t.texture }, size);
            prints.set(map, t.view);
        }
        return prints.get(map);
    }
    return {
        sync() { bounce.sync(); char.sync(); uploadGround(); },
        bind(target) {
            groups.clear();
            const groupsFor = [0, 1].map(i => {
                const { lit, material, depth, traces, smoke } = target;
                return {
                    trace: bindings(device, pipes.trace, [lit, material, depth, bounce.view, traces[1 - i], traces[i], smoke, linear]),
                    resolve: bindings(device, pipes.resolve, [lit, depth, traces[i], smoke, linear, field.view, material]),
                };
            });
            return {
                groupsFor,
                veil: bindings(device, pipes.veil, [target.depth, turbulence.view, repeat, field.view, linear]),
                material(map) {
                    if (!groups.has(map)) groups.set(map, bindings(device, pipes.scene,
                        [linear, target.shadow, shadow, field.view, char.view, ground.view, print(map), bounce.view]));
                    return groups.get(map);
                },
            };
        },
        dispose() {
            for (const texture of uploads) texture.destroy();
            noise.dispose();
            groups.clear();
            prints.clear();
        },
    };
}
