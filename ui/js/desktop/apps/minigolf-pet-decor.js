// Desktop pet mascots on the AuraGolf course. Kroko (the crocodile) and Rexi (the
// T-Rex) stand beside the lane of the Jungle Temple holes; they are runtime objects
// and not part of the Blender course build, so every spot is derived from the
// manifest of the loaded course.
//
// The models are the shared Desktop pet assets under /3d/pets/<folder>/model.glb and
// the curated stationary spectator packs under /3d/aura-drift/pets/<folder>.json that
// Aura Drift uses. Nothing here writes those files.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { normalizeIsland, shoreClearance } from './minigolf-sealife-paths.js';

// The mascots of the course, their size on the field and their clips from the
// curated pack. `height` is the standing height in metres, `radius` the space the
// body needs around it.
export const MASCOTS = Object.freeze({
    kroko: Object.freeze({ petId: 'aurago-crocodile-3d', height: 1.7, radius: 1.5, clips: Object.freeze(['idle-a', 'greeting', 'head-nod']) }),
    rexi: Object.freeze({ petId: 'aurago-trex-3d', height: 2.6, radius: 1.7, clips: Object.freeze(['idle-a', 'greeting', 'victory-fist-pump']) })
});

// The worlds that carry the mascots; the Jungle Temple is the jungle.
export const MASCOT_WORLDS = Object.freeze(['temple']);

// The lane is 1.72 m wide plus its rails, so its half width is a little over one
// metre. A pet keeps this much space to the lane edge, to a prop and to the other pet.
const LANE_HALF = 1.05, LANE_GAP = 0.25, PROP_GAP = 0.4, COVER_GAP = 0.4;
// The free space between two mascots.
export const MASCOT_GAP = 1.2;
// Where along the route a pet looks for a spot, in order of preference: the
// well spread ones first, then a denser scan for the holes with a tight layout.
const SPOT_FRACTIONS = Object.freeze([
    0.15, 0.35, 0.55, 0.75, 0.92, 0.05, 0.25, 0.45, 0.65, 0.85,
    0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9
]);
// The extra distance from the lane, when the spot right beside the lane is taken.
const OFFSETS = Object.freeze([0, 0.9, 1.8]);
// Candidates per pet; the first one that lands on solid ground wins.
const MAX_SPOTS = 3;
// How far the camera may be from a mascot before it leaves the screen, and when it
// reacts to the ball.
const VISIBLE_RANGE = 70, GREET_RANGE = 7, CHEER_RANGE = 3.5;
// A mascot in the sightline within this distance of the ball leaves the picture; the reactions to a finished shot last this long (s).
const LANE_SIGHT = 6, REACT_TIME = 2.2, HOP_HEIGHT = .75;

// Every route of the course: the main path and its branches.
function routeLines(course) {
    const lines = [];
    if (Array.isArray(course?.path)) lines.push(course.path);
    for (const line of Array.isArray(course?.corridors) ? course.corridors : []) if (Array.isArray(line)) lines.push(line);
    return lines.filter(line => line.length >= 2);
}

// Point, tangent and left normal at a fraction of the polyline length.
function alongRoute(line, fraction) {
    const points = line.filter(point => Array.isArray(point) && point.length >= 3 && point.slice(0, 3).every(Number.isFinite));
    if (points.length < 2) return null;
    let total = 0;
    for (let i = 1; i < points.length; i++) total += Math.hypot(points[i][0] - points[i - 1][0], points[i][2] - points[i - 1][2]);
    if (!(total > 0)) return null;
    const want = Math.max(0, Math.min(1, fraction)) * total;
    let run = 0;
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        const dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz);
        if (length < 1e-6) continue;
        if (run + length >= want - 1e-9) {
            const t = Math.max(0, Math.min(1, (want - run) / length));
            return {
                x: a[0] + dx * t, y: a[1] + (b[1] - a[1]) * t, z: a[2] + dz * t,
                tx: dx / length, tz: dz / length, nx: -dz / length, nz: dx / length
            };
        }
        run += length;
    }
    const last = points[points.length - 1], prev = points[points.length - 2];
    const dx = last[0] - prev[0], dz = last[2] - prev[2], length = Math.hypot(dx, dz) || 1;
    return { x: last[0], y: last[1], z: last[2], tx: dx / length, tz: dz / length, nx: -dz / length, nz: dx / length };
}

