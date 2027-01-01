import { AdditiveBlending, DoubleSide, Frustum, Matrix4, Sphere, Vector3 } from 'three';
import { jetBase, jetSlope } from './flame-shader.js';

// Static and cut meshes live until their original geometry is retired.
// Position, signed normal, linear RGB, surface ID and UV fit into 24 bytes.
// Opacity lives in the instance buffer and never shares the surface byte.
export const vertexLayout = { arrayStride: 24, attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' },
    { shaderLocation: 1, offset: 12, format: 'snorm8x4' },
    { shaderLocation: 2, offset: 16, format: 'unorm8x4' },
    { shaderLocation: 3, offset: 20, format: 'unorm16x2' },
] };

// Moving parts with a motion matrix of their own in one frame.
export const maxMoves = 8192;

function pack(geometry, array, start, end) {
    const { position, normal, color, uv, vtSurface } = geometry.attributes;
    const finish = vtSurface?.array;
    const p = position.array, n = normal?.array, rgb = color?.array, tex = uv?.array;
    const bevel = !tex && finish && geometry.userData?.boxes;
    const floats = new Float32Array(array), words = new Uint32Array(array);
    for (let i = start, j = start * 3, k = start * 6; i < end; i++, j += 3, k += 6) {
        floats[k] = p[j];
        floats[k + 1] = p[j + 1];
        floats[k + 2] = p[j + 2];
        words[k + 3] = n ? (Math.round(n[j] * 127) & 255) |
            ((Math.round(n[j + 1] * 127) & 255) << 8) | ((Math.round(n[j + 2] * 127) & 255) << 16) : 32512;
        words[k + 4] = rgb ? Math.min(255, Math.round(rgb[j] * 127.5)) |
            (Math.min(255, Math.round(rgb[j + 1] * 127.5)) << 8) |
            (Math.min(255, Math.round(rgb[j + 2] * 127.5)) << 16) : 0x808080;
        if (finish) words[k + 4] |= finish[i] << 24;
        words[k + 5] = tex ? Math.round(tex[2 * i] * 65535) | (Math.round(tex[2 * i + 1] * 65535) << 16) : 0;
        // Batch quads wind around each face. Opposite corners are two
        // vertices apart. Reuse the empty UV slot for signed spans in mm.
        if (bevel && finish[i]) {
            const axis = Math.floor(i / 8) % 3, u = (axis + 1) % 3, v = (axis + 2) % 3;
            const other = (i ^ 2) * 3;
            const a = 32768 + Math.round((p[j + u] - p[other + u]) * 1000);
            const b = 32768 + Math.round((p[j + v] - p[other + v]) * 1000);
            if (a > 0 && a < 65536 && b > 0 && b < 65536) {
                words[k + 3] |= (axis + 1) << 24;
                words[k + 5] = a | (b << 16);
            }
        }
    }
}

export function meshCache(device, usage = GPUBufferUsage) {
    const records = new Map();
    function get(geometry) {
        const pos = geometry.attributes.position, colorVersion = geometry.attributes.color?.version;
        // Indexed ranges count indices, not vertices. Only contiguous,
        // unindexed streams such as rain can safely skip their unused tail.
        const start = geometry.index ? 0 : geometry.drawRange.start;
        const end = geometry.index ? pos.count : Math.min(pos.count, start + geometry.drawRange.count);
        let record = records.get(geometry);
        if (!record) {
            const size = pos.count * 24;
            const vertices = device.createBuffer({ size, usage: usage.VERTEX | usage.COPY_DST,
                mappedAtCreation: true });
            pack(geometry, vertices.getMappedRange(), start, end);
            vertices.unmap();
            let indices, format;
            const data = geometry.index?.array;
            if (data) {
                format = data instanceof Uint32Array ? 'uint32' : 'uint16';
                indices = device.createBuffer({ size: (data.byteLength + 3) & ~3,
                    usage: usage.INDEX | usage.COPY_DST, mappedAtCreation: true });
                new data.constructor(indices.getMappedRange()).set(data);
                indices.unmap();
                geometry.index.clearUpdateRanges();
            }
            function drop() {
                vertices.destroy();
                indices?.destroy();
                records.delete(geometry);
                geometry.removeEventListener('dispose', drop);
            }
            geometry.addEventListener('dispose', drop);
            record = { vertices, indices, format, drop, start, end, colorVersion,
                version: pos.version, indexVersion: geometry.index?.version };
            records.set(geometry, record);
        } else if (end > start && (record.version !== pos.version || record.colorVersion !== colorVersion ||
            start < record.start || end > record.end)) {
            const bytes = record.bytes ??= new ArrayBuffer(pos.count * 24);
            pack(geometry, bytes, start, end);
            device.queue.writeBuffer(record.vertices, start * 24, bytes, start * 24, (end - start) * 24);
            record.start = start;
            record.end = end;
            record.version = pos.version;
            record.colorVersion = colorVersion;
        }
        // Excavation removes each original box by clearing its 36 indices.
        // Upload the changed span once for both the shadow and colour pass.
        const index = geometry.index;
        if (index && record.indexVersion !== index.version) {
            let start = index.count, end = 0;
            for (const range of index.updateRanges) {
                start = Math.min(start, range.start);
                end = Math.max(end, range.start + range.count);
            }
            const values = end ? index.array.subarray(start, end) : index.array;
            device.queue.writeBuffer(record.indices, values.byteOffset - index.array.byteOffset, values);
            record.indexVersion = index.version;
            index.clearUpdateRanges();
        }
        return record;
    }
    return { get, dispose() { for (const r of records.values()) r.drop(); } };
}

