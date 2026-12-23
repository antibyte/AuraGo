import assert from 'node:assert/strict';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createGround } from '../ui/js/desktop/apps/minigolf-ground.js';
import { createPictureFx } from '../ui/js/desktop/apps/minigolf-post.js';
import fs from 'node:fs';
import * as THREE from 'three';
import { LOOKS, LOOK_IDS, TIERS, lookOf, placementMatrix, tierConfig } from '../ui/js/desktop/apps/minigolf-looks.js';
import { createFx } from '../ui/js/desktop/apps/minigolf-fx.js';
import { createWater } from '../ui/js/desktop/apps/minigolf-water.js';
import { buildHorizon } from '../ui/js/desktop/apps/minigolf-horizon.js';
import { buildProps } from '../ui/js/desktop/apps/minigolf-props.js';
import { landmarkLights } from '../ui/js/desktop/apps/minigolf-landmark-lights.js';
import { createIntro, introDuration, overviewFor, pathLength } from '../ui/js/desktop/apps/minigolf-camera.js';
import { MASCOTS, MASCOT_GAP, petDecorCandidates } from '../ui/js/desktop/apps/minigolf-pet-decor.js';
import { normalizeIsland, shoreClearance } from '../ui/js/desktop/apps/minigolf-sealife-paths.js';
import { MAX_PUDDLES, WEATHER_KINDS, WEATHER_WORLDS, dayPhase, formatHour, isWeatherWorld, normalizeSeed, puddleLayout, puddleSpecs, randomSeed, sunHeight, weatherCondition, weatherLine, weatherLook, weatherOrdinal } from '../ui/js/desktop/apps/minigolf-weather.js';
import { createSceneWeather, flagFly, windFlags } from '../ui/js/desktop/apps/minigolf-weather-scene.js';

const close = (actual, expected, message, eps = 1e-6) => expected.forEach((value, i) => assert.ok(Math.abs(actual[i] - value) <= eps, `${message}[${i}]: ${actual[i]} != ${value}`));

// Every look carries the data the renderer reads.
assert.deepEqual(LOOK_IDS, ['pirate', 'temple', 'moon', 'volcano', 'frost', 'mars']);
for (const id of LOOK_IDS) {
    const look = LOOKS[id];
    for (const key of ['exposure', 'background', 'sky', 'sun', 'environment', 'bloom', 'water', 'fx']) assert.ok(look[key] !== undefined, `${id}.${key}`);
    assert.equal(look.sun.direction.length, 3, `${id} sun direction`);
    assert.ok(look.fx.confetti.length >= 4, `${id} confetti colours`);
    assert.ok(['lagoon', 'jungle', 'void', 'lava', 'ice'].includes(look.water.mode), `${id} water mode`);
}
function validateGrades() {
    for (const id of LOOK_IDS) {
        const look = LOOKS[id];
        assert.ok(look.grade, `${id} grade`);
        for (const key of ['contrast', 'saturation', 'vignette']) assert.ok(Number.isFinite(look.grade[key]), `${id} grade.${key} is finite`);
        assert.ok(look.grade.contrast >= .98 && look.grade.contrast <= 1.08, `${id} grade contrast stays conservative`);
        assert.ok(look.grade.saturation >= .95 && look.grade.saturation <= 1.10, `${id} grade saturation stays conservative`);
        assert.ok(look.grade.vignette >= 0 && look.grade.vignette <= .16, `${id} grade vignette stays restrained`);
    }
}
validateGrades();
assert.equal(LOOKS.moon.water.mode, 'void');
assert.equal(LOOKS.moon.fog, null);
assert.equal(LOOKS.mars.water.mode, 'void');
// The moon sky carries its own effect data: a galactic band, clustered stars and shooting stars.
assert.ok(LOOKS.moon.sky.galaxy > 0 && LOOKS.moon.sky.galaxy <= 1, 'moon galactic band strength');
assert.equal(LOOKS.moon.sky.bandPole.length, 3, 'moon galactic pole');
const poleLength = Math.hypot(...LOOKS.moon.sky.bandPole);
assert.ok(poleLength > 0.9 && poleLength < 1.1, 'moon galactic pole is a direction');
assert.ok(Math.hypot(...LOOKS.moon.sky.galaxyCore) > 0.9, 'moon galactic core is a direction');
assert.ok(LOOKS.moon.sky.meteors >= 2, 'moon shooting stars');
for (const id of LOOK_IDS.filter(id => id !== 'moon')) {
    assert.ok(!LOOKS[id].sky.galaxy, `${id} has no galactic band`);
    assert.ok(!LOOKS[id].sky.meteors, `${id} has no shooting stars`);
}

// The world id of a manifest v2 course is its look; any other world fails loudly instead of falling back to pirate.
for (const id of LOOK_IDS) assert.equal(lookOf({ world: id }), id, `${id} is its own look`);
assert.throws(() => lookOf({ id: 'coast-01', world: 'coast' }), /coast-01.*coast/, 'a legacy world id is not mapped');
assert.throws(() => lookOf({ world: 'garden', look: 'moon' }), /garden/, 'a look field is not read');
assert.throws(() => lookOf({}), /unknown/);
assert.throws(() => lookOf(null), /unknown/);

// Quality tiers.
assert.deepEqual(['low', 'medium', 'high'].map(tier => TIERS[tier].particles), [60, 160, 320]);
assert.equal(TIERS.low.scatter, false);
assert.equal(TIERS.low.shadows, 0);
assert.equal(TIERS.high.shadows, 2048);
function validateGraphicsTiers() {
    for (const tier of ['low', 'medium', 'high']) assert.ok(Number.isFinite(TIERS[tier].shadowRadius) && TIERS[tier].shadowRadius >= 0, `${tier} shadow radius`);
    assert.ok(TIERS.low.shadowRadius < TIERS.medium.shadowRadius && TIERS.medium.shadowRadius < TIERS.high.shadowRadius, 'shadow radius increases with tier');
    assert.deepEqual(['low', 'medium', 'high'].map(tier => TIERS[tier].fxaa), [false, true, true]);
    assert.deepEqual(['low', 'medium', 'high'].map(tier => TIERS[tier].bloomScale), [.5, 1 / 3, .5]);
}
validateGraphicsTiers();
assert.equal(tierConfig('nonsense'), TIERS.medium);

// Placement [name, x, y, z, yaw, scale] -> column-major matrix (yaw about +Y).
const m = placementMatrix(['barrel', 1, 2, 3, Math.PI / 2, 2]);
const apply = (p) => [0, 1, 2].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
close(apply([1, 0, 0]), [1, 2, 1], 'yaw +90 deg maps +X to -Z');
close(apply([0, 1, 0]), [1, 4, 3], 'uniform scale on Y');

