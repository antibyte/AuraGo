/* Aura Drift - textured hero props per biome.
 *
 * Pure part (node tested): AD.HERO_PACK, AD.heroPlacements, AD.heroBudget.
 * Three part: AD.createHeroes(T, scene, track, quality) -> { ready, update(pose, race, dt, reduced), setQuality(q), stats(), dispose() }.
 *
 * Eight image-to-3D models (assets/aura-drift/heroes) stand in composed groups at the outside of corners:
 * ice spires and ice arches, giant mushrooms and root gates, boulders, hoodoos, salt crystals and pipe stacks.
 * Every model has two levels with their own baked textures and a per vertex bake (red: occlusion, green:
 * thickness). Each level is drawn instanced; instances entering or leaving the picture go through a second
 * instanced mesh that lays down its depth first and then blends once, so nothing pops and nothing dithers.
 *
 * The pack is optional: without it the race runs unchanged.
 */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const PACK = '/3d/aura-drift/heroes-v1/';

    AD.heroesReady = true;

    /* Height, footprint radius (metres at scale 1) and near triangles as in the pack manifest.
       look picks the material, gap how close two members of a group may stand (share of the radii). */
    const PROPS = {
        glacier_ice_spires: { height: 11, radius: 6.0, triangles: 8000, look: 'ice', gap: 0.75 },
        glacier_ice_arch: { height: 9, radius: 8.5, triangles: 8000, look: 'ice', gap: 0.9, feature: true },
        forest_giant_mushrooms: { height: 7, radius: 4.9, triangles: 9000, look: 'mushroom', gap: 0.8 },
        forest_root_gate: { height: 6, radius: 6.0, triangles: 9000, look: 'wood', gap: 0.9, feature: true },
        alpine_boulder: { height: 3.6, radius: 3.0, triangles: 5900, look: 'rock', gap: 0.66 },
        desert_hoodoo: { height: 13, radius: 6.2, triangles: 8000, look: 'rock', gap: 0.9 },
        salt_crystal_cluster: { height: 3, radius: 2.6, triangles: 7000, look: 'salt', gap: 0.7 },
        industry_pipe_stack: { height: 5, radius: 3.0, triangles: 9000, look: 'metal', gap: 1.0, aligned: true }
    };
    /* Group plans per biome, taken in turn along the lap. A member is [id, smallest scale, largest scale]. */
    const spire = ['glacier_ice_spires', 1.1, 1.5], spireS = ['glacier_ice_spires', 0.6, 0.85], arch = ['glacier_ice_arch', 1.15, 1.35];
    const shroom = ['forest_giant_mushrooms', 1.15, 1.5], shroomS = ['forest_giant_mushrooms', 0.6, 0.8], gate = ['forest_root_gate', 1.3, 1.5];
    const rock = ['alpine_boulder', 1.5, 1.8], rockS = ['alpine_boulder', 0.8, 1.2];
    const hoodoo = ['desert_hoodoo', 0.95, 1.35], hoodooS = ['desert_hoodoo', 0.6, 0.8];
    const salt = ['salt_crystal_cluster', 1.6, 2.0], saltS = ['salt_crystal_cluster', 0.8, 1.2];
    const pipe = ['industry_pipe_stack', 1.15, 1.45], pipeS = ['industry_pipe_stack', 0.75, 0.95];
    const GROUPS = {
        glacier: [[spire, spireS, spireS], [arch, spireS, spire], [spire, spireS]],
        forest: [[shroom, shroomS, shroomS], [gate, shroomS, shroom], [shroom, shroomS]],
        alpine: [[rock, rockS, rockS, rockS], [rock, rock, rockS], [rock, rockS]],
        desert: [[hoodoo, hoodooS], [hoodoo, hoodooS, hoodooS], [hoodoo]],
        salt: [[salt, saltS, saltS, saltS], [salt, salt, saltS], [salt, saltS]],
        industry: [[pipe, pipeS], [pipe], [pipe, pipeS]]
    };
    AD.HERO_PACK = { pack: PACK, props: PROPS, groups: GROUPS };

    const wrap = (a, length) => { const d = ((a % length) + length) % length; return d > length / 2 ? d - length : d; };

    /* ---- where the groups stand ------------------------------------------------------------- */
    /* The corners come first (strongest first), then the long gaps are filled, and one group stands
       shortly after the start so the opening seconds already have something to look at. */
    function anchors(track) {
        const length = track.length, turns = [];
        for (let s = 0; s < length; s += 12) {
            const a = AD.pointAt(track, s - 32), b = AD.pointAt(track, s + 32);
            turns.push({ s, turn: Math.asin(Math.max(-1, Math.min(1, a.tx * b.ty - a.ty * b.tx))) });
        }
        turns.sort((p, q) => Math.abs(q.turn) - Math.abs(p.turn) || p.s - q.s);
        const out = [{ s: 105, turn: 0 }];
        const free = (s, gap) => Math.abs(wrap(s, length)) > 70 && out.every(o => Math.abs(wrap(s - o.s, length)) > gap);
        for (const t of turns) if (Math.abs(t.turn) > 0.22 && free(t.s, 170)) out.push(t);
        for (let s = 0; s < length; s += 40) if (free(s, 165)) out.push({ s, turn: 0 });
        return out.sort((p, q) => p.s - q.s);
    }

    /* The level of the ground under a footprint: null where the ground is too uneven to stand on. */
    function footing(track, biomeId, x, y, radius, height) {
        const at = (px, py) => (typeof AD.terrainMeshHeight === 'function' ? AD.terrainMeshHeight(track, biomeId, px, py, 8) : 0);
        let low = at(x, y), high = low;
        for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4, h = at(x + Math.cos(a) * radius * 0.6, y + Math.sin(a) * radius * 0.6);
            low = Math.min(low, h); high = Math.max(high, h);
        }
        return high - low > Math.max(1.2, height * 0.28) ? null : low - height * 0.025 - 0.08;
    }

    const cache = new WeakMap();
    AD.heroPlacements = function (track) {
        if (!track) return [];
        if (cache.has(track)) return cache.get(track);
        const out = [];
        cache.set(track, out);
        const plans = GROUPS[track.biomeId];
        if (!plans) return out;
        const biomeId = track.biomeId, length = track.length;
        const rng = AD.rng(AD.hashString(track.id + '/heroes/' + (track.seed === undefined ? 0 : track.seed)));
        const reserved = [], signs = [];
        const reserve = (items, pad) => {
            for (const o of items || []) {
                if (!o || !isFinite(o.x) || !isFinite(o.y) || o.name === 'gantry' || o.special === 'arch') continue;
                reserved.push({ x: o.x, y: o.y, r: Math.max(0, o.r || 0) + pad });
                if (o.name === 'road_sign' || o.name === 'hoarding') signs.push(o);
            }
        };
        reserve(typeof AD.furnitureProps === 'function' ? AD.furnitureProps(track) : null, 2);
        reserve(typeof AD.petDecorPlacements === 'function' ? AD.petDecorPlacements(track) : null, 2);
        reserve(typeof AD.landmarkPlacements === 'function' ? AD.landmarkPlacements(track) : null, 4);
        reserve(typeof AD.roadsideSites === 'function' ? AD.roadsideSites(track) : null, 3);
        const spiderAt = typeof AD.spiderSpot === 'function' ? AD.spiderSpot(track) : null;

        function tryPlace(member, anchor, side, lead, group) {
            const spec = PROPS[member[0]];
            for (let i = 0; i < 16; i++) {
                const scale = member[1] + rng() * (member[2] - member[1]), r = spec.radius * scale;
                const s = ((anchor.s + (lead ? (rng() - 0.3) * 30 : (rng() - 0.45) * 56)) % length + length) % length;
                const p = AD.pointAt(track, s);
                const beyond = lead ? 9 + rng() * 5 : 10 + rng() * 24;
                const off = p.halfWidth + Math.max(beyond, r + 2.6) + i * 0.7;
                const x = p.x + p.nx * side * off, y = p.y + p.ny * side * off;
                /* Clear of every stretch of the loop, not only of the one it was placed beside. */
                if (AD.roadClearance(track, x, y) < Math.max(9, r + 2)) continue;
                if (Math.abs(wrap(s, length)) < 55) continue;
                if (spiderAt !== null && Math.abs(wrap(s - spiderAt, length)) < r + 30) continue;
                if (reserved.some(o => Math.hypot(o.x - x, o.y - y) < o.r + r * 0.85)) continue;
                if (signs.some(o => o.side === side && wrap(o.s - s, length) > -6 && wrap(o.s - s, length) < 45 && off - r < 16)) continue;
                if (out.some(o => Math.hypot(o.x - x, o.y - y) < (o.r + r) * (o.group === group ? spec.gap : 1.3))) continue;
                const z = footing(track, biomeId, x, y, r, spec.height * scale);
                if (z === null) continue;
                /* Model front is +X. Features open towards the driver who arrives, aligned machines face the
                   road, rocks and crystals turn freely within the half that shows their modelled face. */
                const toRoad = Math.atan2(side * p.ny, -side * p.nx);
                const coming = Math.atan2(p.ty, -p.tx);
                const bend = Math.atan2(Math.sin(toRoad - coming), Math.cos(toRoad - coming));
                const yaw = spec.feature ? coming + bend * 0.3 + (rng() - 0.5) * 0.2
                    : spec.aligned ? toRoad + (rng() - 0.5) * 0.3
                        : toRoad + (rng() - 0.5) * 2.4;
                out.push({ id: member[0], x, y, z, s, side, yaw, scale, r, h: spec.height * scale, group, index: out.length, triangles: spec.triangles });
                return true;
            }
            return false;
        }

        let plan = Math.floor(rng() * plans.length), group = 0;
        for (const anchor of anchors(track)) {
            const members = plans[plan % plans.length];
            const outer = anchor.turn > 0.1 ? -1 : anchor.turn < -0.1 ? 1 : (rng() < 0.5 ? -1 : 1);
            let side = outer;
            if (!tryPlace(members[0], anchor, side, true, group)) {
                side = -outer;
                if (!tryPlace(members[0], anchor, side, true, group)) continue;
            }
            for (let i = 1; i < members.length; i++) tryPlace(members[i], anchor, side, false, group);
            plan++; group++;
        }
        return out;
    };

    /* How many instances a tier draws: near level up to nearDistance, far level up to radius. */
    AD.heroBudget = function (glq) {
        const t = (glq && glq.triangles) || 250000;
        if (t >= 1200000) return { near: 12, far: 30, nearDistance: 95, radius: 520, shadows: true, sparkle: 1, steam: true };
        if (t >= 800000) return { near: 8, far: 22, nearDistance: 75, radius: 420, shadows: true, sparkle: 0.7, steam: true };
        if (t >= 400000) return { near: 4, far: 14, nearDistance: 45, radius: 300, shadows: false, sparkle: 0, steam: false };
        return { near: 0, far: 5, nearDistance: 0, radius: 150, shadows: false, sparkle: 0, steam: false };
    };

    /* ---- materials ------------------------------------------------------------------------- */
    const LOOKS = {
        ice: { physical: true, glow: [0.10, 0.62, 0.62], rim: [0.45, 0.95, 1.1], env: 3.2, coat: 1, roughness: 0.14 },
        salt: { physical: true, glow: [0.07, 0.03, 0.04], rim: [0.28, 0.22, 0.24], env: 0.35, coat: 0.08, roughness: 0.48 },
        mushroom: { glow: [0.95, 0.62, 0.28], rim: [0.25, 0.55, 0.5], env: 1.0 },
        wood: { glow: [0, 0, 0], rim: [0.75, 0.55, 0.3], env: 0.8 },
        rock: { glow: [0, 0, 0], rim: [0.9, 0.55, 0.32], env: 0.7 },
        metal: { glow: [0, 0, 0], rim: [1.0, 0.5, 0.22], env: 3.0 }
    };
    const NOISE = 'float heroHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\n'
        + 'float heroNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);\n'
        + '  return mix(mix(mix(heroHash(i), heroHash(i + vec3(1,0,0)), f.x), mix(heroHash(i + vec3(0,1,0)), heroHash(i + vec3(1,1,0)), f.x), f.y),\n'
        + '             mix(mix(heroHash(i + vec3(0,0,1)), heroHash(i + vec3(1,0,1)), f.x), mix(heroHash(i + vec3(0,1,1)), heroHash(i + vec3(1,1,1)), f.x), f.y), f.z); }\n';
    const HEAD = 'varying vec3 vHeroBake; varying vec3 vHeroWorld; varying vec3 vHeroNormal; varying float vHeroH; varying float vHeroFade; varying float vHeroSeed;\n';

    /* Code that runs where the lit colour is complete (outgoingLight), per look. */
    const EFFECTS = {
        ice: [
            'float heroSnow = smoothstep(0.42, 0.72, dot(heroBase, vec3(0.299, 0.587, 0.114))) * (1.0 - smoothstep(0.08, 0.3, heroSat));',
            'float heroThin = 1.0 - vHeroBake.g;',
            'float heroBack = pow(clamp(dot(geometryViewDir, -heroSun) * 0.5 + 0.5, 0.0, 1.0), 3.0);',
            'vec3 heroDeep = heroBase * uHeroGlow * (0.22 + 1.5 * heroThin * heroThin + 1.1 * heroBack * heroThin);',
            'heroDeep += uHeroGlow * 0.16 * (1.0 - smoothstep(0.0, 0.45, vHeroH));',
            'outgoingLight += heroDeep * (1.0 - 0.82 * heroSnow) * vHeroBake.r;',
            'outgoingLight += uHeroRim * heroFresnel * (0.34 - 0.2 * heroSnow) * (0.4 + 0.6 * vHeroBake.r);',
            'outgoingLight += heroGlint * vec3(1.3, 1.7, 1.9);'
        ],
        salt: [
            'float heroThin = 1.0 - vHeroBake.g;',
            'float heroThrough = clamp(dot(geometryViewDir, -heroSun) * 0.5 + 0.5, 0.0, 1.0);',
            'outgoingLight += heroBase * uHeroGlow * (0.05 + 0.45 * heroThin + 0.35 * heroThrough * heroThrough * heroThin) * vHeroBake.r;',
            'outgoingLight += uHeroRim * heroFresnel * 0.22 * vHeroBake.r;',
            'outgoingLight += heroGlint * vec3(1.8, 1.6, 1.6);'
        ],
        mushroom: [
            'float heroLum = dot(heroBase, vec3(0.299, 0.587, 0.114));',
            'float heroPale = smoothstep(0.16, 0.34, heroLum) * (1.0 - smoothstep(0.35, 0.62, heroSat));',
            'float heroGill = smoothstep(0.05, -0.45, vHeroNormal.y) * smoothstep(0.08, 0.24, heroLum) * smoothstep(0.22, 0.34, vHeroH);',
            'float heroSpot = smoothstep(0.3, 0.55, heroLum) * (1.0 - smoothstep(0.25, 0.5, heroSat)) * smoothstep(0.25, 0.55, vHeroNormal.y) * smoothstep(0.24, 0.36, vHeroH);',
            'float heroBeat = 0.82 + 0.18 * sin(uHeroTime * 1.3 + vHeroSeed * 6.28 + vHeroH * 5.0) * uHeroPulse;',
            'outgoingLight += (uHeroGlow * heroGill * (0.35 + 0.5 * heroBase.g) + vec3(0.25, 1.0, 0.85) * heroSpot * 0.85) * heroBeat;',
            'float heroCap = smoothstep(0.08, 0.3, heroSat) * smoothstep(0.24, 0.36, vHeroH) * smoothstep(0.02, 0.1, heroBase.b - heroBase.r);',
            'outgoingLight += heroBase * heroCap * 0.16 * heroBeat + uHeroRim * heroFresnel * heroPale * 0.2;',
            'outgoingLight += uHeroRim * heroFresnel * 0.18 * vHeroBake.r;'
        ],
        wood: ['outgoingLight += heroBase * uHeroRim * heroWarm * 0.9 * vHeroBake.r;'],
        rock: ['outgoingLight += heroBase * uHeroRim * heroWarm * 1.3 * vHeroBake.r;'],
        metal: ['outgoingLight += uHeroRim * heroWarm * 0.22 * vHeroBake.r;']
    };

    function makeMaterial(T, source, look, uniforms, fading) {
        const style = LOOKS[look];
        const m = style.physical ? new T.MeshPhysicalMaterial() : new T.MeshStandardMaterial();
        m.map = source.map; m.normalMap = source.normalMap;
        if (source.normalScale) m.normalScale.copy(source.normalScale);
        m.roughness = style.roughness !== undefined ? style.roughness : source.roughness;
        m.metalness = source.metalness;
        if (style.physical) { m.clearcoat = 0; m.clearcoatRoughness = 0.06; }
        if (fading) {
            m.depthWrite = false;
            m.blending = T.CustomBlending;
            m.blendSrc = T.SrcAlphaFactor; m.blendDst = T.OneMinusSrcAlphaFactor;
            m.blendSrcAlpha = T.ZeroFactor; m.blendDstAlpha = T.OneFactor;
        }
        const own = {
            uHeroGlow: { value: new T.Vector3().fromArray(style.glow) }, uHeroRim: { value: new T.Vector3().fromArray(style.rim) },
            uHeroEnv: { value: style.env }, uHeroHeight: { value: 1 }
        };
        m.userData.hero = own;
        m.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, uniforms, own);
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\n' + HEAD + 'attribute vec4 aBake; attribute float aFade; uniform float uHeroHeight;')
                .replace('#include <project_vertex>', [
                    '#include <project_vertex>',
                    'vHeroBake = aBake.rgb; vHeroFade = aFade; vHeroNormal = normal; vHeroH = position.y / uHeroHeight;',
                    '#ifdef USE_INSTANCING',
                    'vec4 heroWorld = modelMatrix * instanceMatrix * vec4(transformed, 1.0);',
                    'vHeroSeed = fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.311);',
                    '#else',
                    'vec4 heroWorld = modelMatrix * vec4(transformed, 1.0); vHeroSeed = 0.0;',
                    '#endif',
                    'vHeroWorld = heroWorld.xyz;'
                ].join('\n'));
            const rough = look === 'metal' ? [
                /* Wet rust: water gathers in streaks that run down, dry patches stay dull. */
                'float heroWet = smoothstep(0.38, 0.62, heroNoise(vHeroWorld * vec3(2.6, 0.55, 2.6)) * 0.7 + heroNoise(vHeroWorld * 7.0) * 0.3);',
                'roughnessFactor = mix(0.62, 0.14, heroWet);'
            ] : look === 'ice' ? [
                'roughnessFactor = mix(roughnessFactor, 0.6, smoothstep(0.45, 0.75, dot(diffuseColor.rgb, vec3(0.333))) * smoothstep(0.1, 0.5, vHeroNormal.y));'
            ] : [];
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', '#include <common>\n' + HEAD + NOISE + 'uniform vec3 uHeroGlow; uniform vec3 uHeroRim; uniform vec3 uHeroSun; uniform float uHeroEnv; uniform float uHeroTime; uniform float uHeroPulse; uniform float uHeroSparkle;')
                .replace('#include <color_fragment>', [
                    '#include <color_fragment>',
                    'vec3 heroBase = diffuseColor.rgb;',
                    'float heroSat = (max(heroBase.r, max(heroBase.g, heroBase.b)) - min(heroBase.r, min(heroBase.g, heroBase.b))) / max(0.001, max(heroBase.r, max(heroBase.g, heroBase.b)));',
                    /* The foot of the model takes up the shade of the ground it grows from. */
                    'diffuseColor.rgb *= mix(0.55, 1.0, smoothstep(0.0, 0.13, vHeroH)) * mix(0.62, 1.0, vHeroBake.r);'
                ].concat(look === 'salt' ? [
                    /* White crystals on white flats vanish: deepen their own rose and mint and drop the value a little. */
                    'diffuseColor.rgb = max(vec3(0.0), mix(vec3(dot(diffuseColor.rgb, vec3(0.333))), diffuseColor.rgb, 1.3)) * 0.74;'
                ] : []).join('\n'))
                .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + rough.join('\n'))
                .replace('#include <lights_fragment_maps>', [
                    '#include <lights_fragment_maps>',
                    '#if defined( RE_IndirectSpecular )',
                    'radiance *= uHeroEnv * (0.35 + 0.65 * vHeroBake.r);',
                    '#ifdef USE_CLEARCOAT',
                    'clearcoatRadiance *= uHeroEnv * (0.35 + 0.65 * vHeroBake.r);',
                    '#endif',
                    '#endif'
                ].join('\n'))
                .replace('#include <opaque_fragment>', [
                    '{',
                    'vec3 heroSun = normalize((viewMatrix * vec4(uHeroSun, 0.0)).xyz);',
                    'float heroFresnel = pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 3.0);',
                    'float heroWarm = pow(1.0 - clamp(dot(nonPerturbedNormal, geometryViewDir), 0.0, 1.0), 2.5) * clamp(dot(nonPerturbedNormal, heroSun) * 0.6 + 0.55, 0.0, 1.0);',
                    'vec3 heroCell = vHeroWorld * 5.0;',
                    'float heroSeedA = heroHash(floor(heroCell));',
                    'float heroGlint = step(0.975, heroSeedA) * pow(max(0.0, sin(heroSeedA * 400.0 + dot(geometryViewDir, normal) * 38.0)), 24.0)',
                    '    * (1.0 - smoothstep(0.12, 0.45, length(fract(heroCell) - 0.5))) * (1.0 - smoothstep(30.0, 70.0, length(vViewPosition))) * uHeroSparkle;'
                ].concat(EFFECTS[look], ['}', '#include <opaque_fragment>', fading ? 'gl_FragColor.a = vHeroFade;' : '']).join('\n'));
        };
        m.customProgramCacheKey = () => 'aura-hero-' + look + (fading ? '-fade' : '');
        return m;
    }

    /* ---- the soft contact shade and the mushroom light on the ground -------------------------- */
    /* One static mesh per effect: a small grid per placement, draped over the terrain. */
    function groundDiscs(T, track, placements, spread, lift, blending, colour) {
        const N = 9, pos = [], uv = [], index = [];
        for (const p of placements) {
            const base = pos.length / 3, r = p.r * spread;
            for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
                const u = i / (N - 1) * 2 - 1, v = j / (N - 1) * 2 - 1, x = p.x + u * r, y = p.y + v * r;
                pos.push(x, AD.terrainMeshHeight(track, track.biomeId, x, y, 8) + lift, y);
                uv.push(u, v);
            }
            for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
                const a = base + j * N + i;
                index.push(a, a + N, a + 1, a + 1, a + N, a + N + 1);
            }
        }
        const geometry = new T.BufferGeometry();
        geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        geometry.setAttribute('aDisc', new T.Float32BufferAttribute(uv, 2));
        geometry.setIndex(index);
        const material = new T.ShaderMaterial({
            uniforms: { uColour: { value: new T.Vector3().fromArray(colour) }, uStrength: { value: 1 } },
            vertexShader: 'attribute vec2 aDisc; varying vec2 vDisc; varying float vDist; void main() { vDisc = aDisc; vec4 mv = modelViewMatrix * vec4(position, 1.0); vDist = -mv.z; gl_Position = projectionMatrix * mv; }',
            fragmentShader: 'uniform vec3 uColour; uniform float uStrength; varying vec2 vDisc; varying float vDist;'
                + ' void main() { float a = 1.0 - smoothstep(0.25, 1.0, length(vDisc)); a *= a * uStrength * (1.0 - smoothstep(130.0, 260.0, vDist)); gl_FragColor = vec4(uColour, a); }',
            transparent: true, depthWrite: false, blending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4
        });
        const mesh = new T.Mesh(geometry, material);
        mesh.renderOrder = 1;
        mesh.frustumCulled = false;
        return mesh;
    }

    /* ---- steam over the pipe stacks ------------------------------------------------------------ */
    const PUFFS = 12, VENTS = 4;
    function makeSteam(T) {
        const pos = new Float32Array(VENTS * PUFFS * 3), age = new Float32Array(VENTS * PUFFS);
        const geometry = new T.BufferGeometry();
        geometry.setAttribute('position', new T.BufferAttribute(pos, 3));
        geometry.setAttribute('aAge', new T.BufferAttribute(age, 1));
        const half = { value: 450 }, size = new T.Vector2();
        const material = new T.ShaderMaterial({
            uniforms: { uHalf: half },
            vertexShader: 'attribute float aAge; uniform float uHalf; varying float vAge; void main() { vAge = aAge; vec4 mv = modelViewMatrix * vec4(position, 1.0);'
                + ' gl_PointSize = (0.5 + 2.3 * aAge) * projectionMatrix[1][1] * uHalf / max(1.0, -mv.z); gl_Position = projectionMatrix * mv; }',
            fragmentShader: 'varying float vAge; void main() { float d = length(gl_PointCoord - 0.5) * 2.0;'
                + ' float a = (1.0 - smoothstep(0.15, 1.0, d)) * smoothstep(0.0, 0.15, vAge) * (1.0 - vAge) * 0.75; if (vAge <= 0.0) discard; gl_FragColor = vec4(1.05, 0.98, 0.96, a); }',
            transparent: true, depthWrite: false
        });
        const points = new T.Points(geometry, material);
        points.frustumCulled = false;
        points.renderOrder = 3;
        points.visible = false;
        points.onBeforeRender = renderer => { half.value = renderer.getDrawingBufferSize(size).y / 2; };
        return { points, pos, age };
    }

    /* ---- the three part ------------------------------------------------------------------------ */
    AD.createHeroes = function (T, scene, track, quality) {
        if (!T || !T.GLTFLoader || !AD.assets || !AD.assets.fetchBytes || !AD.assets.fetchJson) return null;
        const placements = AD.heroPlacements(track);
        if (!placements.length) return null;
        const group = new T.Group();
        group.name = 'hero-props';
        scene.add(group);
        const biomeLook = (AD.LOOK && AD.LOOK[track.biomeId]) || null;
        const sun = biomeLook && AD.sunDirection ? AD.sunDirection(biomeLook, AD.SUN_MIN_EL) : [0.4, 0.6, 0.3];
        const uniforms = { uHeroSun: { value: new T.Vector3(sun[0], sun[1], sun[2]) }, uHeroTime: { value: 0 }, uHeroPulse: { value: 1 }, uHeroSparkle: { value: 0 } };
        const models = new Map(), textures = new Set();
        const actors = [], order = [];
        let disposed = false, failed = 0, glq = quality, time = 0, shownNear = 0, shownFar = 0, triangles = 0, fading = 0, first = true;

        const steam = placements.some(p => PROPS[p.id].look === 'metal') ? makeSteam(T) : null;
        if (steam) group.add(steam.points);

        const up = new T.Vector3(0, 1, 0), q = new T.Quaternion(), v = new T.Vector3(), sc = new T.Vector3();
        for (const p of placements) {
            q.setFromAxisAngle(up, p.yaw);
            const matrix = new T.Matrix4().compose(v.set(p.x, p.z, p.y), q, sc.setScalar(p.scale));
            actors.push({ p, matrix, d: 0, seen: false, level: 1, fade: 0, vent: new T.Vector3() });
        }

        function bucket(geometry, material, capacity) {
            /* The attributes are shared between the solid and the fading mesh; only the fade is per mesh. */
            const g = new T.BufferGeometry();
            for (const name of Object.keys(geometry.attributes)) g.setAttribute(name, geometry.attributes[name]);
            g.setIndex(geometry.index);
            g.boundingSphere = geometry.boundingSphere; g.boundingBox = geometry.boundingBox;
            const fade = new T.InstancedBufferAttribute(new Float32Array(capacity).fill(1), 1);
            fade.setUsage(T.DynamicDrawUsage);
            g.setAttribute('aFade', fade);
            const mesh = new T.InstancedMesh(g, material, capacity);
            mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
            mesh.frustumCulled = false;
            mesh.receiveShadow = true;
            mesh.count = 0;
            group.add(mesh);
            return { mesh, fade, n: 0 };
        }

        function level(id, node, capacity, lod) {
            const geometry = node.geometry, source = node.material, spec = PROPS[id];
            if (geometry.attributes.color) {
                geometry.setAttribute('aBake', geometry.attributes.color);
                geometry.deleteAttribute('color');
            }
            geometry.computeBoundingBox(); geometry.computeBoundingSphere();
            for (const t of [source.map, source.normalMap]) if (t) { t.anisotropy = 4; textures.add(t); }
            const solidMaterial = makeMaterial(T, source, spec.look, uniforms, false);
            const fadeMaterial = makeMaterial(T, source, spec.look, uniforms, true);
            solidMaterial.userData.hero.uHeroHeight.value = fadeMaterial.userData.hero.uHeroHeight.value = spec.height;
            const solid = bucket(geometry, solidMaterial, capacity), ghost = bucket(geometry, fadeMaterial, capacity);
            const depthMaterial = new T.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
            const depth = new T.InstancedMesh(ghost.mesh.geometry, depthMaterial, capacity);
            depth.instanceMatrix = ghost.mesh.instanceMatrix;
            depth.frustumCulled = false;
            depth.count = 0;
            depth.renderOrder = 49; ghost.mesh.renderOrder = 50;
            group.add(depth);
            solid.mesh.name = 'hero-' + id + '-lod' + lod;
            source.dispose();
            return { solid, ghost, depth, geometry, materials: [solidMaterial, fadeMaterial, depthMaterial] };
        }

        function applyQuality() {
            const budget = AD.heroBudget(glq), coat = !!(glq && glq.clearcoat);
            uniforms.uHeroSparkle.value = budget.sparkle;
            for (const [id, model] of models) {
                for (const disc of model.discs) disc.visible = budget.near > 0;
                for (let i = 0; i < 2; i++) {
                    const l = model.levels[i];
                    l.solid.mesh.castShadow = i === 0 && budget.shadows;
                    for (const m of l.materials) {
                        if (!m.isMeshPhysicalMaterial) continue;
                        const next = coat ? LOOKS[PROPS[id].look].coat : 0;
                        if ((m.clearcoat > 0) !== (next > 0)) m.needsUpdate = true;
                        m.clearcoat = next;
                    }
                }
            }
        }

        async function load(manifest, id) {
            const entry = manifest.heroes && manifest.heroes[id];
            if (!entry || typeof entry.file !== 'string' || !/^[a-z_]+\.glb$/.test(entry.file)) throw new Error('Missing manifest entry ' + id);
            const bytes = await AD.assets.fetchBytes(PACK + entry.file);
            if (disposed) return;
            const gltf = await new T.GLTFLoader().parseAsync(bytes, '');
            const nodes = [0, 1].map(i => gltf.scene.getObjectByName('hero-' + id + '-lod' + i));
            if (disposed || nodes.some(n => !n || !n.isMesh)) {
                gltf.scene.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
                if (disposed) return;
                throw new Error('Missing level of ' + id);
            }
            const capacity = placements.filter(p => p.id === id).length;
            const levels = nodes.map((n, i) => level(id, n, capacity, i));
            /* The steam leaves at the highest point of the model. */
            const pos = levels[0].geometry.attributes.position, top = new T.Vector3();
            for (let i = 0; i < pos.count; i++) if (pos.getY(i) > top.y) top.fromBufferAttribute(pos, i);
            for (const a of actors) if (a.p.id === id) a.vent.copy(top).applyMatrix4(a.matrix);
            /* The ground discs arrive with their model, so a missing file leaves no empty shadow behind. */
            const mine = placements.filter(p => p.id === id), mushroom = PROPS[id].look === 'mushroom';
            const discs = [groundDiscs(T, track, mine, 1.05, 0.05, T.NormalBlending, [0.0, 0.0, 0.015])];
            discs[0].material.uniforms.uStrength.value = 0.62;
            if (mushroom) discs.push(groundDiscs(T, track, mine, 1.55, 0.09, T.AdditiveBlending, [0.08, 0.55, 0.45]));
            for (const disc of discs) group.add(disc);
            models.set(id, { levels, discs, light: mushroom ? discs[1] : null });
            applyQuality();
        }

        const ready = (async () => {
            const wanted = [...new Set(placements.map(p => p.id))];
            let manifest;
            try {
                manifest = await AD.assets.fetchJson(PACK + 'manifest.json');
                if (!manifest || manifest.version !== 1) throw new Error('Invalid hero manifest');
            } catch (_) { failed += wanted.length; return; }
            if (disposed) return;
            await Promise.allSettled(wanted.map(id => load(manifest, id).catch(() => { failed++; })));
        })();

        function push(b, a, fade) {
            b.mesh.setMatrixAt(b.n, a.matrix);
            b.fade.array[b.n] = fade;
            b.n++;
        }
        function flush(b) {
            b.mesh.count = b.n;
            b.mesh.visible = b.n > 0;
            if (b.n) { b.mesh.instanceMatrix.needsUpdate = true; b.fade.needsUpdate = true; }
        }
        const byDistance = (a, b) => a.d - b.d;
        for (const a of actors) order.push(a);

        function updateSteam(budget, reduced) {
            let vent = 0;
            if (budget.steam && !reduced) {
                for (const a of order) {
                    if (vent >= VENTS || a.d > 160) break;
                    if (PROPS[a.p.id].look !== 'metal' || !a.seen || !models.has(a.p.id)) continue;
                    for (let i = 0; i < PUFFS; i++) {
                        const n = vent * PUFFS + i, t = (time * 0.34 + i / PUFFS + a.p.index * 0.37) % 1;
                        steam.pos[n * 3] = a.vent.x + Math.sin(i * 2.4 + time * 0.7) * 0.5 * t + t * t * 1.6;
                        steam.pos[n * 3 + 1] = a.vent.y + t * 3.6;
                        steam.pos[n * 3 + 2] = a.vent.z + Math.cos(i * 1.7 + time * 0.5) * 0.5 * t;
                        steam.age[n] = t;
                    }
                    vent++;
                }
            }
            steam.age.fill(0, vent * PUFFS);
            steam.points.visible = vent > 0;
            if (vent) {
                steam.points.geometry.attributes.position.needsUpdate = true;
                steam.points.geometry.attributes.aAge.needsUpdate = true;
            }
        }

        return {
            ready,
            update(pose, race, dt, reduced) {
                if (disposed || !pose || !pose.eye) return;
                const budget = AD.heroBudget(glq), eye = pose.eye, target = pose.target || eye;
                const step = Math.min(0.1, Math.max(0, dt || 0));
                if (!reduced) time += step;
                uniforms.uHeroTime.value = time;
                uniforms.uHeroPulse.value = reduced ? 0 : 1;
                const beat = 0.2 + (reduced ? 0 : 0.04 * Math.sin(time * 1.3));
                for (const model of models.values()) if (model.light) model.light.material.uniforms.uStrength.value = beat;
                let fx = target[0] - eye[0], fz = target[2] - eye[2];
                const fl = Math.hypot(fx, fz) || 1;
                fx /= fl; fz /= fl;
                for (const a of actors) a.d = Math.hypot(a.p.x - eye[0], a.p.y - eye[2]);
                order.sort(byDistance);
                for (const model of models.values()) for (const l of model.levels) { l.solid.n = 0; l.ghost.n = 0; }
                let near = 0, far = 0, tris = 0, ghosts = 0;
                for (const a of order) {
                    const model = models.get(a.p.id);
                    if (!model) continue;
                    let want = 0;
                    if (a.d < budget.radius) {
                        /* A level keeps its instance a little longer than it would take it, so the two
                           do not swap back and forth at the boundary. */
                        let lod = a.d < budget.nearDistance * (a.level === 0 ? 1.12 : 1) ? 0 : 1;
                        if (lod === 0 && near >= budget.near) lod = 1;
                        if (lod === 0 || far < budget.far) {
                            a.level = lod;
                            want = Math.min(1, (budget.radius - a.d) / (budget.radius * 0.16));
                            if (lod === 0) near++; else far++;
                        }
                    }
                    a.fade = first ? want : a.fade + Math.max(-step * 1.6, Math.min(step * 1.6, want - a.fade));
                    const dx = a.p.x - eye[0], dz = a.p.y - eye[2];
                    a.seen = a.d < a.p.r + 30 || (dx * fx + dz * fz) / a.d > 0.42 - a.p.r / a.d;
                    if (!a.seen || a.fade <= 0.01) continue;
                    const l = model.levels[a.level];
                    if (a.fade >= 0.995) push(l.solid, a, 1); else { push(l.ghost, a, a.fade); ghosts++; }
                    tris += l.geometry.index.count / 3;
                }
                let drawnNear = 0, drawnFar = 0;
                for (const model of models.values()) {
                    model.levels.forEach((l, i) => {
                        flush(l.solid); flush(l.ghost);
                        l.depth.count = l.ghost.n; l.depth.visible = l.ghost.n > 0;
                        if (i === 0) drawnNear += l.solid.n + l.ghost.n; else drawnFar += l.solid.n + l.ghost.n;
                    });
                }
                if (steam) updateSteam(budget, reduced);
                if (models.size) first = false;
                shownNear = drawnNear; shownFar = drawnFar; triangles = tris; fading = ghosts;
            },
            setQuality(next) { glq = next; applyQuality(); },
            /* Puts the textures on the GPU before the driver sees a model. */
            warmTextures(gl) {
                if (!gl || typeof gl.initTexture !== 'function') return;
                for (const t of textures) { try { gl.initTexture(t); } catch (_) { /* the frame loop uploads it instead */ } }
            },
            stats() {
                return {
                    loaded: models.size, failed, total: actors.length, near: shownNear, far: shownFar, triangles, fading,
                    placements: placements.map(p => ({ id: p.id, x: p.x, y: p.y, z: p.z, s: p.s, side: p.side, r: p.r }))
                };
            },
            dispose() {
                if (disposed) return;
                disposed = true;
                for (const model of models.values()) {
                    for (const l of model.levels) {
                        for (const b of [l.solid, l.ghost]) { b.mesh.geometry.dispose(); b.mesh.dispose(); }
                        l.depth.dispose();
                        l.geometry.dispose();
                        for (const m of l.materials) m.dispose();
                    }
                }
                for (const t of textures) { t.dispose(); if (t.image && typeof t.image.close === 'function') t.image.close(); }
                const extras = [...models.values()].flatMap(m => m.discs).concat(steam ? [steam.points] : []);
                for (const mesh of extras) { mesh.geometry.dispose(); mesh.material.dispose(); }
                models.clear(); textures.clear(); actors.length = order.length = 0;
                group.removeFromParent(); group.clear();
            }
        };
    };
})();