// Draw lists share one array of transforms. Weather, lights and smoke use
// their own compact instanced primitives instead of thousands of draw calls.
export function drawLists(cache) {
    const camera = new Frustum(), shadow = new Frustum(), bounds = new Sphere();
    const identity = new Matrix4(), transform = new Matrix4(), point = new Vector3();
    const lists = { solid: [], occluders: [], shade: [], transparent: [], hands: [], lamps: [], volumes: [] };
    // The renderer consumes each list before the next gather. Reuse its
    // short-lived records even when all 32 kits and the weather are visible.
    const sprites = [[], []], spriteCounts = [0, 0], clouds = [], items = [];
    let itemCount = 0;
    function sprite(layer, size, r, g, b, opacity) {
        const s = sprites[layer][spriteCounts[layer]++] ??= [];
        s[0] = point.x; s[1] = point.y; s[2] = point.z; s[3] = size;
        s[4] = r; s[5] = g; s[6] = b; s[7] = opacity;
    }
    // Bucket only opaque articulated kit meshes. Their material, topology
    // and draw range are identical. Keep independent pass visibility.
    const batches = new Map(), groups = [];
    let used;
    function flushUniforms() {
        for (let i = 0; i < used; i++) {
            const group = groups[i], nodes = group.nodes;
            const item = group.item;
            item.start = count;
            item.instances = nodes.length;
            item.record = cache.get(nodes[0].geometry);
            item.node = null;
            item.length = nodes[0].geometry.index.count;
            if (group.mask & 1) {
                lists.solid.push(item);
                lists.occluders.push(item);
            }
            if (group.mask & 2) lists.shade.push(item);
            for (const node of nodes) {
                const k = next();
                node.matrixWorld.toArray(data, k);
                data.fill(1, k + 16, k + 20);
                data.fill(0, k + 20, k + 28);
                if (follow && group.mask & 1) data[k + 27] = trail(node, k);
            }
            nodes.length = 0;
        }
    }
    let data = new Float32Array(4096 * 28), count;
    function next() {
        const k = count++ * 28;
        if (k === data.length) {
            const larger = new Float32Array(data.length * 2);
            larger.set(data);
            data = larger;
        }
        return k;
    }
    // Motion vectors of the ray-traced level: rows of the matrix that takes a
    // point of a moving mesh to where it was one frame ago. Slot 0 stands still.
    const trails = new WeakMap(), before = new Matrix4(), now = new Matrix4();
    let moves = new Float32Array(12 * 512), moveCount = 0, follow = false;
    function trail(node, k, j = 0, instances = 1) {
        let held = trails.get(node);
        if (!held || held.poses.length !== instances * 16) {
            held = { poses: new Float32Array(instances * 16), frame: 0, known: false };
            trails.set(node, held);
        }
        if (!j) {
            // Whatever was out of sight for a while has no usable past.
            held.known = held.frame === frame - 1;
            held.frame = frame;
        }
        const poses = held.poses, at = j * 16;
        let same = true;
        for (let n = 0; n < 16; n++) if (poses[at + n] !== data[k + n]) { same = false; break; }
        if (same) return 0;
        const near = (poses[at + 12] - data[k + 12]) ** 2 + (poses[at + 13] - data[k + 13]) ** 2 +
            (poses[at + 14] - data[k + 14]) ** 2 < 4;
        before.fromArray(poses, at);
        for (let n = 0; n < 16; n++) poses[at + n] = data[k + n];
        if (!held.known || !near || moveCount >= maxMoves) return 0;
        now.fromArray(data, k);
        if (!now.determinant()) return 0;
        const m = before.multiply(now.invert()).elements;
        if (moveCount * 12 + 12 > moves.length) {
            const larger = new Float32Array(moves.length * 2);
            larger.set(moves);
            moves = larger;
        }
        const o = moveCount++ * 12;
        for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) moves[o + r * 4 + c] = m[c * 4 + r];
        return moveCount;
    }
    function cloud(kind, x, y, z, w, h, d, opacity, age = 0, steam = 0, flash = 1, phase = 0) {
        if (w <= 0 || h <= 0 || d <= 0 || opacity < (kind === 0 ? 0.0001 : 0.006)) return;
        bounds.center.set(x, y, z);
        bounds.radius = kind === 6 ? Math.hypot(w, h, d) : Math.max(w, h, d) * 1.2;
        if (!camera.intersectsSphere(bounds)) return;
        const v = clouds[lists.volumes.length] ??= [];
        v[0] = x; v[1] = y; v[2] = z; v[3] = kind;
        v[4] = w; v[5] = h; v[6] = d; v[7] = opacity;
        v[8] = age; v[9] = steam; v[10] = flash; v[11] = phase;
        lists.volumes.push(v);
    }
    // Scene traversal is parent-first. Cache local transforms only while
    // a branch stays visible and attached to the same parent. A changed
    // parent forces every child, including manually composed matrices.
    const poses = new WeakMap();
    let frame = 0;
    function visit(node, hud, mat, moved) {
        if (!node.visible) return;
        const { position: p, quaternion: q, scale: s, children } = node;
        if (!children.length && !node.isPointLight &&
            (!node.material?.visible || (node.isInstancedMesh && !node.count))) return;
        if (!moved && node.matrixAutoUpdate && node.matrixWorldAutoUpdate) {
            let pose = poses.get(node);
            if (!pose) {
                pose = { p: p.clone(), q: q.clone(), s: s.clone() };
                poses.set(node, pose);
            }
            moved = node.matrixWorldNeedsUpdate || pose.frame !== frame - 1 || pose.parent !== node.parent ||
                !p.equals(pose.p) || !q.equals(pose.q) || !s.equals(pose.s);
            pose.frame = frame;
            if (moved) {
                pose.parent = node.parent;
                pose.p.copy(p);
                pose.q.copy(q);
                pose.s.copy(s);
            }
        } else moved = true;
        if (moved) node.updateWorldMatrix(false, false, true);
        collect(node, hud, mat);
        for (let i = 0; i < children.length; i++) visit(children[i], hud, mat, moved);
    }
    const paneBounds = new WeakMap();
    let projection, depthAxis, shadows;
    function alpha(item, node, center) {
        const m = node.material;
        item.order = node.renderOrder;
        item.sequence = lists.transparent.length;
        item.additive = m.blending === AdditiveBlending;
        item.doubleSided = m.side === DoubleSide;
        // Perspective clip W is forward distance. Orthographic cameras
        // instead have constant W and monotonically increasing clip Z.
        const v = projection, k = depthAxis;
        item.depth = v[k] * center.x + v[k + 4] * center.y + v[k + 8] * center.z + v[k + 12];
        lists.transparent.push(item);
    }
    function translucent(item, node) {
        const g = node.geometry, pos = g.attributes.position;
        // Each facade batch packs one box per pane. Preserve its immutable
        // index offsets for excavation. Cleared boxes must never reappear.
        if (node.material.userData.windowGlass && !node.isInstancedMesh && g.index &&
            g.index.count * 2 === pos.count * 3 && item.offset % 36 === 0 && item.length % 36 === 0) {
            let panes = paneBounds.get(g);
            if (!panes || panes.version !== pos.version) {
                panes = { version: pos.version, boxes: [] };
                for (let j = 0; j < pos.count; j += 24) {
                    const lo = new Vector3(Infinity, Infinity, Infinity), hi = new Vector3(-Infinity, -Infinity, -Infinity);
                    for (let n = j; n < j + 24; n++) {
                        point.fromBufferAttribute(pos, n);
                        lo.min(point);
                        hi.max(point);
                    }
                    const radius = lo.distanceTo(hi) / 2;
                    panes.boxes.push(new Sphere(lo.lerp(hi, 0.5), radius));
                }
                paneBounds.set(g, panes);
            }
            for (let j = item.offset; j < item.offset + item.length; j += 36) {
                if (!g.index.array[j + 2]) continue;
                bounds.copy(panes.boxes[j / 36]).applyMatrix4(node.matrixWorld);
                if (node.frustumCulled && !camera.intersectsSphere(bounds)) continue;
                const pane = Object.assign(items[itemCount++] ??= {}, item);
                pane.offset = j;
                pane.length = 36;
                alpha(pane, node, bounds.center);
            }
            return;
        }
        if (node.isInstancedMesh && (node.instanceColor || node.material.userData.windowGlass)) {
            if (!g.boundingSphere) g.computeBoundingSphere();
            for (let j = 0; j < item.instances; j++) {
                node.getMatrixAt(j, transform);
                // Cull the individual panes and foam before sorting their draw calls.
                bounds.copy(g.boundingSphere).applyMatrix4(transform).applyMatrix4(node.matrixWorld);
                if (!camera.intersectsSphere(bounds)) continue;
                const one = Object.assign(items[itemCount++] ??= {}, item);
                one.start += j;
                one.instances = 1;
                alpha(one, node, bounds.center);
            }
            return;
        }
        // Single-colour ripples and exhaust retain a single instanced draw.
        const source = node.isInstancedMesh ? node : g;
        if (!source.boundingSphere) source.computeBoundingSphere();
        alpha(item, node, point.copy(source.boundingSphere.center).applyMatrix4(node.matrixWorld));
    }
    function collect(node, hud, mat) {
        if (node.isPointLight) {
            if (node.intensity > 0.001 && !hud) lists.lamps.push(node);
            return;
        }
        const g = node.geometry, m = node.material;
        if (!g || !m?.visible || (!node.count && node.isInstancedMesh)) return;
        const u = m.uniforms;
        if (follow && node.userData.torches) {
            // A flame this small needs a much denser gas to be as bright.
            for (const p of node.userData.torches) cloud(2, p.x, p.y + 0.15, p.z, 0.17, 0.4, 0.17, 12, 0, 1);
            return;
        }
        if (node.name === 'smoke-screen') {
            const r = node.scale.x, { x, y, z } = node.position;
            cloud(0, x, y, z, r, r, r, node.userData.density ?? 1);
            return;
        }
        if (m.defines?.JET) {
            const a = node.instanceMatrix.array, states = node.instanceColor.array;
            // A jet uses params.xyz for its full displacement and w for time.
            // Store the clipped-tip bit above one to keep the opacity gate open.
            for (let j = 0; j < node.count; j += m.defines.INTERVALS) {
                const k = j * 16, dx = a[k + 8], dy = a[k + 9], dz = a[k + 10];
                const r = jetBase + jetSlope * Math.hypot(dx, dy, dz);
                cloud(6, a[k + 12] + dx * 0.5, a[k + 13] + dy * 0.5, a[k + 14] + dz * 0.5,
                    Math.abs(dx) * 0.5 + r, Math.abs(dy) * 0.5 + r, Math.abs(dz) * 0.5 + r,
                    1 + states[j * 3 + 1], dx, dy, dz, states[j * 3]);
            }
            return;
        }
        if (u?.sustained) {
            const { x, y, z } = node.position;
            if (m.defines.DUST || m.defines.DRIFT) {
                const a = node.instanceMatrix.array;
                // Ambient gusts use the three extra parameters for albedo.
                // The native volume pass marches each ellipsoid only once.
                const tint = u.tint?.value;
                for (let j = 0; j < node.count; j += m.defines.INTERVALS) {
                    const k = j * 16;
                    cloud(tint ? 5 : 3, x + a[k + 12], y + a[k + 13], z + a[k + 14],
                        a[k], a[k + 5], a[k + 10], u.opacity.value, tint?.r ?? u.age.value, tint?.g, tint?.b);
                }
            } else {
                const s = node.scale;
                // Fire and blast volumes use params.w for the fuel flag. Jets use it for time.
                cloud(u.sustained.value ? 2 : 1, x, y, z, s.x, s.y, s.z, u.opacity.value,
                    u.age.value, 0, u.flash.value, u.fuel.value);
            }
            return;
        }
        if (node.isPoints) {
            // Painted halos, the points without a colour, give way to traced air.
            if (follow && !m.color) return;
            const attr = g.attributes.position;
            const total = Math.min(attr.count, g.drawRange.count);
            for (let j = 0; j < total; j++) {
                point.fromBufferAttribute(attr, j).applyMatrix4(node.matrixWorld);
                if (!camera.containsPoint(point)) continue;
                const c = m.color;
                sprite(0, c ? m.size * 0.39 : 0.92,
                    c?.r ?? 2.4, c?.g ?? 1.12, c?.b ?? 0.33, c ? m.opacity : 0.32);
            }
            return;
        }
        if (node.name === 'vt-flash-haze') {
            const matrix = node.instanceMatrix.array;
            for (let j = 0; j < node.count * 16; j += 16) {
                const power = matrix[j + 5];
                point.fromArray(matrix, j + 12).applyMatrix4(node.matrixWorld);
                sprite(+hud, matrix[j] * 0.5,
                    power > 0 ? 2.8 : 0.38, power > 0 ? 1.34 : 0.36, 0.27, Math.abs(power));
            }
            return;
        }
        // Waves and glints belong to the water surface here. Their painted
        // dashes serve only WebGL.
        if (node.userData.painted) return;
        // Sky is procedural. Window plumes are integrated from the original
        // fire sources once, rather than replaying their WebGL slice meshes.
        if (m.isShaderMaterial && !u?.bulbs) return;
        if (!g.attributes.position?.count || !g.drawRange.count || g.index?.count === 0) return;
        let visible = true, cast = shadows && !hud && node.castShadow;
        if (!hud && node.frustumCulled) {
            if (node.isInstancedMesh) {
                if (!node.boundingSphere) node.computeBoundingSphere();
                bounds.copy(node.boundingSphere);
            } else {
                if (!g.boundingSphere) g.computeBoundingSphere();
                bounds.copy(g.boundingSphere);
            }
            bounds.applyMatrix4(node.matrixWorld);
            visible = camera.intersectsSphere(bounds);
            cast = cast && shadow.intersectsSphere(bounds);
            // Wide, flat batches have oversized spheres. Cuts only remove indices.
            if ((visible || cast) && g.userData.boxes && !node.isInstancedMesh && node.matrixWorld.equals(identity)) {
                if (!g.boundingBox) g.computeBoundingBox();
                visible = visible && camera.intersectsBox(g.boundingBox);
                cast = cast && shadow.intersectsBox(g.boundingBox);
            }
            if (!visible && !cast) return;
        }
        if (node.userData.uniformPart && !hud && !m.transparent && !m.map && g.index) {
            const mask = +visible | (cast ? 2 : 0), key = g.id * 4 + mask;
            let group = batches.get(key);
            if (!group) {
                group = groups[used++] ??= { nodes: [], item: { offset: 0 } };
                group.mask = mask;
                batches.set(key, group);
            }
            group.nodes.push(node);
            return;
        }
        const instances = node.isInstancedMesh ? node.count : 1;
        const item = items[itemCount++] ??= {};
        item.record = cache.get(g);
        item.node = node;
        item.instances = instances;
        item.start = count;
        item.map = m.map;
        item.lines = node.isLineSegments;
        item.offset = g.drawRange.start;
        item.length = Math.min((g.index?.count ?? g.attributes.position.count) - item.offset, g.drawRange.count);
        if (cast) lists.shade.push(item);
        if (visible) {
            if (hud) lists.hands.push(item);
            else if (!m.transparent || (m.depthWrite && m.alphaTest && m.opacity === 1)) {
                lists.solid.push(item);
                // Only geometry guaranteed to cover every rasterised pixel
                // can hide fragments. Printed cutouts need their alpha test.
                if (!m.map && !m.alphaTest && !item.lines) lists.occluders.push(item);
            } else translucent(item, node);
        }
        const kind = m.userData.windowGlass ? 4 : m.map ? 2 : m.isMeshPhongMaterial ? 3 : m === mat || u?.bulbs ? 1 : 0;
        const c = m.color, e = m.emissive, rgb = node.instanceColor?.array;
        // Street effects already carry world-space matrices. Bypass the
        // read/multiply/write trip for each chip, puddle tile and particle.
        const direct = node.isInstancedMesh && node.matrixWorld.equals(identity) && node.instanceMatrix.array;
        for (let j = 0; j < instances; j++) {
            const k = next();
            if (direct) {
                for (let n = 0; n < 16; n++) data[k + n] = direct[j * 16 + n];
            } else if (node.isInstancedMesh) {
                node.getMatrixAt(j, transform);
                transform.premultiply(node.matrixWorld).toArray(data, k);
            } else node.matrixWorld.toArray(data, k);
            data[k + 16] = (c?.r ?? 1) * (rgb?.[3 * j] ?? 1);
            data[k + 17] = (c?.g ?? 1) * (rgb?.[3 * j + 1] ?? 1);
            data[k + 18] = (c?.b ?? 1) * (rgb?.[3 * j + 2] ?? 1);
            data[k + 19] = m.opacity;
            data[k + 20] = kind;
            data[k + 21] = +(!!m.isMeshBasicMaterial || !!node.isLineSegments);
            // Negative marks water sheets and foam for the ray-traced level;
            // only painted materials read this value elsewhere.
            data[k + 22] = m.userData.liquid ? -1 : m.userData.foam ? -2 : m.metalness ?? 0;
            data[k + 23] = +hud;
            data[k + 24] = e?.r ?? 0;
            data[k + 25] = e?.g ?? 0;
            data[k + 26] = e?.b ?? 0;
            // Crowds of particles keep no trail: their instances change places.
            data[k + 27] = follow && visible && (instances === 1 || (node.castShadow && instances <= 256)) ?
                trail(node, k, j, instances) : 0;
        }
    }
    return (scene, overlay, world, mat, vp, lightVP, eye, t, moving = false) => {
        for (const list of Object.values(lists)) if (Array.isArray(list)) list.length = 0;
        spriteCounts[0] = spriteCounts[1] = itemCount = count = moveCount = 0;
        follow = moving;
        projection = vp.elements;
        depthAxis = projection[15] === 0 ? 3 : 2;
        camera.setFromProjectionMatrix(vp);
        shadows = !!lightVP;
        if (shadows) shadow.setFromProjectionMatrix(lightVP);
        batches.clear();
        used = 0;
        frame++;
        visit(scene, false, mat, false);
        flushUniforms();
        visit(overlay, true, mat, false);
        lists.transparent.sort((a, b) => a.order - b.order || a.additive - b.additive ||
            (!a.additive && b.depth - a.depth) || a.sequence - b.sequence);
        for (const fire of world.openings) {
            const { x, y, z, size: r, nx, nz, steam } = fire;
            if (!steam) cloud(2, x + nx * r * 0.56, y + r * 0.88, z + nz * r * 0.56, r, r * 1.47, r, 1.8);
            for (let j = 0; j < 3; j++) {
                const q = (j + 0.5) / 3;
                const radius = r * (0.88 + q * 1.48);
                cloud(4, x + nx * r + r * q * q * 2.7, y + (q * 8.6 + 0.71) * r,
                    z + nz * r + r * q * q * 1.1, radius, 2.46 * r, radius, (1.14 - q) * 0.86, t, +!!steam);
            }
        }
        const distance = c => (c[0] - eye.x) ** 2 + (c[1] - eye.y) ** 2 + (c[2] - eye.z) ** 2;
        lists.volumes.sort((a,b) => distance(b) - distance(a));
        // A distant strike still lights the visible skyline in streets
        // with more lamps than fit in the frame uniform.
        lists.lamps.sort((a,b) => Number(!!b.userData.blast) - Number(!!a.userData.blast) ||
            a.position.distanceToSquared(eye) - b.position.distanceToSquared(eye));
        lists.first = count;
        // Do not retain retired geometry or print maps in unused draw slots.
        items.length = itemCount;
        for (let layer = 0; layer < 2; layer++) for (let i = 0; i < spriteCounts[layer]; i++) {
            const s = sprites[layer][i], k = next();
            data[k + 12] = s[0]; data[k + 13] = s[1]; data[k + 14] = s[2]; data[k + 15] = 1;
            data[k + 16] = s[4]; data[k + 17] = s[5]; data[k + 18] = s[6]; data[k + 19] = s[7];
            data[k + 20] = s[3]; data[k + 23] = layer;
        }
        lists.sprites = spriteCounts[0];
        lists.overlay = spriteCounts[1];
        lists.data = data.subarray(0, count * 28);
        lists.moves = moves.subarray(0, moveCount * 12);
        return lists;
    };
}