// Intro flight.
const straight = Array.from({ length: 11 }, (_, i) => [0, .16, -i]);
assert.equal(pathLength(straight), 10);
assert.equal(introDuration(straight), 3.5);
assert.equal(introDuration(straight.slice(0, 2)), 2.5);
assert.equal(introDuration(Array.from({ length: 31 }, (_, i) => [0, 0, -i])), 6);
assert.equal(createIntro([[0, 0, 0]], [0, 0, 0], [0, 0, 0]), null);
const end = [10, 13, 9], target = [0, 0, -5];
const intro = createIntro(straight, end, target);
const position = [], look = [];
assert.equal(intro.sample(0, position, look), false);
close(position, [0, 3.36, 2.2], 'start behind and above the tee');
close(look, [0, .16, -2.5], 'start looks 2.5 m ahead');
intro.sample(intro.duration * .3, position, look);
assert.ok(position[1] > 3 && position[2] < 0, 'phase A flies along the lane');
assert.equal(intro.sample(intro.duration, position, look), true);
close(position, end, 'ends in the overview pose');
close(look, target, 'ends on the overview target');
// Overview framing follows the island size; small islands keep the fixed P2 pose.
{
    const tee = [0, .16, 4.45], cup = [0, 0, -3.86];
    const small = overviewFor({ island: { center: [0, -.1], half: [4.9, 5.35] }, tee, cup });
    close(small.target, [0, .08, .295], 'small island looks at the tee/cup midpoint');
    close(small.position, [10, .08 + 13, .295 + 14], 'small island keeps the old (10, 13, 14) offset');
    assert.equal(small.shadowHalf, 9);
    assert.equal(small.waterRadius, 60);
    const none = overviewFor({ tee, cup });
    close(none.position, small.position, 'no island keeps the old pose');
    assert.equal(none.shadowHalf, 9);
    const wide = overviewFor({ island: { center: [2, -1], half: [16, 9] }, tee: [0, .16, 0], cup: [0, 1.16, 3] });
    close(wide.target, [2, .66, -1], 'large island looks at the island centre at mean tee/cup height');
    const offset = wide.position.map((value, i) => value - wide.target[i]), distance = Math.hypot(...offset);
    assert.ok(Math.abs(distance - 16 * 3.4) < 1e-9, `large island distance ${distance}`);
    close(offset.map(value => value / distance), [10, 13, 14].map(value => value / Math.hypot(10, 13, 14)), 'large island keeps the view direction');
    assert.ok(wide.shadowHalf >= 17.5 && wide.waterRadius === 80);
    assert.ok(Math.hypot(...overviewFor({ island: { center: [0, 0], half: [30, 30] }, tee, cup }).position.map((v, i) => v - [0, .08, 0][i])) <= 90 + 1e-9, 'distance is capped at 90 m');
}
// A large island is framed by its playable area (path and every corridor plus 2.5 m), not by the whole island.
{
    const distanceOf = pose => Math.hypot(...pose.position.map((value, i) => value - pose.target[i]));
    const island = { center: [10, 4], half: [17, 14.7], power: 3, wobble: .015 };
    const main = [[0, .16, 0], [12, .16, 0], [22, -.4, 12]], branch = [[12, .16, 0], [14, .16, 12], [22, -.4, 12]];
    const wide = overviewFor({ island, tee: main[0], cup: main[2], path: main, corridors: [main, branch] });
    // Box x 0..22, z 0..12 -> centre (11, 6), half extent 11 + 2.5.
    close(wide.target, [11, -.12, 6], 'target is the centre of the playable box at the mean tee/cup height');
    assert.ok(Math.abs(distanceOf(wide) - 13.5 * 3.4) < 1e-9, `framed by the playable box: ${distanceOf(wide)}`);
    close(wide.position.map((value, i) => value - wide.target[i]).map(value => value / distanceOf(wide)), [10, 13, 14].map(value => value / Math.hypot(10, 13, 14)), 'playable framing keeps the view direction');
    const whole = overviewFor({ island, tee: main[0], cup: main[2] });
    assert.ok(distanceOf(wide) < distanceOf(whole), 'the playable box is closer than the whole island');
    // Shadow camera and water still cover the island.
    assert.equal(wide.shadowHalf, whole.shadowHalf);
    assert.equal(wide.waterRadius, whole.waterRadius);
    assert.ok(wide.shadowHalf >= 17 + 1.5 && wide.waterRadius === 85);
    // A branch outside the main route widens the box.
    const longBranch = overviewFor({ island, tee: main[0], cup: main[2], path: main, corridors: [main, [[12, .16, 0], [12, .16, 25], [22, -.4, 12]]] });
    assert.ok(Math.abs(distanceOf(longBranch) - (12.5 + 2.5) * 3.4) < 1e-9, 'a corridor counts like the main route');
    // A tiny playable box never gets closer than the P2 distance; routes without usable points fall back to the island.
    const small = overviewFor({ island, tee: [0, 0, 0], cup: [3, 0, 0], path: [[0, 0, 0], [3, 0, 0]] });
    assert.ok(Math.abs(distanceOf(small) - 21.6) < 1e-9, 'minimum distance is 21.6 m (the P2 view distance)');
    close(overviewFor({ island, tee: main[0], cup: main[2], path: [[NaN, 0, NaN]] }).target, whole.target, 'unusable routes fall back to the island framing');
    // Small islands keep the P2 pose even with routes.
    const legacy = overviewFor({ island: { center: [0, -.1], half: [4.9, 5.35] }, tee: [0, .16, 4.45], cup: [0, 0, -3.86], path: [[0, .16, 4.45], [0, 0, -3.86]] });
    close(legacy.position, [10, .08 + 13, .295 + 14], 'small island keeps the P2 pose with a path');
}
// The fog thins out with the view distance of large courses and stays untouched for the P2 pose.
{
    const tee = [0, .16, 4.45], cup = [0, 0, -3.86];
    assert.equal(overviewFor({ island: { center: [0, 0], half: [4.9, 5.35] }, tee, cup }).fogScale, 1);
    assert.equal(overviewFor({ tee, cup }).fogScale, 1);
    const island = { center: [0, 0], half: [17, 15] }, route = [[0, .16, 0], [24, .16, 12]];
    const pose = overviewFor({ island, tee: route[0], cup: route[1], path: route });
    const distance = Math.hypot(...pose.position.map((value, i) => value - pose.target[i]));
    assert.ok(pose.fogScale < 1 && Math.abs(pose.fogScale * distance - Math.hypot(10, 13, 14)) < 1e-9, 'density x distance stays at the P2 value');
    for (const id of ['pirate', 'temple']) {
        const fogAtLane = scale => 1 - Math.exp(-((LOOKS[id].fog.density * scale * distance) ** 2));
        assert.ok(fogAtLane(pose.fogScale) <= fogAtLane(1) / 2, `${id}: fog over the lane at ${distance.toFixed(0)} m`);
        assert.ok(Math.abs(fogAtLane(pose.fogScale) - (1 - Math.exp(-((LOOKS[id].fog.density * Math.hypot(10, 13, 14)) ** 2)))) < 1e-9, `${id}: lane fog equals the P2 overview`);
    }
}