// Distance from a point to a polyline in the plan view.
function distanceToLine(line, x, z) {
    let best = Infinity;
    for (let i = 1; i < line.length; i++) {
        const a = line[i - 1], b = line[i];
        const dx = b[0] - a[0], dz = b[2] - a[2], length2 = dx * dx + dz * dz;
        if (length2 < 1e-12) { best = Math.min(best, Math.hypot(x - a[0], z - a[2])); continue; }
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / length2));
        best = Math.min(best, Math.hypot(x - (a[0] + dx * t), z - (a[2] + dz * t)));
    }
    return best;
}

// The placed props of the course with their scaled radius, so a pet never grows
// through a totem or a fern. Ground cover (scatter and flat props) only needs the
// pet to stand outside its disc; every other prop keeps the whole body away.
function propSpots(course, propBounds) {
    const out = [];
    for (const entry of Array.isArray(course?.props) ? course.props : []) {
        if (!Array.isArray(entry) || entry.length < 6) continue;
        const x = entry[1], z = entry[3];
        if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
        const bounds = propBounds?.[entry[0]];
        const radius = (Number(bounds?.radius) || 0) * (Number(entry[5]) || 1);
        out.push({ x, z, r: radius, cover: !!bounds?.cover });
    }
    return out;
}

// The spots of every mascot of the course, best first. The height is left open:
// the scene resolves it against the terrain of the loaded course.
export function petDecorCandidates(course, options = {}) {
    if (!course || !MASCOT_WORLDS.includes(course.world)) return [];
    const lines = routeLines(course);
    if (!lines.length) return [];
    const isle = normalizeIsland(course.island);
    const props = propSpots(course, options.propBounds);
    const taken = [], out = [];
    for (const folder of Object.keys(MASCOTS)) {
        const spec = MASCOTS[folder], spots = [];
        for (const fraction of SPOT_FRACTIONS) {
            const at = alongRoute(lines[0], fraction);
            if (!at) continue;
            // One spot per position along the route; the sides and the offsets are
            // tried in order, so the spots of a pet spread over the hole.
            let found = null;
            for (const side of [1, -1]) {
                for (const extra of OFFSETS) {
                    const offset = LANE_HALF + LANE_GAP + spec.radius + extra;
                    const x = at.x + at.nx * side * offset;
                    const z = at.z + at.nz * side * offset;
                    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
                    // The pet stands on the island, not in the water or off the rim.
                    // The clearance is negative inside the island, so the body has to
                    // reach at least its own radius past the shore.
                    if (shoreClearance(isle, x, z) > -spec.radius) continue;
                    // It stays out of the lane and of every branch of it.
                    let clearance = Infinity;
                    for (const line of lines) clearance = Math.min(clearance, distanceToLine(line, x, z));
                    if (clearance < LANE_HALF + spec.radius) continue;
                    // It stays out of the props and away from the other pet. Ground
                    // cover may lie under its feet, a solid prop may not.
                    if (props.some(prop => Math.hypot(x - prop.x, z - prop.z) < (prop.cover ? COVER_GAP : prop.r + spec.radius + PROP_GAP))) continue;
                    if (taken.some(other => Math.hypot(x - other.x, z - other.z) < other.r + spec.radius + MASCOT_GAP)) continue;
                    found = { x, z, y: at.y, yaw: Math.atan2(at.x - x, at.z - z) };
                    break;
                }
                if (found) break;
            }
            if (!found) continue;
            spots.push(found);
            if (spots.length >= MAX_SPOTS) break;
        }
        if (!spots.length) continue;
        taken.push({ x: spots[0].x, z: spots[0].z, r: spec.radius });
        out.push({ folder, spec, spots });
    }
    return out;
}

