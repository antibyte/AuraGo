/* Aura Drift - landmarks (one huge decorative model per biome) and the cocoon cars beside the
   spider's waiting spots. Placement is pure (node tested); the GLBs come from the optional pack
   /3d/aura-drift/landmarks-v1/ and a model that fails to load is simply left out. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const PACK = '/3d/aura-drift/landmarks-v1/';
    const LANDMARKS = {
        alpine: { id: 'cuckoo_clock', height: 26, radius: 11.8, motion: 'none' },
        desert: { id: 'longhorn_skull', height: 14, radius: 16.3, motion: 'none' },
        harbour: { id: 'sea_serpent', height: 16, radius: 12.3, motion: 'bob', water: true },
        salt: { id: 'retro_rocket', height: 36, radius: 18.4, motion: 'none' },
        forest: { id: 'giant_snail', height: 15, radius: 11.4, motion: 'breathe' },
        industry: { id: 'scrap_robot', height: 30, radius: 20.3, motion: 'none' },
        glacier: { id: 'snowman', height: 24, radius: 8, motion: 'none' },
        metro: { id: 'lucky_cat', height: 22, radius: 9, motion: 'none' }
    };
    const COCOON = { id: 'cocoon_car', height: 1.8, radius: 2.6 };
    AD.LANDMARKS = { biomes: LANDMARKS, cocoon: COCOON, pack: PACK };

    function wrapDist(a, b, length) {
        const d = Math.abs(a - b) % length;
        return Math.min(d, length - d);
    }
    function others(track) {
        const out = typeof AD.furnitureProps === 'function' ? AD.furnitureProps(track).slice() : [];
        if (typeof AD.petDecorPlacements === 'function') out.push(...AD.petDecorPlacements(track));
        return out;
    }
    function groundAt(track, x, y) {
        return typeof AD.groundHeight === 'function' ? AD.groundHeight(track, track.biomeId, x, y) : 0;
    }
    const ring = (x, y, r) => [[x, y], [x + r, y], [x - r, y], [x, y + r], [x, y - r]];
    function distToTrack(track, x, y) {
        let best = Infinity;
        for (const smp of track.samples) {
            const dx = smp.x - x, dy = smp.y - y, d = dx * dx + dy * dy;
            if (d < best) best = d;
        }
        return Math.sqrt(best);
    }

    /* Cocoons: two beside the waiting spot on one side, one on the other, beyond the spider's corridor. */
    const cocoonCache = new WeakMap();
    AD.cocoonPlacements = function (track) {
        if (cocoonCache.has(track)) return cocoonCache.get(track);
        const out = [];
        cocoonCache.set(track, out);
        const spot = typeof AD.spiderSpot === 'function' ? AD.spiderSpot(track) : null;
        if (spot === null) return out;
        const taken = others(track), harbour = track.biomeId === 'harbour';
        const slots = [[1, -4.5, 0], [1, 3.5, 2.2], [-1, 0.5, 0]];
        slots.forEach((slot, i) => {
            for (let attempt = 0; attempt < 6; attempt++) {
                const p = AD.pointAt(track, spot + slot[1] + (attempt % 2 ? 1 : -1) * attempt * 1.5);
                const off = slot[0] * (p.halfWidth + 13 + 7 + slot[2] + attempt * 2.5);
                const x = p.x + p.nx * off, y = p.y + p.ny * off;
                if (distToTrack(track, x, y) < p.halfWidth + COCOON.radius + 6) continue;
                if (harbour && AD.propSide?.(track, 'harbour', x, y) === 'water') continue;
                if (taken.concat(out).some(o => Math.hypot(o.x - x, o.y - y) < COCOON.radius + o.r + 2)) continue;
                const z = groundAt(track, x, y);
                if (!Number.isFinite(z) || (harbour && z < -1)) continue;
                out.push({ id: COCOON.id, cocoon: true, reserved: true, furniture: true, x, y, z, s: spot, r: COCOON.radius, h: COCOON.height,
                    yaw: Math.atan2(-p.ty, p.tx) + [0.35, -0.5, 0.9][i] });
                return;
            }
        });
        return out;
    };

    /* Landmarks: one at the end of the longest straight, a second one on long tracks. */
    const landmarkCache = new WeakMap();
    AD.landmarkPlacements = function (track) {
        if (landmarkCache.has(track)) return landmarkCache.get(track);
        const spec = LANDMARKS[track.biomeId], out = [];
        landmarkCache.set(track, out);
        if (!spec) return out;
        const length = track.length, taken = others(track).concat(AD.cocoonPlacements(track));
        const windows = AD.straightWindows(track, 100).sort((a, b) => (b.to - b.from) - (a.to - a.from));
        const R = spec.radius;
        function tryAt(s) {
            const p = AD.pointAt(track, s), q = AD.pointAt(track, s + 60);
            const turn = p.tx * q.ty - p.ty * q.tx;
            const outer = turn > 0 ? -1 : 1;
            for (const dist of [15, 25, 35, 45]) {
                for (const side of [outer, -outer]) {
                    const off = side * (p.halfWidth + R + dist), x = p.x + p.nx * off, y = p.y + p.ny * off;
                    if (distToTrack(track, x, y) < R + 14) continue;
                    if (taken.concat(out).some(o => Math.hypot(o.x - x, o.y - y) < R + o.r + 4)) continue;
                    const heights = ring(x, y, R * 0.6).map(c => groundAt(track, c[0], c[1]));
                    if (!heights.every(Number.isFinite)) continue;
                    let z;
                    if (spec.water) {
                        if (ring(x, y, R * 0.7).some(c => AD.propSide?.(track, 'harbour', c[0], c[1]) !== 'water')) continue;
                        z = AD.HARBOUR_WATER_Y - 0.3;
                    } else {
                        const lowest = Math.min(...heights);
                        if (lowest < -1 || Math.max(...heights) - lowest > Math.max(3, R * 0.45)) continue;
                        z = lowest - 0.4;
                    }
                    /* The front looks back along the road towards the approaching driver. */
                    const fx = -side * p.nx * 0.55 - p.tx * 0.83, fy = -side * p.ny * 0.55 - p.ty * 0.83;
                    return { id: spec.id, landmark: true, reserved: true, furniture: true, x, y, z, s, side, r: R, h: spec.height,
                        motion: spec.motion, water: !!spec.water, yaw: Math.atan2(-fy, fx) };
                }
            }
            return null;
        }
        function find(anchors, avoid) {
            for (const base of anchors) {
                for (let shift = 0; shift <= 150; shift += 30) {
                    for (const d of shift ? [-shift, shift] : [0]) {
                        const s = ((base + d) % length + length) % length;
                        if (wrapDist(s, 0, length) < 30 || (avoid !== undefined && wrapDist(s, avoid, length) < 600)) continue;
                        const hit = tryAt(s);
                        if (hit) return hit;
                    }
                }
            }
            return null;
        }
        const ends = windows.map(w => w.to - 10);
        const first = find(ends.length ? ends : [length * 0.5]);
        if (!first) return out;
        out.push(first);
        if (length >= 2600) {
            const sweep = [];
            for (let k = 0; k < 24; k++) sweep.push(first.s + 600 + k * (length - 1200) / 24);
            const second = find(ends.slice(1).concat(sweep), first.s);
            if (second) out.push(second);
        }
        return out;
    };

    function disposeTemplate(root) {
        const geometries = new Set(), materials = new Set(), textures = new Set();
        root.traverse(o => {
            if (o.geometry) geometries.add(o.geometry);
            for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) materials.add(m);
        });
        for (const m of materials) for (const value of Object.values(m)) if (value && value.isTexture) textures.add(value);
        for (const g of geometries) g.dispose();
        for (const m of materials) m.dispose();
        for (const t of textures) { t.dispose(); if (t.image && typeof t.image.close === 'function') t.image.close(); }
    }
    AD.disposeGltfTemplate = disposeTemplate;

    AD.createLandmarks = function (T, scene, track, quality, ground) {
        if (!T.GLTFLoader || !AD.assets || !AD.assets.fetchBytes || !AD.assets.fetchJson) return null;
        const placements = AD.landmarkPlacements(track), cocoons = AD.cocoonPlacements(track), group = new T.Group();
        group.name = 'landmarks'; scene.add(group);
        const templates = [], actors = [], instanced = [];
        const groundRay = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0), 0, 20000);
        let disposed = false, failed = 0, loaded = 0, clock = 0, glq = quality, reducedNow = false;
        const lowest = (x, y, r) => {
            if (!ground) return null;
            ground.updateWorldMatrix(true, true);
            let low = Infinity;
            for (const c of ring(x, y, r)) {
                groundRay.ray.origin.set(c[0], 10000, c[1]);
                const hit = groundRay.intersectObject(ground, true)[0];
                if (hit) low = Math.min(low, hit.point.y);
            }
            return Number.isFinite(low) ? low : null;
        };

        async function loadModel(manifest, kind, id) {
            const entry = manifest[kind] && manifest[kind][id];
            if (!entry || typeof entry.file !== 'string' || !/^[a-z_]+\.glb$/.test(entry.file)) throw new Error('Missing manifest entry ' + id);
            const bytes = await AD.assets.fetchBytes(PACK + entry.file);
            if (disposed) return null;
            const gltf = await new T.GLTFLoader().parseAsync(bytes, '');
            const root = gltf.scene;
            if (disposed) { disposeTemplate(root); return null; }
            const node = root.getObjectByName((kind === 'landmarks' ? 'landmark-' : 'decor-') + id);
            if (!node) { disposeTemplate(root); throw new Error('Missing node ' + id); }
            return { root, node };
        }

        function addLandmark(model, placement, index) {
            const holder = new T.Group(), body = model.node.clone(true);
            body.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
            const low = placement.water ? null : lowest(placement.x, placement.y, placement.r * 0.6);
            const z = low === null ? placement.z : low - 0.4;
            holder.name = 'landmark-' + placement.id;
            holder.position.set(placement.x, z, placement.y);
            holder.rotation.y = placement.yaw; holder.add(body); group.add(holder);
            actors.push({ holder, placement, baseY: z, index, phase: index * 2.1 });
        }

        function addCocoons(model, list) {
            const source = [];
            model.root.updateMatrixWorld(true);
            model.node.traverse(o => { if (o.isMesh && !source.length) source.push(o); });
            if (!source.length) throw new Error('Cocoon has no mesh');
            const mesh = source[0], local = new T.Matrix4().copy(mesh.matrixWorld);
            const inst = new T.InstancedMesh(mesh.geometry, mesh.material, list.length);
            const m = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), one = new T.Vector3(1, 1, 1);
            list.forEach((c, i) => {
                const low = lowest(c.x, c.y, c.r * 0.6);
                m.compose(new T.Vector3(c.x, (low === null ? c.z : low) + 0.02, c.y), q.setFromAxisAngle(up, c.yaw), one).multiply(local);
                inst.setMatrixAt(i, m);
            });
            inst.name = 'cocoon-cars'; inst.castShadow = false; inst.receiveShadow = false; inst.instanceMatrix.needsUpdate = true;
            group.add(inst); instanced.push(inst);
        }

        const ready = (async () => {
            const wanted = [...new Set(placements.map(p => p.id))];
            let manifest;
            try {
                manifest = await AD.assets.fetchJson(PACK + 'manifest.json');
                if (!manifest || manifest.version !== 1) throw new Error('Invalid landmark manifest');
            } catch (_) { failed += wanted.length + (cocoons.length ? 1 : 0); return; }
            if (disposed) return;
            /* The pack may list only some models; an unlisted one is left out without counting as a failure. */
            const ids = wanted.filter(id => manifest.landmarks && manifest.landmarks[id]);
            await Promise.allSettled(ids.map(async id => {
                try {
                    const model = await loadModel(manifest, 'landmarks', id);
                    if (!model) return;
                    templates.push(model.root);
                    placements.forEach((p, i) => { if (p.id === id) addLandmark(model, p, i); });
                    loaded++;
                } catch (_) { failed++; }
            }));
            if (!cocoons.length || disposed || !(manifest.decor && manifest.decor[COCOON.id])) return;
            try {
                const model = await loadModel(manifest, 'decor', COCOON.id);
                if (!model) return;
                templates.push(model.root);
                addCocoons(model, cocoons);
                loaded++;
            } catch (_) { failed++; }
        })();

        return {
            ready,
            update(pose, race, dt, reduced) {
                if (disposed) return;
                reducedNow = !!reduced;
                if (!reduced && dt > 0) clock += Math.min(dt, 0.05);
                const limit = glq && glq.triangles <= 250000 ? 1 : 2;
                for (const a of actors) {
                    const dx = a.placement.x - pose.eye[0], dz = a.placement.y - pose.eye[2];
                    a.holder.visible = a.index < limit && Math.hypot(dx, dz) < 1400;
                    if (!a.holder.visible) continue;
                    const motion = a.placement.motion, k = reduced ? 0 : Math.sin(clock * 0.9 + a.phase);
                    if (motion === 'bob') {
                        a.holder.position.y = a.baseY + k * 0.35;
                        a.holder.rotation.z = k * 0.012;
                    } else if (motion === 'breathe') {
                        a.holder.scale.set(1 + k * 0.01, 1 + k * 0.025, 1 + k * 0.01);
                    }
                }
            },
            setQuality(next) { glq = next; },
            stats() {
                return {
                    loaded, failed, total: actors.length + instanced.reduce((n, m) => n + m.count, 0), reduced: reducedNow,
                    placements: placements.map(p => ({ id: p.id, x: p.x, y: p.y, z: p.z, s: p.s })),
                    cocoons: cocoons.map(p => ({ id: p.id, x: p.x, y: p.y, z: p.z, s: p.s }))
                };
            },
            dispose() {
                if (disposed) return;
                disposed = true;
                for (const inst of instanced) inst.dispose();
                for (const template of templates) disposeTemplate(template);
                actors.length = templates.length = instanced.length = 0; group.removeFromParent(); group.clear();
            }
        };
    };
})();