// The landscape, its landmarks and both paths of a fork must also work in
// a smaller desktop window. Test the actual projection, independently of the fit.
{
    const manifest = JSON.parse(fs.readFileSync('ui/3d/minigolf/manifest.json', 'utf8'));
    const state = { golfTime: { value: 0 }, golfMotion: { value: 0 } };
    const marker = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    const kit = { getObjectByName: () => marker };
    for (const course of manifest.courses) {
        const id = course.id;
        const mesh = buildHorizon(course, state);
        assert.ok(mesh.isMesh && !mesh.castShadow, id);
        assert.ok(mesh.geometry.index.count / 3 < 20000, id + ' background triangles');
        const positions = mesh.geometry.attributes.position.array;
        assert.ok(positions.every(Number.isFinite), id);
        const copy = buildHorizon(course, state);
        assert.deepEqual(copy.geometry.attributes.position.array, positions, id + ' stable scenery');
        const assets = [mesh, copy];
        if (course.number <= 18) {
            const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' };
            mesh.material.onBeforeCompile(shader);
            assert.equal(shader.uniforms.golfMotion, state.golfMotion);
            assert.equal(shader.uniforms.golfTime, state.golfTime);
            assert.equal(mesh.geometry.attributes.effect.count, positions.length / 3);
            const isle = normalizeIsland(course.island);
            for (let i = 0; i < positions.length; i += 3) {
                if (positions[i+1] < -1.15) continue;
                assert.ok(shoreClearance(isle, positions[i]+isle.cx, positions[i+2]+isle.cz) > 0, id + ' scenery clear of shore');
            }
        } else {
            const lights = landmarkLights(course, kit, state);
            assert.ok(lights?.geometry.attributes.lamp.array.every(Number.isFinite), id + ' light anchors');
            assert.equal(lights.material.uniforms.golfMotion, state.golfMotion, id + ' motion preference');
            assert.equal(landmarkLights(course, { getObjectByName: () => null }, state), null, id + ' no orphan lights');
            assets.push(lights);
        }
        for (const aspect of [4 / 3, 16 / 9]) {
            const camera = new THREE.PerspectiveCamera(43, aspect, .1, 180);
            const pose = overviewFor(course, aspect);
            camera.position.fromArray(pose.position);
            camera.lookAt(...pose.target);
            camera.updateMatrixWorld();
            for (const line of [course.path, ...course.corridors]) {
                for (const point of line) {
                    const p = new THREE.Vector3(...point).project(camera);
                    assert.ok(Math.abs(p.x) < .73 && Math.abs(p.y) < .69 && Math.abs(p.z) < 1, id + ' route visible');
                }
            }
        }
        for (const item of assets) {
            item.geometry.dispose();
            item.material.dispose();
        }
    }
    marker.geometry.dispose();
    marker.material.dispose();
}

// Only the obstructing kit instance may disappear. The overview must restore
// the original transform even on a still frame with all motion switched off.
{
    const manifest = JSON.parse(fs.readFileSync('ui/3d/minigolf/manifest.json', 'utf8'));
    const state = { golfTime: { value: 0 }, golfMotion: { value: 0 } };
    for (const [number, prop] of [[1,'palm'], [8,'gate'], [13,'dishhead']]) {
        const c = manifest.courses[number - 1], kit = new THREE.Group();
        const node = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
        node.name = 'prop-' + c.world + '-' + prop;
        node.userData.aurago_prop = manifest.kits[c.world].props[prop];
        kit.add(node);
        const [x, y, z] = c.tee;
        const entry = number === 13 ? [prop, x-2, 0, z, 0, 1] : c.props.find(p => p[0] === prop);
        const props = buildProps(kit, c.world, [entry, [prop,x+5,0,z,0,1]], { state });
        const inst = props.group.children[0], matrix = new THREE.Matrix4();
        const ball = new THREE.Vector3(x, y, z);
        props.update(1);
        const original = inst.instanceMatrix.array.slice();
        props.revealBall(new THREE.Vector3(x-6.4, y+4.1, z), ball, 1);
        props.update(1);
        inst.getMatrixAt(0, matrix);
        assert.equal(matrix.determinant(), 0, c.id + ' clear the sightline');
        assert.deepEqual(inst.instanceMatrix.array.slice(16), original.slice(16), 'unobstructing instance stays');
        props.revealBall(new THREE.Vector3(...overviewFor(c).position), ball, 1);
        assert.deepEqual(inst.instanceMatrix.array, original, 'restore full pose including rotation');
        props.dispose();
        node.material.dispose();
        node.geometry.dispose();
    }
}