// The bounds of every prop of a loaded kit, read from the kit itself, so the
// clearance uses the final bounds of the world and not a copied table. `cover`
// marks the ground cover a pet may stand in.
export function propBoundsOf(kit, look) {
    const bounds = {};
    if (!kit || typeof look !== 'string') return bounds;
    const prefix = 'prop-' + look + '-';
    for (const node of kit.children) {
        const info = node.userData?.aurago_prop;
        if (!info || typeof node.name !== 'string' || !node.name.startsWith(prefix)) continue;
        const radius = Number(info.radius);
        if (!Number.isFinite(radius) || radius <= 0) continue;
        const tags = Array.isArray(info.tags) ? info.tags : [];
        bounds[node.name.slice(prefix.length)] = { radius, cover: tags.includes('scatter') || tags.includes('flat') };
    }
    return bounds;
}

function disposeTree(tree) {
    const geometries = new Set(), materials = new Set(), textures = new Set();
    tree.traverse(node => {
        if (node.geometry) geometries.add(node.geometry);
        for (const material of Array.isArray(node.material) ? node.material : node.material ? [node.material] : []) {
            if (!material) continue;
            materials.add(material);
            for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
        }
    });
    for (const texture of textures) { texture.dispose(); texture.source?.data?.close?.(); }
    for (const material of materials) material.dispose();
    for (const geometry of geometries) geometry.dispose();
}

// The loader of the mascot models. The scene owns one loader, so the parsed models
// and their motion packs survive a hole change and are parsed only once.
export function createPetLoader(assetURL = path => path) {
    const cache = new Map();
    function load(folder) {
        if (!cache.has(folder)) {
            const promise = (async () => {
                const spec = MASCOTS[folder];
                const [bytes, pack] = await Promise.all([
                    fetch(assetURL('/3d/pets/' + folder + '/model.glb'), { credentials: 'same-origin' }).then(response => {
                        if (!response.ok) throw new Error('mascot_model_' + response.status);
                        return response.arrayBuffer();
                    }),
                    fetch(assetURL('/3d/aura-drift/pets/' + folder + '.json'), { credentials: 'same-origin' }).then(response => {
                        if (!response.ok) throw new Error('mascot_pack_' + response.status);
                        return response.json();
                    })
                ]);
                if (pack.version !== 1 || pack.folder !== folder || !Array.isArray(pack.clips) || pack.clips.length !== 3) throw new Error('Invalid mascot motion pack');
                const gltf = await new GLTFLoader().parseAsync(bytes, '');
                const template = gltf.scene;
                template.updateMatrixWorld(true);
                const box = new THREE.Box3().setFromObject(template);
                const size = box.getSize(new THREE.Vector3());
                if (!(size.y > .1 && size.y < 10)) throw new Error('Invalid mascot height');
                const clips = pack.clips.map(item => THREE.AnimationClip.parse(item.clip));
                if (clips.some((clip, index) => pack.clips[index].id !== spec.clips[index] || !Number.isFinite(clip.duration) || clip.duration <= 0)) throw new Error('Invalid mascot clips');
                return { template, clips, box, size, center: box.getCenter(new THREE.Vector3()) };
            })().catch(error => { cache.delete(folder); throw error; });
            cache.set(folder, promise);
        }
        return cache.get(folder);
    }
    return {
        load,
        // The templates own the shared geometry and textures of the clones.
        dispose() {
            for (const promise of cache.values()) promise.then(item => item && disposeTree(item.template)).catch(() => { });
            cache.clear();
        }
    };
}

