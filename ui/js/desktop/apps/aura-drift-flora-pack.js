/* Aura Drift - the detailed flora pack: hero trees, shrubs and cacti.
 *
 * Pure part (node tested): AD.FLORA_PACK, AD.floraPackPlacements, AD.floraPackBudget, AD.floraPackRadius.
 * Three part: AD.createFloraPack(T, scene, track, quality, ground) -> { ready, update(pose, race, dt, reduced), setQuality(q), stats(), dispose() }.
 *
 * The pack holds thirteen image-to-3D plants (eight trees, three shrubs, two cacti) with their own WebP
 * texture. They stand beside the cheap scatter plants of the biome kits and read as the same game, but with
 * real plant structure: visible branching, leaf and needle clusters instead of spheres. One model is loaded
 * per id the track needs; a model that fails to load is left out and the rest still stand.
 *
 * The pack is optional: without it the track keeps its cheap scatter plants and the race runs unchanged.
 *
 * The layer is budget bound: only a handful of the detailed plants fit around the driver at once. The
 * plant that does not fit marks the cut, and every plant fades in from that cut, so the trees
 * materialise out of the haze instead of standing in the middle of the road out of nothing.
 */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const PACK = '/3d/aura-drift/flora-v1/';

    /* The roster of the pack: kind, height in metres, footprint radius and triangle count. The numbers are
       the ones the pack manifest carries, so the runtime and the pack never disagree. */
    const PLANTS = {
        alpine_spruce: { kind: 'tree', height: 14.0, radius: 6.7, triangles: 14000 },
        alpine_larch: { kind: 'tree', height: 13.0, radius: 4.7, triangles: 14000 },
        forest_oak: { kind: 'tree', height: 12.0, radius: 7.5, triangles: 14000 },
        forest_rowan: { kind: 'tree', height: 9.0, radius: 3.2, triangles: 14000 },
        desert_acacia: { kind: 'tree', height: 9.0, radius: 5.4, triangles: 14000 },
        desert_palo_verde: { kind: 'tree', height: 8.0, radius: 4.4, triangles: 14000 },
        harbour_willow: { kind: 'tree', height: 11.0, radius: 6.6, triangles: 14000 },
        industry_poplar: { kind: 'tree', height: 16.0, radius: 2.6, triangles: 14000 },
        metro_olive_topiary: { kind: 'shrub', height: 2.6, radius: 1.4, triangles: 6000 },
        alpine_juniper: { kind: 'shrub', height: 1.6, radius: 1.4, triangles: 6000 },
        salt_saltbush: { kind: 'shrub', height: 1.3, radius: 0.8, triangles: 6000 },
        desert_candelabra_cactus: { kind: 'cactus', height: 4.6, radius: 2.0, triangles: 12000 },
        desert_barrel_cactus: { kind: 'cactus', height: 1.2, radius: 0.9, triangles: 8000 }
    };

    /* Which plants stand on which track. The same assignment the roster of assets/aura-drift/flora/flora.json
       makes: every biome gets at least one tree, the deserts get cacti, the city gets its topiary. */
    const BIOMES = {
        alpine: ['alpine_spruce', 'alpine_larch', 'alpine_juniper'],
        glacier: ['alpine_spruce', 'alpine_juniper'],
        forest: ['forest_oak', 'forest_rowan'],
        desert: ['desert_acacia', 'desert_palo_verde', 'desert_candelabra_cactus', 'desert_barrel_cactus'],
        harbour: ['harbour_willow', 'salt_saltbush'],
        industry: ['industry_poplar'],
        metro: ['metro_olive_topiary'],
        salt: ['desert_acacia', 'desert_barrel_cactus', 'salt_saltbush']
    };
    AD.FLORA_PACK = { pack: PACK, plants: PLANTS, biomes: BIOMES };

    /* How far beyond the road edge a plant stands, by kind. The trees keep their distance from the asphalt,
       the shrubs and the cacti hug the verge. This band is the near field the detailed plants own: the cheap
       kit models wait far behind it, where nobody sees the difference any more. */
    const BANDS = { tree: [8, 34], shrub: [5, 15], cactus: [6, 22] };
    /* The slot spacing along the track, per biome: the forest is dense, the salt flats stay bare. */
    const STEPS = { alpine: 34, glacier: 46, forest: 28, desert: 40, harbour: 38, industry: 40, metro: 34, salt: 46 };
    const MAX_SLOTS = 128;

    /* ---- how a plant comes into the picture ---------------------------------------------------- */
    /* The budget of the layer is small: a tree costs 14 000 triangles, so only a handful of them
       stand around the driver at once. The plant that does not fit any more marks the cut, and
       every plant fades in from that cut: the plant that enters the budget is invisible and
       materialises on its way in. Nothing ever stands in the middle of the road out of nothing.
       FADE_SOLID is the distance inside which a plant stands completely solid, FADE_MIN and
       FADE_MAX bound the ramp when the cut lies very close or very far away. */
    const FADE_SOLID = 38, FADE_MIN = 16, FADE_MAX = 90;

    /* ---- the triangle budget and the draw radius ------------------------------------------------ */
    /* The ground cover takes 15 % of the tier's triangles. The detailed plants are the expensive layer and
       get a share of their own: a tree costs 14 000 triangles, so that is a handful of trees at high. The
       cheap kit models that left the near field gave the room this share needed. */
    AD.floraPackBudget = function (glq) {
        const t = (glq && glq.triangles) || 250000;
        return Math.max(6000, Math.floor(t * 0.13));
    };
    /* How far the plants are drawn: a share of the tier's prop radius, so the detail tiers see more. */
    AD.floraPackRadius = function (glq) {
        const r = (glq && glq.propRadius) || 320;
        return Math.max(140, Math.min(420, Math.round(r * 0.7)));
    };

    /* ---- the ground a plant stands on ------------------------------------------------------------ */
    /* The surface the player sees: the rendered terrain triangle, or the road shoulder where that lies above
       the verge. */
    function groundAt(track, biomeId, x, y) {
        if (typeof AD.floraGround === 'function') return AD.floraGround(track, biomeId, x, y, 8);
        if (typeof AD.groundHeight === 'function') return AD.groundHeight(track, biomeId, x, y);
        return 0;
    }

    /* ---- the placements -------------------------------------------------------------------------- */
    const placementCache = new WeakMap();
    AD.floraPackForget = function (track) { placementCache.delete(track); };

    AD.floraPackPlacements = function (track) {
        if (!track) return [];
        if (placementCache.has(track)) return placementCache.get(track);
        const out = [];
        placementCache.set(track, out);
        const ids = BIOMES[track.biomeId];
        if (!ids || !ids.length) return out;
        const biomeId = track.biomeId, length = track.length;
        const rng = AD.rng(AD.hashString(track.id + '/flora-pack/' + (track.seed === undefined ? 0 : track.seed)));

        /* Everything the plants have to keep clear of: spectator stages, trackside furniture, mascots and
           the landmarks. Bridges and the start gantry span the road, so they grow over. */
        const reserved = [];
        const reserve = (items, pad) => {
            for (const o of items || []) {
                if (!o || !isFinite(o.x) || !isFinite(o.y)) continue;
                if (o.bridge || o.name === 'gantry') continue;
                reserved.push({ x: o.x, y: o.y, r: Math.max(0, o.r || 0) + pad });
            }
        };
        reserve(typeof AD.furnitureProps === 'function' ? AD.furnitureProps(track) : null, 2);
        reserve(typeof AD.petDecorPlacements === 'function' ? AD.petDecorPlacements(track) : null, 2);
        reserve(typeof AD.landmarkPlacements === 'function' ? AD.landmarkPlacements(track) : null, 3);
        reserve(typeof AD.roadsideSites === 'function' ? AD.roadsideSites(track) : null, 3);
        /* The textured hero groups are composed; the plants stand around them, not in them. */
        reserve(typeof AD.heroPlacements === 'function' ? AD.heroPlacements(track) : null, 1.5);
        const spiderAt = typeof AD.spiderSpot === 'function' ? AD.spiderSpot(track) : null;

        /* The slots cover the whole lap: a long track spreads them out instead of losing its far half. */
        const step = STEPS[biomeId] || 46;
        const slots = Math.min(MAX_SLOTS, Math.max(20, Math.round(length / step)));
        const gap = length / slots;

        for (let i = 0; i < slots; i++) {
            const s = (i + 0.5) * gap;
            /* The start line and the gantry keep their space. */
            if (Math.min(s, length - s) < 45) continue;
            const p = AD.pointAt(track, s);
            for (const side of [1, -1]) {
                const id = ids[Math.floor(rng() * ids.length) % ids.length];
                const spec = PLANTS[id];
                const band = BANDS[spec.kind];
                const off = p.halfWidth + band[0] + rng() * (band[1] - band[0]);
                const x = p.x + p.nx * side * off, y = p.y + p.ny * side * off;
                /* The band counts from every part of the loop, not only from the stretch the plant
                   was placed on: a track that passes twice must not grow a tree onto the asphalt of
                   the other stretch. */
                if (typeof AD.roadClearance === 'function' && AD.roadClearance(track, x, y) < band[0]) continue;
                /* The harbour has water outside the loop: the plants stand on the quay only. */
                if (biomeId === 'harbour' && typeof AD.propSide === 'function' && AD.propSide(track, biomeId, x, y) !== 'quay') continue;
                /* No steep ground and no cliff edges. */
                if (typeof AD.terrainSlopeAt === 'function') {
                    const sl = AD.terrainSlopeAt(track, biomeId, x, y, 1.5);
                    if (sl.slope > (spec.kind === 'tree' ? 0.6 : 0.8) || sl.span > 6) continue;
                }
                /* The spider sweeps the road and both verges around its spot. */
                if (spiderAt !== null) {
                    const d = Math.abs(s - spiderAt) % length;
                    if (Math.min(d, length - d) < spec.radius + 30) continue;
                }
                /* Clear of stages, furniture, mascots and landmarks. */
                let blocked = false;
                for (const o of reserved) {
                    if (Math.hypot(o.x - x, o.y - y) < o.r + spec.radius * 0.7) { blocked = true; break; }
                }
                if (blocked) continue;
                /* And clear of the other plants: two crowns may not grow into each other. */
                let crowded = false;
                for (const o of out) {
                    if (Math.hypot(o.x - x, o.y - y) < (o.r + spec.radius) * 0.8 + 2) { crowded = true; break; }
                }
                if (crowded) continue;
                const z = groundAt(track, biomeId, x, y);
                if (!isFinite(z)) continue;
                /* The front of the plant looks at the road, so the driver sees the modelled side. */
                const yaw = Math.atan2(-(p.y - y), p.x - x) + (rng() - 0.5) * 0.4;
                const scale = 0.92 + rng() * 0.16;
                out.push({ id, kind: spec.kind, x, y, z, s, side, r: spec.radius, h: spec.height, triangles: spec.triangles, yaw, scale, index: out.length });
            }
        }
        return out;
    };

    /* ---- the three part --------------------------------------------------------------------------- */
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
    const disposeGltf = root => (typeof AD.disposeGltfTemplate === 'function' ? AD.disposeGltfTemplate(root) : disposeTemplate(root));

    AD.createFloraPack = function (T, scene, track, quality, ground) {
        if (!T || !T.GLTFLoader || !AD.assets || !AD.assets.fetchBytes || !AD.assets.fetchJson) return null;
        const placements = AD.floraPackPlacements(track);
        const group = new T.Group();
        group.name = 'flora-pack';
        scene.add(group);
        const templates = [], actors = [];
        const textures = new Set();
        const depthOptions = { colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };
        const depthOnly = new T.MeshBasicMaterial(depthOptions);
        const groundRay = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0), 0, 20000);
        let disposed = false, failed = 0, loaded = 0, visible = 0, triangles = 0, glq = quality;
        let cutDistance = 0, ghosts = 0, rampNow = 0;

        const ring = (x, y, r) => [[x, y], [x + r, y], [x - r, y], [x, y + r], [x, y - r]];
        function lowest(x, y, r) {
            if (!ground) return null;
            ground.updateWorldMatrix(true, true);
            let low = Infinity;
            for (const c of ring(x, y, r)) {
                groundRay.ray.origin.set(c[0], 10000, c[1]);
                const hit = groundRay.intersectObject(ground, true)[0];
                if (hit) low = Math.min(low, hit.point.y);
            }
            return Number.isFinite(low) ? low : null;
        }

        async function loadModel(manifest, id) {
            const entry = manifest.flora && manifest.flora[id];
            if (!entry || typeof entry.file !== 'string' || !/^[a-z_]+\.glb$/.test(entry.file)) throw new Error('Missing manifest entry ' + id);
            const bytes = await AD.assets.fetchBytes(PACK + entry.file);
            if (disposed) return null;
            const gltf = await new T.GLTFLoader().parseAsync(bytes, '');
            const root = gltf.scene;
            if (disposed) { disposeGltf(root); return null; }
            const node = root.getObjectByName('flora-' + id);
            if (!node) { disposeGltf(root); throw new Error('Missing node ' + id); }
            return { root, node };
        }

        /* Trees and shrubs lean in the same gusts as the meadows (AD.atmos, its clock is shared); the only
           own uniform stops it for reduced motion. The depth pass of a fading plant must move with it. */
        const windAmp = { value: 1 }, windy = new WeakSet();
        function sway(mat) {
            if (!AD.atmos || windy.has(mat)) return mat;
            windy.add(mat);
            mat.onBeforeCompile = shader => {
                shader.uniforms.uAtT = AD.atmos.uniforms.uAtT;
                shader.uniforms.uFpAmp = windAmp;
                shader.vertexShader = 'uniform float uAtT, uFpAmp;\n' + AD.atmos.gustGlsl + '\n' + shader.vertexShader.replace('#include <begin_vertex>',
                    '#include <begin_vertex>\n{ float y = max(transformed.y, 0.0); float gw = adGust(modelMatrix[3].xz, uAtT) * uFpAmp;\n' +
                    ' float bend = gw * y * min(y * 0.25, 1.0) * 0.032 + sin(uAtT * 6.0 + position.x * 3.0 + position.z * 2.0) * gw * y * 0.004;\n' +
                    ' mat3 m3 = mat3(modelMatrix); transformed += (vec3(0.83, 0.0, 0.56) * bend * length(m3[0]) * m3) / max(dot(m3[0], m3[0]), 1e-5); }');
            };
            mat.customProgramCacheKey = () => 'agdrift-flora-sway';
            return mat;
        }
        const depthSway = AD.atmos ? sway(new T.MeshBasicMaterial(depthOptions)) : depthOnly;

        function addPlant(model, placement) {
            const holder = new T.Group();
            const body = model.node.clone(true);
            const materials = [], parts = [], meshes = [];
            body.traverse(o => { if (o.isMesh && o.material && !Array.isArray(o.material)) meshes.push(o); });
            for (const mesh of meshes) {
                mesh.castShadow = false; mesh.receiveShadow = true;
                /* A solid plant draws the shared material. A fading one lays down its depth first and then
                   blends its own copy once over the picture: no dither noise and no see-through mess. The
                   texture stays shared, only the material is copied. */
                const cactus = placement.kind === 'cactus';
                const solid = cactus ? mesh.material : sway(mesh.material), ghost = cactus ? solid.clone() : sway(solid.clone());
                ghost.depthWrite = false;
                ghost.blending = T.CustomBlending;
                ghost.blendSrc = T.ConstantAlphaFactor; ghost.blendDst = T.OneMinusConstantAlphaFactor;
                ghost.blendSrcAlpha = T.ZeroFactor; ghost.blendDstAlpha = T.OneFactor;
                const twin = new T.Mesh(mesh.geometry, cactus ? depthOnly : depthSway);
                twin.renderOrder = 49; twin.visible = false;
                mesh.add(twin);
                materials.push(ghost);
                parts.push({ mesh, twin, solid, ghost });
                /* Every texture of the pack goes to the GPU before the first plant stands there. */
                for (const value of Object.values(solid)) if (value && value.isTexture) textures.add(value);
            }
            holder.name = 'flora-' + placement.id;
            holder.userData = { flora: placement.id, kind: placement.kind, s: placement.s, index: placement.index };
            /* The ray hits the rendered terrain, so the plant stands on the surface the player sees. */
            const low = lowest(placement.x, placement.y, placement.r * 0.5);
            holder.position.set(placement.x, low === null ? placement.z : low - 0.05, placement.y);
            holder.rotation.y = placement.yaw;
            holder.scale.setScalar(placement.scale);
            holder.add(body);
            group.add(holder);
            actors.push({ holder, placement, materials, parts, d: 0, fade: 0, ghost: false });
        }
        function setFade(a, fade) {
            const clear = fade < 0.995;
            if (clear) for (const p of a.parts) p.ghost.blendAlpha = fade;
            if (clear === a.ghost) return;
            a.ghost = clear;
            for (const p of a.parts) {
                p.mesh.material = clear ? p.ghost : p.solid;
                p.mesh.renderOrder = clear ? 50 : 0;
                p.twin.visible = clear;
            }
        }
        /* A plant out of the picture keeps its material as it was: it is not drawn at all. */
        function hidePlant(a) { a.holder.visible = false; a.fade = 0; }

        const ready = !placements.length ? Promise.resolve() : (async () => {
            const wanted = [...new Set(placements.map(p => p.id))];
            let manifest;
            try {
                manifest = await AD.assets.fetchJson(PACK + 'manifest.json');
                if (!manifest || manifest.version !== 1) throw new Error('Invalid flora manifest');
            } catch (_) { failed += wanted.length; return; }
            if (disposed) return;
            /* The pack may list only some models; an unlisted one is left out without counting as a failure. */
            const ids = wanted.filter(id => manifest.flora && manifest.flora[id]);
            await Promise.allSettled(ids.map(async id => {
                try {
                    const model = await loadModel(manifest, id);
                    if (!model) return;
                    templates.push(model.root);
                    for (const p of placements) if (p.id === id) addPlant(model, p);
                    loaded++;
                } catch (_) { failed++; }
            }));
        })();

        return {
            ready,
            update(pose, race, dt, reduced) {
                if (disposed) return;
                windAmp.value = reduced ? 0 : 1;
                const eye = pose && pose.eye;
                if (!eye) return;
                const budget = AD.floraPackBudget(glq), radius = AD.floraPackRadius(glq);
                const list = [];
                for (const a of actors) {
                    const d = Math.hypot(a.placement.x - eye[0], a.placement.y - eye[2]);
                    a.d = d;
                    if (d > radius) { hidePlant(a); continue; }
                    list.push(a);
                }
                /* Nearest first: the budget keeps the plants the driver is closest to. The first
                   plant that does not fit any more marks the cut, everything behind it stays out. */
                list.sort((p, q) => p.d - q.d);
                let used = 0, cut = radius;
                for (const a of list) {
                    if (used + a.placement.triangles > budget) { cut = a.d; break; }
                    used += a.placement.triangles;
                }
                /* The fade runs from the cut down to the near field, where a plant stands solid. The
                   plant right at the cut is still invisible, so the layer never pops in: it
                   dissolves out of the haze while the driver comes closer. */
                const ramp = Math.min(FADE_MAX, Math.max(FADE_MIN, cut - FADE_SOLID));
                let shown = 0, tris = 0, fading = 0;
                for (const a of list) {
                    if (a.d >= cut) { hidePlant(a); continue; }
                    const t = Math.max(0, Math.min(1, (cut - a.d) / ramp));
                    const fade = t * t * (3 - 2 * t);
                    if (fade <= 0.02) { hidePlant(a); continue; }
                    a.holder.visible = true;
                    a.fade = fade;
                    setFade(a, fade);
                    if (fade < 0.99) fading++;
                    shown++; tris += a.placement.triangles;
                }
                visible = shown; triangles = tris; cutDistance = cut; ghosts = fading; rampNow = ramp;
            },
            setQuality(next) { glq = next; },
            /* Runs fn with every plant visible, so that a compile pass sees the programs of the plants that are
               hidden right now (skinned LODs, the fog and shadow variants): they would otherwise compile in the
               frame in which the first plant materialises. */
            withAllVisible(fn) {
                const was = actors.map(a => a.holder.visible);
                for (const a of actors) a.holder.visible = true;
                try { return fn(); } finally { actors.forEach((a, i) => { a.holder.visible = was[i]; }); }
            },
            /* Puts the textures of the pack on the GPU before the driver sees a plant: the upload
               of a 1024 square texture costs a frame, and it would land in the frame where the
               plant materialises in front of the camera. */
            warmTextures(gl) {
                if (!gl || typeof gl.initTexture !== 'function') return;
                for (const t of textures) {
                    try { gl.initTexture(t); } catch (_) { /* the frame loop uploads it instead */ }
                }
            },
            stats() {
                return {
                    loaded, failed, total: actors.length, visible, triangles, fading: ghosts,
                    cut: cutDistance, ramp: rampNow,
                    budget: AD.floraPackBudget(glq), radius: AD.floraPackRadius(glq),
                    placements: placements.map(p => ({ id: p.id, x: p.x, y: p.y, z: p.z, s: p.s }))
                };
            },
            dispose() {
                if (disposed) return;
                disposed = true;
                for (const template of templates) disposeGltf(template);
                /* The copies of the materials belong to the plants and are not part of a template. */
                for (const a of actors) for (const m of a.materials) m.dispose();
                depthOnly.dispose();
                if (depthSway !== depthOnly) depthSway.dispose();
                actors.length = templates.length = 0; textures.clear(); group.removeFromParent(); group.clear();
            }
        };
    };
})();