// ---- Desktop pet mascots on the Jungle Temple ----
// Kroko and Rexi stand beside the lane of every temple hole. The spots come from
// the manifest of the course: on the island, out of the lane and of every branch
// of it, clear of the solid props and away from each other.
{
    const manifest = JSON.parse(fs.readFileSync('ui/3d/minigolf/manifest.json', 'utf8'));
    const catalog = JSON.parse(fs.readFileSync('assets/desktop-pets/catalog.json', 'utf8'));
    const bounds = {};
    for (const [name, prop] of Object.entries(manifest.kits.temple.props)) {
        const tags = prop.tags || [];
        bounds[name] = { radius: prop.radius, cover: tags.includes('scatter') || tags.includes('flat') };
    }
    // The mascots are active Desktop pets with a model and a curated spectator pack.
    assert.deepEqual(Object.keys(MASCOTS), ['kroko', 'rexi']);
    for (const [folder, spec] of Object.entries(MASCOTS)) {
        assert.equal(catalog[folder].id, spec.petId, `${folder} is the bundled pet ${spec.petId}`);
        assert.ok(fs.existsSync(`ui/3d/pets/${folder}/model.glb`), `${folder} model`);
        const pack = JSON.parse(fs.readFileSync(`ui/3d/aura-drift/pets/${folder}.json`, 'utf8'));
        assert.equal(pack.version, 1, `${folder} pack version`);
        assert.equal(pack.folder, folder, `${folder} pack folder`);
        assert.deepEqual(pack.clips.map(clip => clip.id), [...spec.clips], `${folder} clips`);
    }
    // Distance from a point to a route in the plan view.
    const routeDistance = (line, x, z) => {
        let best = Infinity;
        for (let i = 1; i < line.length; i++) {
            const a = line[i - 1], b = line[i];
            const dx = b[0] - a[0], dz = b[2] - a[2], length2 = dx * dx + dz * dz;
            if (length2 < 1e-12) { best = Math.min(best, Math.hypot(x - a[0], z - a[2])); continue; }
            const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / length2));
            best = Math.min(best, Math.hypot(x - (a[0] + dx * t), z - (a[2] + dz * t)));
        }
        return best;
    };
    const temple = manifest.courses.filter(course => course.world === 'temple');
    assert.equal(temple.length, 6, 'six Jungle Temple holes');
    for (const course of manifest.courses.filter(course => course.world !== 'temple')) {
        assert.deepEqual(petDecorCandidates(course, { propBounds: bounds }), [], `${course.id} carries no mascot`);
    }
    for (const course of temple) {
        const candidates = petDecorCandidates(course, { propBounds: bounds });
        assert.deepEqual(candidates.map(entry => entry.folder), ['kroko', 'rexi'], `${course.id} carries Kroko and Rexi`);
        assert.deepEqual(candidates, petDecorCandidates(course, { propBounds: bounds }), `${course.id} spots are deterministic`);
        const isle = normalizeIsland(course.island);
        const lines = [course.path, ...(course.corridors || [])];
        const props = course.props.map(entry => {
            const prop = bounds[entry[0]];
            return { x: entry[1], z: entry[3], r: (prop?.radius || 0) * (entry[5] || 1), cover: !!prop?.cover };
        });
        for (const entry of candidates) {
            assert.ok(entry.spots.length > 0, `${course.id} ${entry.folder} has a spot`);
            for (const spot of entry.spots) {
                // It stands on the island, not in the water and not off the rim.
                assert.ok(shoreClearance(isle, spot.x, spot.z) <= -entry.spec.radius, `${course.id} ${entry.folder} stands on the island`);
                // It stands out of the lane and out of every branch of it.
                for (const line of lines) {
                    assert.ok(routeDistance(line, spot.x, spot.z) >= 1.05 + entry.spec.radius, `${course.id} ${entry.folder} stands out of the lane`);
                }
                // It does not grow through a solid prop.
                for (const prop of props) {
                    if (prop.cover) continue;
                    assert.ok(Math.hypot(spot.x - prop.x, spot.z - prop.z) >= prop.r + entry.spec.radius, `${course.id} ${entry.folder} stands clear of the props`);
                }
                assert.ok(Number.isFinite(spot.yaw), `${course.id} ${entry.folder} faces the lane`);
            }
        }
        // The two mascots keep their distance to each other. The candidates are
        // alternatives; the scene keeps the distance of the spots it picks.
        const [first, second] = candidates;
        assert.ok(Math.hypot(first.spots[0].x - second.spots[0].x, first.spots[0].z - second.spots[0].z) >= first.spec.radius + second.spec.radius + MASCOT_GAP, `${course.id} the mascots keep their distance`);
    }
}