// The mascots of one course: the models, their spots on the field and their
// reactions to the ball.
export function createPetDecor(options = {}) {
    const { scene, course, ground, loader, tier = 'medium', reduced = false, propBounds = {} } = options;
    if (!scene || !course || !ground || !loader) return null;
    const candidates = petDecorCandidates(course, { propBounds });
    if (!candidates.length) return null;

    // The field the mascots stand on: the visible meshes of the loaded course. The
    // hidden collision rails, the templates and the flag are no ground.
    const field = [];
    ground.traverse(node => {
        if (!node.isMesh || node.visible === false || node.userData?.aurago_hidden) return;
        if (/^(?:ball|putter)-template/.test(node.name) || node.name === 'flag' || node.name.startsWith('flag-cloth')) return;
        field.push(node);
    });
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 1000);
    const waterLevel = Number(course.water?.[0]?.max?.[1]);
    function groundHeight(x, z, referenceY) {
        ground.updateMatrixWorld(true);
        ray.ray.origin.set(x, 200, z);
        ray.ray.direction.set(0, -1, 0);
        const hit = ray.intersectObjects(field, false)[0];
        if (!hit) return null;
        // A roof or a bridge is not the field; the pet then takes the next spot.
        if (Number.isFinite(referenceY) && hit.point.y > referenceY + 1.2) return null;
        return hit.point.y;
    }

    // The spots that stand on solid ground above the water and keep their distance
    // to each other; the ground decides which candidate wins.
    const placed = [];
    for (const entry of candidates) {
        for (const spot of entry.spots) {
            const y = groundHeight(spot.x, spot.z, spot.y);
            if (y === null) continue;
            if (Number.isFinite(waterLevel) && y <= waterLevel + 0.15) continue;
            if (placed.some(other => Math.hypot(spot.x - other.x, spot.z - other.z) < other.spec.radius + entry.spec.radius + MASCOT_GAP)) continue;
            placed.push({ folder: entry.folder, spec: entry.spec, x: spot.x, y, z: spot.z, yaw: spot.yaw });
            break;
        }
    }
    if (!placed.length) return null;

    const group = new THREE.Group();
    group.name = 'aurago-mascots';
    scene.add(group);
    const actors = [];
    const folders = [...new Set(placed.map(spot => spot.folder))];
    let disposed = false, failed = 0, loaded = 0, visible = 0, animated = 0;
    let currentTier = tier, isReduced = !!reduced;
    const direction = new THREE.Vector3(), sight = new THREE.Vector3(), entry = new THREE.Vector3();
    let mood = null, moodTime = 0, clock = 0;
    // Centre and both edges of every route, a point per half metre.
    const lane = [];
    for (const line of routeLines(course)) {
        let length = 0;
        for (let i = 1; i < line.length; i++) length += Math.hypot(line[i][0] - line[i - 1][0], line[i][2] - line[i - 1][2]);
        for (let d = 0; d <= length; d += .5) {
            const at = alongRoute(line, d / length);
            if (at) for (const side of [-.7, 0, .7]) lane.push(new THREE.Vector3(at.x + at.nx * side, at.y, at.z + at.nz * side));
        }
    }

    // True when the sightline from the camera to `point` runs through the posed body of the mascot.
    function hides(actor, eye, point) {
        ray.ray.origin.copy(eye);
        ray.ray.direction.copy(point).sub(eye);
        const reach = ray.ray.direction.length();
        ray.ray.direction.divideScalar(reach || 1);
        const hit = ray.ray.intersectBox(actor.body, entry);
        return !!hit && hit.distanceTo(eye) < reach;
    }

    // Fades a mascot that stands between the camera and the ball, the lane around it or the aim line.
    function fade(actor, dt, camera, ballPosition, aimPoints) {
        const eye = camera.position;
        let blocked = !!ballPosition && hides(actor, eye, ballPosition);
        // The lane around the ball counts too: that is where the player reads the next shot.
        for (let i = 0; ballPosition && !blocked && i < lane.length; i++) {
            const point = lane[i];
            if (Math.hypot(point.x - ballPosition.x, point.z - ballPosition.z) < LANE_SIGHT) blocked = hides(actor, eye, point);
        }
        for (let i = 1; aimPoints && !blocked && i <= 6; i++) {
            const point = aimPoints[Math.floor((aimPoints.length - 1) * i / 6)];
            blocked = hides(actor, eye, sight.set(point[0], point[1], point[2]));
        }
        const goal = blocked ? 0 : 1;
        if (actor.opacity === goal) { actor.fresh = false; return; }
        actor.opacity = isReduced || actor.fresh ? goal : actor.opacity + (goal - actor.opacity) * (1 - Math.exp(-9 * dt));
        if (Math.abs(actor.opacity - goal) < .01) actor.opacity = goal;
        actor.fresh = false;
        const faded = actor.opacity < 1;
        // A half-transparent figure reads as a smudge, so it goes completely, shadow included.
        actor.model.visible = actor.opacity > 0;
        for (const material of actor.materials) {
            if (material.transparent !== faded) { material.transparent = faded; material.needsUpdate = true; }
            material.opacity = actor.opacity;
        }
    }

    // Hops with joy, turns away and droops after a bad shot, otherwise glances at the ball now and then.
    function pose(actor, dt, ballPosition) {
        const { spot, holder } = actor;
        const t = mood ? moodTime / REACT_TIME : 0, envelope = mood ? Math.min(1, t * 5) * Math.min(1, (1 - t) * 4) : 0;
        let turn = 0, hop = 0, droop = 0;
        if (mood === 'joy') { hop = Math.abs(Math.sin(moodTime * 6.5 + spot.x)) * HOP_HEIGHT * envelope; turn = Math.sin(moodTime * 4) * .5 * envelope; droop = -.12 * Math.abs(Math.sin(moodTime * 6.5 + spot.x)) * envelope; }
        else if (mood === 'sad') { turn = 2.3 * envelope; droop = .2 * envelope; }
        else if (ballPosition && Math.sin(clock * .55 + spot.z) > .2) {
            const to = Math.atan2(ballPosition.x - spot.x, ballPosition.z - spot.z) - spot.yaw;
            turn = Math.max(-.6, Math.min(.6, Math.atan2(Math.sin(to), Math.cos(to))));
        }
        actor.turn += (turn - actor.turn) * (1 - Math.exp(-(mood ? 9 : 2.5) * dt));
        holder.rotation.order = 'YXZ';
        holder.rotation.set(droop, spot.yaw + actor.turn, 0);
        holder.position.y = spot.y + hop;
    }

    const ready = Promise.allSettled(folders.map(async folder => {
        try {
            const { template, clips, box, size, center } = await loader.load(folder);
            if (disposed) return;
            for (const spot of placed.filter(item => item.folder === folder)) {
                const model = cloneSkeleton(template), holder = new THREE.Group();
                const scale = spot.spec.height / size.y;
                // The model stands on its lowest point and is centred on its own footprint.
                model.position.add(new THREE.Vector3(-center.x, -box.min.y, -center.z));
                model.traverse(node => { if (node.isMesh) { node.castShadow = false; node.receiveShadow = true; node.frustumCulled = false; } });
                holder.name = 'mascot-' + folder;
                holder.position.set(spot.x, spot.y, spot.z);
                holder.rotation.y = spot.yaw;
                holder.scale.setScalar(scale);
                holder.add(model);
                holder.visible = false;
                group.add(holder);
                const mixer = new THREE.AnimationMixer(model);
                const actions = clips.map(clip => mixer.clipAction(clip));
                actions[0].play(); mixer.update(.7);
                // Own materials, so one mascot can fade without the other.
                const materials = [];
                model.traverse(node => {
                    if (!node.isMesh) return;
                    const copy = list => { const material = list.clone(); material.forceSinglePass = true; materials.push(material); return material; };
                    node.material = Array.isArray(node.material) ? node.material.map(copy) : copy(node.material);
                });
                // The posed body, measured once; its corners are pulled in a little so only real cover fades.
                holder.updateMatrixWorld(true);
                const body = new THREE.Box3().setFromObject(holder, true);
                const inset = (body.max.x - body.min.x + body.max.z - body.min.z) * .06;
                body.min.x += inset; body.min.z += inset; body.max.x -= inset; body.max.z -= inset;
                actors.push({ holder, model, mixer, actions, current: 0, spot, folder, materials, body, opacity: 1, turn: 0, fresh: true });
            }
            loaded++;
        } catch (_) {
            failed++;
        }
    }));

    return {
        ready,
        // The nearest mascots are drawn; the far ones stay loaded but leave the frame.
        update(dt, camera, motion, ballPosition, aimPoints) {
            if (disposed) return;
            clock += dt;
            if (mood && (moodTime += dt) >= REACT_TIME) mood = null;
            const advance = !!motion && !isReduced && dt > 0;
            // One mascot on the low tier, the two nearest ones on the others.
            const limit = currentTier === 'low' ? 1 : 2;
            camera.getWorldDirection(direction);
            const ranked = actors.map(actor => {
                const dx = actor.spot.x - camera.position.x, dz = actor.spot.z - camera.position.z;
                const distance = Math.hypot(dx, dz);
                const front = distance < 1e-3 ? true : (dx * direction.x + dz * direction.z) / distance > -0.35;
                return { actor, distance, front };
            }).filter(item => item.front && item.distance < VISIBLE_RANGE).sort((a, b) => a.distance - b.distance);
            const selected = new Set(ranked.slice(0, limit).map(item => item.actor));
            visible = selected.size;
            animated = 0;
            for (const actor of actors) {
                actor.holder.visible = selected.has(actor);
                if (!actor.holder.visible) continue;
                fade(actor, dt, camera, ballPosition, aimPoints);
                if (!advance) continue;
                pose(actor, dt, ballPosition);
                // The pet watches the ball and celebrates when it comes close.
                const distance = ballPosition ? Math.hypot(ballPosition.x - actor.spot.x, ballPosition.z - actor.spot.z) : Infinity;
                const next = mood === 'joy' ? 2 : mood === 'sad' ? 0 : distance < CHEER_RANGE ? 2 : distance < GREET_RANGE ? 1 : 0;
                if (actor.current !== next) {
                    actor.actions[actor.current].fadeOut(.4);
                    actor.actions[next].reset().fadeIn(.4).play();
                    actor.current = next;
                }
                actor.mixer.update(Math.min(dt, .05));
                animated++;
            }
        },
        // 'joy' or 'sad' after a finished shot.
        react(kind) { if (!isReduced && (kind === 'joy' || kind === 'sad')) { mood = kind; moodTime = 0; } },
        setTier(next) { currentTier = next; },
        setReduced(value) {
            isReduced = !!value;
            if (!isReduced) return;
            mood = null;
            for (const actor of actors) { actor.turn = 0; actor.holder.rotation.set(0, actor.spot.yaw, 0); actor.holder.position.y = actor.spot.y; }
        },
        stats() {
            return {
                loaded, failed, total: actors.length, visible, animated,
                folders: [...new Set(actors.map(actor => actor.folder))],
                faded: actors.filter(actor => actor.opacity < .99).map(actor => actor.folder),
                spots: actors.map(actor => ({ folder: actor.folder, x: actor.spot.x, y: actor.spot.y, z: actor.spot.z }))
            };
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            for (const actor of actors) {
                actor.mixer.stopAllAction(); actor.mixer.uncacheRoot(actor.model);
                actor.model.traverse(node => { if (node.isSkinnedMesh) node.skeleton.dispose(); });
                for (const material of actor.materials) material.dispose();
            }
            actors.length = visible = animated = 0;
            group.removeFromParent(); group.clear();
        }
    };
}
