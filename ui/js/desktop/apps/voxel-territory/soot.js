import * as T from 'three';
import { markRegion } from './texture-region.js';
import { trace } from './world.js';
import { clamp } from './maps.js';

// Printed surfaces share the masonry coordinates without inheriting its brick pattern.
export function surfaceCoordinates(shader) {
    shader.vertexShader =
        'varying vec3 vtPoint;\n' +
        shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nvtPoint=(modelMatrix*vec4(position,1.)).xyz;',
        );
    shader.fragmentShader =
        'varying vec3 vtPoint;\nfloat vtNoise(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}\n' +
        shader.fragmentShader;
}

// One half-metre, single-channel stain field for the whole district. Sample
// it on the surviving geometry, so a new breach never leaves a floating decal.
const width = 256,
    depth = 176,
    top = 19;
const cell = (x, y, z) => x + width * (z + depth * y);

// The upper edge stays fixed. Only maps with underground rooms allocate
// the extra slices. ShaderMaterial and standard materials use the same UVs.
export const sootShader = `
    uniform highp sampler3D vtSoot;
    vec3 vtStain(vec3 light, vec3 point, vec3 outside, float flecks, float ash) {
        vec3 size = vec3(textureSize(vtSoot, 0));
        vec3 uv = (point + outside * .16).xzy;
        uv.z -= ${top.toFixed(1)};
        uv = uv * 2. / size + vec3(.5,.5,1.);
        float film = texture(vtSoot,uv).r;
        if(film>.005 && all(lessThan(abs(uv-.5),vec3(.5)))) {
            float charred = smoothstep(.02,.93,film*(.86+.25*ash+.24*flecks));
            light *= mix(vec3(1.),vec3(.085,.062,.047),charred);
            light += vec3(.013,.010,.008)*flecks*charred;
        }
        return light;
    }
`;

// Keep only a numeric cursor in view history. A quality/backend switch
// can resume an unfinished plume against the rebuilt district.
function plumeJob(e, height) {
    const radius = e.radius * (e.code === 'fuel' ? 0.96 : 0.79);
    const reach = 2 * radius;
    const cx = width / 2 + e.x * 2,
        cy = height + (e.y - top) * 2,
        cz = depth / 2 + e.z * 2;
    const seed = e.x * 2.67 + e.z * 5.2;
    const end = Math.min(e.ceiling === undefined ? height : height - top * 2, cy + reach * 1.65);
    const left = Math.max(0, Math.floor(cx - reach)), right = Math.min(width, Math.ceil(cx + reach));
    const near = Math.max(0, Math.floor(cz - reach)), far = Math.min(depth, Math.ceil(cz + reach));
    const bottom = Math.max(0, Math.floor(cy - reach));
    if (left >= right || near >= far || bottom >= end) return;
    return { x: e.x, y: e.y, z: e.z, radius, cx, cy, cz, seed, left, right, near, far,
        bottom, top: Math.ceil(end), j: bottom, k: near, dirty: false };
}

function deposit(data, world, e, until) {
    const { radius, cx, cy, cz, seed } = e;
    for (let j = e.j; j < e.top; j++) {
        const dy = (j + 0.5 - cy) * 0.5;
        const rise = Math.max(0, dy / radius);
        const shift = rise * (0.32 + Math.sin(seed + dy * 1.3) * 0.24);
        for (let k = e.k; k < e.far; k++) {
            for (let i = e.left; i < e.right; i++) {
                const n = cell(i, j, k);
                if (data[n] === 255) continue;
                const dx = (i + 0.5 - cx) * 0.5,
                    dz = (k + 0.5 - cz) * 0.5;
                const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
                const x = dx - shift,
                    z = dz + 0.16 * rise;
                const plume = Math.sqrt(x * x + z * z + 0.27 * dy * dy);
                const trail = Math.sin(x * 4.7 + seed + dy * 0.6) * Math.sin(z * 4.3 + dy * 0.31);
                const intensity = Math.max(1 - d / radius, dy > 0 ? 0.91 - plume / radius + 0.13 * trail : 0);
                if (intensity <= 0) continue;
                const change = Math.round((255 - data[n]) * clamp(intensity * 1.57, 0, 1));
                if (!change) continue;
                // Stop deposition at the first receiving surface. Allow a
                // fraction of a cell so thin walls darken on the exposed side.
                if (d > 0.34 && trace(world, e.x, e.y, e.z, dx / d, dy / d, dz / d, d) < d - 0.28) continue;
                data[n] += change;
                e.dirty = true;
            }
            if (until !== Infinity && performance.now() >= until) {
                e.j = j;
                e.k = k + 1;
                return false;
            }
        }
        e.k = e.near;
    }
    return true;
}

export function sootField(world, material, history) {
    const height = 2 * (top + (world.tunnel ? 6 : 1));
    const data = (history.soot ??= new Uint8Array(width * depth * height));
    const map = new T.Data3DTexture(data, width, depth, height);
    map.format = T.RedFormat;
    map.minFilter = map.magFilter = T.LinearFilter;
    map.needsUpdate = true;
    material.addEventListener('dispose', () => map.dispose());
    // The masonry owns the texture. A cut replaces a print's geometry only.
    function coat(target) {
        const before = target.onBeforeCompile;
        target.onBeforeCompile = function (shader, renderer) {
            before.call(target, shader, renderer);
            if (target !== material) surfaceCoordinates(shader);
            shader.uniforms.vtSoot = { value: map };
            shader.fragmentShader =
                sootShader +
                shader.fragmentShader.replace(
                    '#include <opaque_fragment>',
                    `
            vec3 outside = transformDirectionByInverseViewMatrix(normal, viewMatrix);
            outgoingLight = vtStain(outgoingLight,vtPoint,outside,
                vtNoise(floor(vtPoint*17.)),vtNoise(floor(vtPoint*vec3(3.1,1.3,3.1))));
            #include <opaque_fragment>
        `,
                );
        };
    }
    coat(material);
    const jobs = (history.sootJobs ??= []);
    const update = (events, reset, budgetMs = Infinity) => {
        if (reset && (history.stained || jobs.length)) {
            jobs.length = 0;
            data.fill(0);
            history.stained = false;
            map.needsUpdate = true;
        }
        for (const e of events) {
            if (e.type !== 'blast') continue;
            const job = plumeJob(e, height);
            if (job) jobs.push(job);
        }
        if (!jobs.length) return;
        // One deadline for the whole salvo. Keep the original occlusion
        // tests and publish complete plumes once, including on WebGL.
        const until = budgetMs === Infinity ? Infinity : performance.now() + budgetMs;
        while (jobs.length) {
            const job = jobs[0];
            if (!deposit(data, world, job, until)) break;
            if (job.dirty) {
                markRegion(map, job.left, job.near, job.bottom, job.right, job.far, job.top);
                history.stained = true;
            }
            jobs.shift();
        }
    };
    update.coat = coat;
    update.texture = map;
    return update;
}