// ---- Weather and time of day (Pirate Bay, Jungle Temple) ----
// Pure data and maths: the same seed and hole give every player the same sky, wetness and puddles.
{
    assert.deepEqual(WEATHER_WORLDS, ['pirate', 'temple', 'volcano', 'frost']);
    assert.deepEqual(WEATHER_KINDS, ['clear', 'cloudy', 'rain', 'storm']);
    assert.equal(MAX_PUDDLES, 24);
    assert.equal(isWeatherWorld('pirate') && isWeatherWorld('temple') && isWeatherWorld('volcano') && isWeatherWorld('frost'), true);
    assert.equal(isWeatherWorld('moon') || isWeatherWorld('mars') || isWeatherWorld('garden') || isWeatherWorld(undefined), false);
    assert.equal(normalizeSeed(123456789), 123456789);
    assert.equal(normalizeSeed(-1), 4294967295, 'seeds wrap to unsigned 32 bit');
    assert.equal(normalizeSeed(2 ** 32), 0);
    assert.equal(normalizeSeed(undefined), 0);
    assert.equal(normalizeSeed(''), 0);
    assert.equal(normalizeSeed('abc'), normalizeSeed('abc'), 'a text seed hashes to a stable number');
    assert.notEqual(normalizeSeed('abc'), normalizeSeed('abd'));
    for (let i = 0; i < 50; i++) { const seed = randomSeed(); assert.ok(Number.isInteger(seed) && seed >= 0 && seed <= 4294967295, `random seed ${seed}`); }
    // The ordinal counts the weather holes before a hole, whatever the round mode.
    const list = [{ id: 'a', world: 'pirate' }, { id: 'b', world: 'moon' }, { id: 'c', world: 'temple' }, { id: 'd', world: 'volcano' }];
    assert.deepEqual([0, 1, 2, 3, 4].map(index => weatherOrdinal(list.map(course => course.id), list, index)), [0, 1, 1, 2, 3], 'weather holes before the index');
    assert.equal(weatherOrdinal(['a'], list), 1, 'the default index is the whole round');
    assert.equal(weatherOrdinal(['a', 'b'], list), 1, 'the default index is the whole round');
    assert.equal(weatherOrdinal(null, null), 0);

    close([sunHeight(12), sunHeight(0), sunHeight(6), sunHeight(18)], [1, -1, 0, 0], 'sun height', 1e-12);
    assert.equal(sunHeight(30), sunHeight(6), 'the clock wraps');
    assert.deepEqual([0, 5, 6, 12, 17.5, 19, 23.9].map(dayPhase), ['night', 'dawn', 'dawn', 'day', 'dusk', 'dusk', 'night']);

    const seed = 20261210;
    const first = weatherCondition(seed, 0);
    assert.deepEqual(weatherCondition(seed, 0), first, 'the same seed and hole give the same weather');
    assert.notDeepEqual(weatherCondition(seed + 1, 0), first, 'another round gets another sky');
    assert.ok(Object.isFrozen(first) && Object.isFrozen(first.wind), 'conditions are frozen');
    assert.equal(first.ordinal, 0);
    assert.ok(WEATHER_KINDS.includes(first.kind));
    assert.ok(first.hour >= 6 && first.hour < 10, `the first weather hole starts in the morning (${first.hour})`);
    assert.equal(first.key, first.kind + ':' + first.phase);
    close([Math.hypot(first.wind.x, first.wind.z)], [first.wind.speed], 'wind speed matches the wind vector', 1e-9);
    // A hole never repeats the kind of the hole before it; the clock advances and wraps.
    let previous = first;
    for (let ordinal = 1; ordinal < 12; ordinal++) {
        const next = weatherCondition(seed, ordinal);
        assert.notEqual(next.kind, previous.kind, `hole ${ordinal} repeats ${next.kind}`);
        assert.ok(next.hour >= 0 && next.hour < 24);
        const step = (((next.hour - previous.hour) % 24) + 24) % 24;
        assert.ok(step >= 1.3 && step <= 3.3, `the clock advances by ${step}`);
        assert.equal(next.ordinal, ordinal);
        previous = next;
    }
    // Wetness and puddles follow the kind.
    for (let s = 1; s <= 400; s++) {
        const condition = weatherCondition(s * 7919, s % 12);
        if (condition.kind === 'storm') assert.equal(condition.wetness, 1);
        else if (condition.kind === 'rain') assert.ok(condition.wetness >= 0.5 && condition.wetness <= 0.9 && Math.abs(condition.wetness * 20 - Math.round(condition.wetness * 20)) < 1e-9, `rain wetness ${condition.wetness}`);
        else assert.equal(condition.wetness, 0, 'only rain and storm wet the lane');
        assert.ok(condition.kind === 'rain' || condition.kind === 'storm' ? condition.puddles >= 3 && condition.puddles <= 10 : condition.puddles === 0);
        assert.ok(condition.intensity >= 0 && condition.intensity <= 1 && condition.clouds >= 0 && condition.clouds <= 1 && condition.overcast >= 0 && condition.overcast <= 1);
        assert.equal(condition.phase, dayPhase(condition.hour));
        if (condition.kind === 'clear' || condition.kind === 'cloudy') assert.equal(condition.intensity, 0);
    }
    // Over many rounds every kind and phase shows up, and the night stays a minority.
    const kinds = new Map(), phases = new Map();
    for (let s = 1; s <= 3000; s++) for (let ordinal = 0; ordinal < 12; ordinal++) {
        const condition = weatherCondition(s, ordinal);
        kinds.set(condition.kind, (kinds.get(condition.kind) || 0) + 1);
        phases.set(condition.phase, (phases.get(condition.phase) || 0) + 1);
    }
    for (const kind of WEATHER_KINDS) assert.ok(kinds.get(kind) > 3000, `${kind} occurs (${kinds.get(kind)})`);
    for (const phase of ['day', 'dawn', 'dusk', 'night']) assert.ok(phases.get(phase) > 1000, `${phase} occurs (${phases.get(phase)})`);
    assert.ok(phases.get('day') > phases.get('night'), `more holes in daylight than at night (${phases.get('day')} vs ${phases.get('night')})`);

    // Puddle candidates: inside the lane, away from tee and cup, spaced, deterministic, none in dry weather.
    const lane = { id: 'test-1', tee: [0, 0, 0], cup: [24, 0, 0], path: [[0, 0, 0], [24, 0, 0]] };
    const storm = { ...weatherCondition(seed, 3), kind: 'storm', wetness: 1, intensity: 1, puddles: 10 };
    const specs = puddleSpecs(lane, storm);
    assert.deepEqual(puddleSpecs(lane, storm), specs, 'the layout is deterministic');
    assert.ok(specs.length >= 8 && specs.length <= 16, `${specs.length} candidates for eight puddles on a 24 m lane`);
    for (const spec of specs) {
        assert.ok(spec.r >= 0.28 && spec.r <= 0.56, `radius ${spec.r}`);
        assert.ok(Math.abs(spec.z) + spec.r <= 0.8 + 1e-9, 'inside the lane');
        assert.ok(spec.x >= 0 && spec.x <= 24);
        assert.ok(Math.hypot(spec.x, spec.z) >= 1.3 + spec.r, 'clear of the tee');
        assert.ok(Math.hypot(spec.x - 24, spec.z) >= 1.25 + spec.r, 'clear of the cup');
        for (const other of specs) if (other !== spec) assert.ok(Math.hypot(spec.x - other.x, spec.z - other.z) >= spec.r + other.r + 0.35 - 1e-9, 'puddles keep their distance');
    }
    assert.deepEqual(puddleSpecs(lane, { ...storm, kind: 'clear', wetness: 0, puddles: 0 }), []);
    assert.deepEqual(puddleSpecs(lane, null), []);
    assert.deepEqual(puddleSpecs({ id: 'x' }, storm), [], 'a course without a route has nowhere to put a puddle');
    const short = puddleSpecs({ ...lane, cup: [6, 0, 0], path: [[0, 0, 0], [6, 0, 0]] }, storm);
    assert.ok(short.length <= 4, `a short lane offers few puddles (${short.length})`);
    const branches = puddleSpecs({ ...lane, corridors: [lane.path, [[12, 0, 0], [12, 0, 10], [24, 0, 0]]] }, storm);
    assert.ok(branches.length >= specs.length, 'a branch adds room');

    // The layout also says how many of its candidates the physics keeps: the lane length caps it.
    const layout = puddleLayout(lane, storm);
    assert.deepEqual(layout.specs, specs, 'puddleSpecs is the candidate list of the layout');
    assert.equal(layout.count, 8, 'a 24 m lane takes eight storm puddles');
    assert.deepEqual(puddleLayout(lane, { ...storm, kind: 'rain', puddles: 10 }).count, Math.min(10, Math.round(24 / 5.5)), 'rain needs a longer lane for the same count');
    assert.deepEqual(puddleLayout({ ...lane, cup: [6, 0, 0], path: [[0, 0, 0], [6, 0, 0]] }, storm).count, 2, 'a 6 m lane takes two');
    assert.deepEqual(puddleLayout(lane, { ...storm, puddles: 3 }).count, 3, 'a mild shower asks for fewer than the lane could take');
    assert.deepEqual(puddleLayout(lane, null), { specs: [], count: 0 });
    assert.deepEqual(puddleLayout({ id: 'x' }, storm), { specs: [], count: 0 });
    // A volcano hole gets the same sky, but ash never wets the lane and never leaves puddles.
    for (let s = 1; s <= 200; s++) {
        const dry = weatherCondition(s * 7919, s % 12), ash = weatherCondition(s * 7919, s % 12, 'volcano');
        assert.equal(ash.ash, true);
        assert.equal(ash.wetness, 0, 'ash keeps the lane dry');
        assert.equal(ash.puddles, 0, 'ash leaves no puddles');
        assert.equal(ash.kind, dry.kind);
        assert.equal(ash.hour, dry.hour);
        assert.equal(ash.intensity, dry.intensity);
        assert.deepEqual(puddleSpecs(lane, ash), [], 'no puddle candidates on a volcano hole');
    }
    assert.equal(weatherCondition(seed, 0).ash, false);
    assert.equal(weatherCondition(seed, 0, 'moon').ash, false);
    // A frost hole gets the same sky, but snow never wets the lane and never leaves puddles.
    for (let s = 1; s <= 200; s++) {
        const dry = weatherCondition(s * 7919, s % 12), snow = weatherCondition(s * 7919, s % 12, 'frost');
        assert.equal(snow.snow, true);
        assert.equal(snow.ash, false);
        assert.equal(snow.wetness, 0, 'snow keeps the lane dry');
        assert.equal(snow.puddles, 0, 'snow leaves no puddles');
        assert.equal(snow.kind, dry.kind);
        assert.equal(snow.hour, dry.hour);
        assert.equal(snow.intensity, dry.intensity);
        assert.deepEqual(puddleSpecs(lane, snow), [], 'no puddle candidates on a frost hole');
    }
    assert.equal(weatherCondition(seed, 0).snow, false);
    assert.equal(weatherCondition(seed, 0, 'volcano').snow, false);
    for (const spec of specs.slice(0, layout.count)) assert.ok(spec.r >= 0.28, 'the kept candidates are the first ones');

    // The derived look keeps the shape of LOOKS, never adds star points and hands the light over without a jump.
    for (const id of LOOK_IDS) {
        const look = LOOKS[id];
        assert.equal(weatherLook(look, null), look);
        for (let hour = 0; hour < 24; hour += 0.25) {
            for (const kind of WEATHER_KINDS) {
                const condition = { ...weatherCondition(seed, 0), kind, hour, phase: dayPhase(hour), overcast: kind === 'storm' ? 1 : kind === 'rain' ? 0.85 : 0, wetness: 0 };
                const derived = weatherLook(look, condition);
                assert.ok(Object.isFrozen(derived));
                for (const key of ['exposure', 'background', 'sky', 'sun', 'environment', 'bloom', 'water', 'fx', 'grade', 'fog']) assert.ok(key in derived, `${id} ${kind} ${hour}: ${key}`);
                assert.equal(derived.sky.stars, look.sky.stars, `${id}: the star field is untouched`);
                assert.equal(derived.fx.gold, look.fx.gold);
                assert.ok(Math.abs(Math.hypot(...derived.sun.direction) - 1) < 1e-9, 'the light direction is a unit vector');
                assert.ok(derived.sun.intensity >= 0 && derived.sun.intensity <= look.sun.intensity + 1e-9);
                assert.ok(derived.sky.nightStars >= 0 && derived.sky.nightStars <= 1);
                // Noon in clear weather keeps the sun's compass direction and full strength.
                if (kind === 'clear' && hour === 12) {
                    const flat = Math.hypot(look.sun.direction[0], look.sun.direction[2]);
                    close([Math.atan2(derived.sun.direction[0], derived.sun.direction[2])], [Math.atan2(look.sun.direction[0], look.sun.direction[2])], 'noon keeps the sun azimuth', 1e-9);
                    assert.ok(Math.abs(derived.sun.direction[1] - Math.sin(1.06)) < 1e-9 && flat > 0, 'the noon sun stands high');
                    assert.ok(Math.abs(derived.sun.intensity - look.sun.intensity) < 1e-9);
                    assert.equal(derived.sky.nightStars, 0);
                }
                // Night: stars only through the gaps in the clouds, the moon as the one light, a cool fill.
                if (hour === 0) {
                    assert.ok(Math.abs(derived.sky.nightStars - (1 - condition.overcast)) < 1e-9, `stars follow the cloud cover (${derived.sky.nightStars})`);
                    assert.equal(derived.sun.color, 0xb8d1ff, 'the moon lights the night');
                    assert.ok(derived.rim && derived.rim.intensity > 0.4, 'a fill light keeps the lane readable');
                    if (id === 'pirate' || id === 'temple') {
                        assert.ok(derived.rim.intensity >= look.rim.intensity + 1, 'keep the tropical lane visible at midnight');
                        assert.ok(derived.fog.density < look.fog.density * 2.01, 'keep thick fog off the green');
                    }
                }
            }
        }
    }
    // Lava glows by itself: the derived sea keeps most of its brightness at night.
    {
        const night = weatherLook(LOOKS.volcano, { ...weatherCondition(seed, 0), kind: 'clear', hour: 0, phase: 'night', overcast: 0, wetness: 0 });
        const noon = weatherLook(LOOKS.volcano, { ...weatherCondition(seed, 0), kind: 'clear', hour: 12, phase: 'day', overcast: 0, wetness: 0 });
        const red = look => look.water.shallow >> 16 & 255;
        assert.equal(red(noon), red(LOOKS.volcano), 'noon keeps the lava colour');
        assert.ok(red(night) >= 0.85 * red(noon), `lava stays bright at night (${red(night)} of ${red(noon)})`);
    }
    // The sun fades out and the moon fades in around sun height -0.20: both are dark at the hand-over.
    const handover = 18 + 24 * Math.asin(0.2) / (Math.PI * 2);
    for (const offset of [-0.05, 0, 0.05]) {
        const derived = weatherLook(LOOKS.pirate, { ...weatherCondition(seed, 0), kind: 'clear', hour: handover + offset, phase: 'dusk', overcast: 0, wetness: 0 });
        assert.ok(derived.sun.intensity < 0.05, `light at the hand-over (${derived.sun.intensity})`);
    }
    const dusk = weatherLook(LOOKS.pirate, { ...weatherCondition(seed, 0), kind: 'clear', hour: 18.4, phase: 'dusk', overcast: 0, wetness: 0 });
    assert.ok(dusk.sun.intensity > 0.2 && dusk.sun.intensity < LOOKS.pirate.sun.intensity, 'the evening sun is dimmer than the noon sun');
    assert.ok((dusk.sky.horizon >> 16 & 255) > (dusk.sky.zenith >> 16 & 255), 'the dusk horizon is warmer than the zenith');

    // Clock and the HUD line.
    assert.equal(formatHour(14.5, 'de'), '14:30');
    assert.equal(formatHour(9.25, 'en'), '09:15');
    assert.equal(formatHour(23.999, 'en'), '00:00', 'rounding wraps to midnight');
    assert.equal(formatHour(14.5, 'not a tag!'), '14:30');
    const echo = key => key;
    const rain = { ...weatherCondition(seed, 1), kind: 'rain', hour: 14.5 };
    assert.equal(weatherLine(rain, 4, echo), 'weather_rain · 14:30 · weather_puddles');
    assert.equal(weatherLine({ ...rain, kind: 'storm' }, 0, echo), 'weather_storm · 14:30');
    assert.equal(weatherLine({ ...rain, ash: true }, 0, echo), 'weather_ash · 14:30', 'ash replaces rain on a volcano hole');
    assert.equal(weatherLine({ ...rain, kind: 'storm', ash: true }, 0, echo), 'weather_ash_storm · 14:30');
    assert.equal(weatherLine({ ...rain, kind: 'cloudy', ash: true }, 0, echo), 'weather_cloudy · 14:30', 'a dry sky keeps its name');
    assert.equal(weatherLine({ ...rain, snow: true }, 0, echo), 'weather_snow · 14:30', 'snow replaces rain on a frost hole');
    assert.equal(weatherLine({ ...rain, kind: 'storm', snow: true }, 0, echo), 'weather_blizzard · 14:30');
    assert.equal(weatherLine({ ...rain, kind: 'cloudy', snow: true }, 0, echo), 'weather_cloudy · 14:30', 'a dry sky keeps its name');
    assert.equal(weatherLine(null, 3, echo), '');

    // The wind in the flags: the cloth turns downwind at a limited rate, at once under reduced motion.
    {
        close([flagFly([[0, 0.5, 0], [0, 0.2, 0], [0.3, 0.4, 0.1]], [0, 0.5, 0])], [Math.atan2(0.3, 0.1)], 'the fly yaw of a cloth that extends towards +x', 1e-12);
        const flags = [{ fly: 0.5, base: 0.2, yaw: 0 }], wind = { x: 1, z: 0, speed: 1 };
        assert.equal(windFlags(flags, wind, 1 / 60, false), 1, 'the wind speed comes back');
        assert.ok(Math.abs(flags[0].yaw) <= 2.5 / 60 + 1e-9, 'the flag turns at a limited rate');
        for (let i = 0; i < 120; i++) windFlags(flags, wind, 1 / 60, false);
        close([flags[0].yaw], [Math.atan2(1, 0) - 0.5 - 0.2], 'the flag ends up downwind', 1e-9);
        assert.equal(windFlags(flags, null, 1, true), 0, 'no wind, no speed');
        assert.equal(flags[0].yaw, 0, 'reduced motion snaps the flag to its rest yaw');
        const calm = [{ fly: 0.5, base: 0.2, yaw: 0.3 }];
        windFlags(calm, null, 1 / 60, false);
        assert.ok(calm[0].yaw < 0.3 && calm[0].yaw >= 0.3 - 2.5 / 60 - 1e-9, 'without wind the flag drifts back to rest');
        assert.equal(windFlags([], wind, 1 / 60, false), 1, 'no flags, no problem');
    }

    // The scene side of the weather: derived look, environment cache, lightning, puddles.
    {
        const scene = new THREE.Scene(), renderer = { toneMappingExposure: 1 }, built = [], center = new THREE.Vector3();
        const weather = createSceneWeather({
            renderer, scene, shaderState: { golfTime: { value: 0 }, golfMotion: { value: 1 } }, environments: new Map(), reduced: false,
            buildEnvironment: look => { const target = { look, dispose() { built.splice(built.indexOf(target), 1); } }; built.push(target); return target; },
            look: LOOKS.pirate
        });
        const puddles = () => scene.getObjectByName('weather-puddles').count;
        assert.equal(weather.look, LOOKS.pirate, 'without a condition the world look stays');
        assert.equal(weather.stats(), null);
        assert.equal(puddles(), 0);

        const storm = { ...weatherCondition(seed, 2), kind: 'storm', wetness: 1, intensity: 1, overcast: 1, puddles: 8 };
        weather.set(storm, LOOKS.pirate);
        assert.equal(weather.condition, storm);
        assert.equal(weather.look.sky.overcast, 1, 'the active look follows the condition');
        assert.equal(weather.stats().kind, 'storm');
        const first = weather.environment('pirate');
        assert.equal(first.look, weather.look, 'the environment is built from the active look');
        assert.equal(weather.environment('pirate'), first, 'a condition builds its environment once');
        for (let ordinal = 3; ordinal < 12; ordinal++) { weather.set({ ...weatherCondition(seed, ordinal), kind: 'storm' }, LOOKS.pirate); weather.environment('pirate'); }
        assert.equal(built.length, 8, 'the cache keeps eight environment maps');
        weather.set(storm, LOOKS.pirate);
        assert.notEqual(weather.environment('pirate'), first, 'the oldest map left the cache');

        // Storm lightning lifts the exposure for a moment; the calm before the first flash keeps it.
        const exposure = weather.look.exposure;
        weather.update(1 / 60, center, true);
        assert.equal(renderer.toneMappingExposure, exposure, 'no flash before the first one is due');
        let peak = 0;
        for (let i = 0; i < 60 * 20; i++) { weather.update(1 / 60, center, true); peak = Math.max(peak, renderer.toneMappingExposure / exposure); }
        assert.ok(peak > 1.4 && peak <= 1.55 + 1e-9, `a storm flash lifts the exposure (${peak.toFixed(3)})`);
        weather.update(1 / 60, center, false);
        assert.equal(renderer.toneMappingExposure, exposure, 'no motion, no lightning');
        assert.equal(weather.stats().flash, 0);
        weather.set({ ...storm, kind: 'rain' }, LOOKS.pirate);
        for (let i = 0; i < 60 * 20; i++) weather.update(1 / 60, center, true);
        assert.equal(renderer.toneMappingExposure, weather.look.exposure, 'rain never flashes');

        weather.setPuddles([{ x: 0, y: 0, z: 0, r: 0.4 }, { x: 2, y: 0, z: 0, r: 0.4 }]);
        assert.equal(puddles(), 2);
        weather.set(null, LOOKS.pirate);
        assert.equal(weather.look, LOOKS.pirate, 'no condition restores the look of the world');
        assert.equal(puddles(), 0, 'the puddles go with the condition');
        weather.setPuddles([{ x: 0, y: 0, z: 0, r: 0.4 }]);
        assert.equal(puddles(), 0, 'a dry lane takes no puddles');
        assert.equal(weather.stats(), null);
        weather.dispose();
        assert.equal(scene.children.length, 0, 'dispose removes the rain and the puddles');
    }
}

// ---- Liquids: the open sea per mode and the splash it throws ----
{
    const state = { golfTime: { value: 0 }, golfMotion: { value: 1 } };
    const waterOf = look => createWater(look, tierConfig('medium'), state, 60, null);
    const open = look => waterOf(look).group.getObjectByName('water-open');
    assert.ok(open(LOOKS.pirate) && open(LOOKS.volcano) && open(LOOKS.frost), 'lagoon, lava and ice draw the open sea');
    assert.equal(open(LOOKS.volcano).material.uniforms.uLava.value, 1, 'the lava look switches the crust on');
    assert.equal(open(LOOKS.pirate).material.uniforms.uLava.value, 0);
    assert.equal(open(LOOKS.frost).material.uniforms.uIce.value, 1, 'the ice look switches the frost plates on');
    assert.equal(open(LOOKS.pirate).material.uniforms.uIce.value, 0);
    assert.equal(waterOf(LOOKS.moon).group.children.length, 0, 'the void look has no water');
    assert.equal(waterOf(LOOKS.mars).group.children.length, 0, 'the mars look has no water');
    const lava = waterOf(LOOKS.volcano);
    lava.setLook({ ...LOOKS.volcano, water: { ...LOOKS.volcano.water, mode: 'lagoon' } });
    assert.equal(lava.group.getObjectByName('water-open').material.uniforms.uLava.value, 0, 'setLook follows the mode');
    const ice = waterOf(LOOKS.frost);
    ice.setLook({ ...LOOKS.frost, water: { ...LOOKS.frost.water, mode: 'lagoon' } });
    assert.equal(ice.group.getObjectByName('water-open').material.uniforms.uIce.value, 0, 'setLook follows the mode');
    for (const look of [LOOKS.pirate, LOOKS.volcano, LOOKS.frost]) waterOf(look).dispose();

    // The splash of a liquid follows its mode; the void look puffs dust.
    const scene = new THREE.Scene();
    const ctx = { ball: new THREE.Vector3(0, 0, 0), moving: false, speed: 0, surface: 'grass', color: 0xffffff, waterLevel: -1.15, groundY: 0, island: { center: [0, 0], half: [10, 10] } };
    const particles = (look, type) => {
        const fx = createFx(scene, look);
        fx.update(0.3, ctx);
        const ambient = fx.stats().particles;
        if (type) fx.burst(type, [1, -1.1, 2], 1);
        const total = fx.stats().particles;
        fx.dispose();
        return { ambient, splash: total - ambient };
    };
    const lavaFx = particles(LOOKS.volcano, 'water');
    assert.ok(lavaFx.ambient > 0, 'embers rise on the volcano');
    assert.ok(lavaFx.splash >= 26, `lava throws glowing blobs (${lavaFx.splash})`);
    const snowFx = particles(LOOKS.frost, 'water');
    assert.ok(snowFx.ambient > 0, 'snowflakes fall on the frost world');
    assert.ok(snowFx.splash >= 26, `ice throws bright shards (${snowFx.splash})`);
    assert.ok(particles(LOOKS.pirate, 'water').splash >= 26, 'the lagoon keeps its splash');
    assert.ok(particles(LOOKS.moon, 'water').splash >= 26, 'the void look puffs dust');
    assert.ok(particles(LOOKS.mars, 'water').splash >= 26, 'the mars look puffs dust');
    assert.equal(scene.children.length, 0, 'dispose removes every effect node');
}

// The ground grid answers like the downward raycast it replaces: two holes of every world, random points
// over the course and beside the lane, and points on triangle corners and edges.
{
    globalThis.self ??= globalThis;
    const pack = new URL('../ui/3d/minigolf/', import.meta.url);
    const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', pack), 'utf8'));
    const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), origin = new THREE.Vector3(), vertex = new THREE.Vector3();
    let seed = 7, loose = 0, checked = 0, hits = 0, ringMs = 0;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (const number of [1, 4, 7, 12, 13, 18, 19, 24, 25, 30, 31, 36]) {
        const course = manifest.courses.find(entry => entry.number === number);
        const file = fs.readFileSync(new URL(course.model, pack));
        const gltf = await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '');
        gltf.scene.updateMatrixWorld(true);
        const floors = [], land = [];
        gltf.scene.traverse(node => {
            if (!node.isMesh) return;
            if (!node.userData?.aurago_hidden && node.name.startsWith('floor-')) floors.push(node);
            if (node.name === 'scenery-matte') land.push(node);
        });
        for (const [name, meshes] of [['floor', floors], ['land', land]]) {
            const ground = createGround(meshes), box = new THREE.Box3();
            for (const mesh of meshes) box.expandByObject(mesh);
            box.expandByScalar(1);
            const points = [];
            for (let i = 0; i < 120; i++) points.push([box.min.x + random() * (box.max.x - box.min.x), random() < .5 ? box.max.y : box.min.y + random() * (box.max.y - box.min.y), box.min.z + random() * (box.max.z - box.min.z)]);
            for (let i = 0; i < 60; i++) {
                const mesh = meshes[Math.floor(random() * meshes.length)], position = mesh.geometry.attributes.position, index = mesh.geometry.index;
                const triangle = Math.floor(random() * (index ? index.count : position.count) / 3) * 3;
                const [a, b] = [0, 1].map(c => new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(triangle + c) : triangle + c).applyMatrix4(mesh.matrixWorld));
                vertex.copy(a).lerp(b, i % 3 ? random() : 0);
                points.push([vertex.x, vertex.y + .2, vertex.z]);
            }
            const cast = (x, y, z) => { ray.set(origin.set(x, y, z), down); return ray.intersectObjects(meshes, false)[0]?.point.y; };
            const same = (a, b) => a === null ? b === undefined : Math.abs(a - b) <= 1e-4;
            points.forEach(([x, y, z], i) => {
                const actual = ground.heightAt(x, y, z);
                let agrees = same(actual, cast(x, y, z));
                // Exactly on an edge the raycaster's float test may miss every triangle meeting there;
                // then both must agree, with the same height, a micrometre beside the point.
                if (!agrees && i >= 120 && actual !== null) {
                    agrees = Array.from({ length: 16 }, (_, n) => n * Math.PI / 8).some(angle => {
                        const nx = x + Math.cos(angle) * 1e-6, nz = z + Math.sin(angle) * 1e-6, beside = ground.heightAt(nx, y, nz);
                        return beside !== null && Math.abs(beside - actual) < 1e-3 && same(beside, cast(nx, y, nz));
                    });
                    loose++;
                }
                assert.ok(agrees, `hole ${number} ${name} at ${x}, ${y}, ${z}: ${actual}`);
                if (actual !== null) hits++;
                checked++;
            });
            if (name !== 'floor') continue;
            // One ring probes 36 x 8 points around the cup.
            const started = performance.now();
            for (let s = 0; s < 36; s++) for (let r = 1; r <= 8; r++) ground.heightAt(course.cup[0] + Math.cos(s / 36 * Math.PI * 2) * r * .2, course.cup[1] + .6, course.cup[2] + Math.sin(s / 36 * Math.PI * 2) * r * .2);
            ringMs = Math.max(ringMs, performance.now() - started);
        }
    }
    assert.ok(hits > checked / 5 && hits < checked, `the points cover ground and gaps (${hits} of ${checked})`);
    assert.ok(ringMs < 5, `one ring takes ${ringMs.toFixed(2)} ms`);
    console.log(`minigolf ground: ${checked} points match the raycaster (${hits} hits, ${loose} on an edge the raycaster leaks), slowest ring ${ringMs.toFixed(2)} ms`);
}

// The sinking copy of the ball keeps the shader patch of the original.
{
    const scene = new THREE.Scene(), fx = createFx(scene, LOOKS.pirate);
    const material = new THREE.MeshStandardMaterial();
    material.onBeforeCompile = () => {}; material.customProgramCacheKey = () => 'auragolf-ball-d';
    const ball = new THREE.Group(), skin = new THREE.Mesh(new THREE.SphereGeometry(.16), material);
    skin.name = 'skin'; ball.add(skin);
    fx.swirl(ball, [.2, .16, 0], [0, 0, 0], .32);
    const copy = scene.children.map(child => child.getObjectByName('skin')).find(Boolean).material;
    assert.notEqual(copy, material);
    assert.equal(copy.onBeforeCompile, material.onBeforeCompile);
    assert.equal(copy.customProgramCacheKey(), 'auragolf-ball-d');
    fx.dispose();
}

// Leaving the high tier frees the render targets of the picture passes.
{
    const passes = [];
    const composer = { renderTarget1: new THREE.WebGLRenderTarget(4, 4), renderTarget2: new THREE.WebGLRenderTarget(4, 4), insertPass: pass => passes.push(pass) };
    const picture = createPictureFx(composer, new THREE.PerspectiveCamera());
    let freed = 0;
    for (const target of [passes[0].raw, passes[0].smooth, passes[1].target]) target.addEventListener('dispose', () => freed++);
    picture.setTier('high');
    assert.equal(freed, 0);
    picture.setTier('medium');
    assert.equal(freed, 3);
    picture.dispose();
}

console.log('AuraGolf look tests: ok');
