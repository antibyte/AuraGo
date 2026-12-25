// Bake native sprites from the same GLBs and animation library used in games.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AnimationMixer, LoopOnce, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { materials, measure, pose, projection, rasterizer } from './pixel-camera.mjs';
import { terrainBrush } from './terrain-pixels.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const output = join(here, 'production/sprites/baked');
const loader = new GLTFLoader();
const compass = ['right','down-right','down','down-left','left','up-left','up','up-right'];
const pi = Math.PI;
async function load(path, spec) {
    const bytes = readFileSync(join(path, spec.file));
    if (createHash('sha256').update(bytes).digest('hex') !== spec.sha256) throw Error(spec.file);
    return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
}

function directions(category, view) {
    const iso = view === 'isometric';
    const count = iso ? (['people', 'animals', 'vehicles'].includes(category) ? 8 :
        ['terrain', 'architecture', 'objects'].includes(category) ? 4 : 1)
        : view === 'side' ? 2 : category === 'ships' ? 16 :
            ['people','animals','submarines'].includes(category) ? 8 : 1;
    return Array.from({length: count}, (_, i) => {
        const yaw = i * 2 * pi / count + (iso ? pi / 4 : 0);
        const id = count === 2 ? compass[4 * i] : count === 8 ? compass[(i + +iso) % 8] : 'heading-' + i;
        return {id, radians: iso ? Math.atan2(.5 * Math.sin(yaw), Math.cos(yaw)) : yaw, yaw};
    });
}

function samples(asset, clips, scene, meshes, iso) {
    const mixer = new AnimationMixer(scene);
    const result = [];
    // Sample a loop on [0, duration), a one-shot through the final keyed pose.
    // Preserve the nominal duration and the event's position in the new cycle.
    for (const spec of asset.animations) {
        const clip = clips.find(c => c.name === spec.id);
        if (!clip) throw Error(asset.id + '/' + spec.id);
        const track = mixer.clipAction(clip);
        track.setLoop(LoopOnce, 1);
        track.clampWhenFinished = true;
        track.reset().play();
        const moving = ['people', 'animals'].includes(asset.category);
        const count = moving ? (spec.loop ? 12 : Math.max(6, Math.min(12, Math.round(10 * spec.duration)))) :
            (spec.loop ? 8 : 6);
        const frames = [];
        for (let i = 0; i < count; ++i) {
            track.time = clip.duration * i / (spec.loop ? count : count - 1);
            mixer.update(0);
            scene.updateMatrixWorld(true);
            frames.push(pose(meshes));
        }
        track.stop();
        const events = (spec.events || []).map(e => ({name:e.name,
            frame: Math.min(count - 1, Math.round(e.time / spec.duration * (spec.loop ? count : count - 1)))}));
        result.push({action: spec.id, frames, frame_rate: Math.min(60, Math.max(1, Math.round(count / spec.duration))),
            repeat: spec.loop ? -1 : 0, events});
    }
    if (!result.length) result.push({action:'idle', frames:[pose(meshes)], frame_rate:1, repeat:-1, events:[]});
    // A ship's first frame and sockets must show its intact sailing pose.
    const sailing = result.findIndex(c => c.action === 'sailing');
    if (!iso && sailing > 0) result.unshift(...result.splice(sailing, 1));
    return result;
}

function camera(asset, view, dirs, animations) {
    const { category, bounds: {min, max} } = asset;
    const iso = view === 'isometric', side = view === 'side';
    const prop = ['equipment', 'harbor', 'nature', 'coast'].includes(category);
    const pitch = iso ? pi / 6 : side ? (prop ? .29 : .14) : (prop ? .91 : 1.03);
    // Present broad faces of planar scenery. Keep directional vehicles and
    // actors on their exact headings, including every projected socket.
    const angle = prop && !/cannon|gun|torpedo|harpoon|spyglass/.test(asset.id) ? 1.20 :
        side && category === 'ships' ? .19 : 0;
    const fit = category === 'vehicles' ? Math.min(1, 4 / Math.max(max[0]-min[0], max[2]-min[2])) :
        category === 'nature' ? Math.min(1, 4 / (max[1]-min[1])) : 1;
    // Keep the same face toward the camera when turning a side-view facade
    // or hull. Adding pi would put the entrance or bow on the far edge.
    const matrices = scale => dirs.map(d => projection(
        side && d.id === 'left' ? pi - angle : d.yaw + angle, pitch, scale,
        iso ? fit * 32 : scale * Math.cos(pitch)));
    let scale = iso ? 32 * Math.SQRT2 * fit : 1;
    let bounds = [0, 0, 0, 0];
    for (const m of matrices(scale)) for (const clip of animations) {
        for (const frame of clip.frames) bounds = measure(frame, m, bounds);
    }
    const [x0, y0, x1, y1] = bounds;
    const size = category === 'ships' ? (side ? 216 : 154) : category === 'people' ? (side ? 120 : 96) :
        category === 'animals' ? 80 : category === 'harbor' ? 120 : 92;
    if (!iso) scale = size / Math.max(x1 - x0, y1 - y0);
    const factor = iso ? 1 : scale;
    const ox = 3 - Math.floor(x0 * factor), oy = 3 - Math.floor(y0 * factor);
    return { matrices: matrices(scale), ox, oy, width:ox + 3 + Math.ceil(x1 * factor),
        height:oy + 3 + Math.ceil(y1 * factor) };
}

async function render(asset, folder, views) {
    const glb = await load(folder, asset.lods[0]);
    const scene = glb.scene, meshes = [];
    scene.traverse(o => { if (o.isMesh) meshes.push(o); });
    // At sprite scale, the afterdeck hatch can be wholly hidden by a deckhouse
    // or sail. Use the exposed forward coaming for the pixel variant. Move the
    // hinged mesh once, before sampling, so all actions share the same pivot.
    const lid = scene.getObjectByName(asset.id + '__hatch');
    if (asset.id === 'ships-paddle-steamer') lid.position.set(0, .94, 7.9);
    if (asset.id === 'vehicles-steamship') lid.position.set(0, 1.03, 7.8);
    if (['ships-carrack','ships-frigate'].includes(asset.id)) lid.position.set(2.2, 1.1, 2.7);
    scene.updateMatrixWorld(true);
    const clips = asset.animation_library ? (await load(folder, asset.animation_library)).animations : glb.animations;
    const {parts, palette} = materials(meshes);
    // A standalone roof is the base sprite. Only buildings have removable layers.
    const removable = meshes.length === 1 ? [] : [...(asset.layers || [])].reverse();
    const layerIDs = meshes.map(mesh => {
        for (let node = mesh; node; node = node.parent) {
            const layer = removable.find(l => l.node === node.name);
            if (layer) return layer.id;
        }
        return null;
    });
    const layers = [null, ...removable.map(l => l.id)];
    const groups = layers.map(layer => meshes.map((_, i) => i).filter(i => layerIDs[i] === layer));
    if (groups.some(g => !g.length)) throw Error('Missing layer: ' + asset.id);
    const sockets = (asset.sockets || []).map(s => [s.id, scene.getObjectByName(s.node).getWorldPosition(new Vector3())]);
    const animations = samples(asset, clips, scene, meshes, views.includes('isometric'));
    for (const view of views) {
        const dirs = directions(asset.category, view);
        const {matrices, width, height, ox, oy} = camera(asset, view, dirs, animations);
        const brush = asset.category === 'terrain' ? terrainBrush(asset.id, palette) : null;
        const draw = rasterizer(width, height, ox, oy, parts, brush);
        const meta = {id:asset.id, width, height, origin:{x:ox/width, y:oy/height}, view,
            directions:dirs.map(({id,radians})=>({id,radians})), source_glb:asset.lods[0].sha256,
            palette, animations:[], layers:{}, sockets:{}};
        const pixels = [], ids = new Map();
        function add(frame, m, group) {
            const data = draw(frame, m, group, asset.category !== 'terrain');
            const hash = createHash('sha256').update(data).digest('hex');
            if (!ids.has(hash)) { ids.set(hash, pixels.length); pixels.push(data); }
            return ids.get(hash);
        }
        for (let i = 0; i < dirs.length; i++) {
            const m = matrices[i], direction = dirs[i].id;
            for (const [id, p] of sockets) {
                (meta.sockets[id] ??= {})[direction] = {
                    x: +(ox + p.x*m[0] + p.z*m[1]).toFixed(4),
                    y: +(oy + p.x*m[2] + p.y*m[3] + p.z*m[4]).toFixed(4)
                };
            }
            for (let j = 1; j < layers.length; j++) {
                (meta.layers[layers[j]] ??= {})[direction] = add(animations[0].frames[0], m, groups[j]);
            }
            for (const clip of animations) {
                const frames = clip.frames.map(frame => add(frame, m, groups[0]));
                meta.animations.push({...clip, direction, frames});
            }
        }
        const target = join(output, view, asset.id);
        mkdirSync(target, {recursive:true});
        writeFileSync(join(target,'pixels.bin'), Buffer.concat(pixels));
        writeFileSync(join(target,'frames.json'), JSON.stringify(meta));
        console.log(view, asset.id, width, height, pixels.length);
    }
}

const selected = new Set(process.argv.slice(2));
for (const [folder, views] of [[join(root,'internal/gamemaker/asset_packs/aurago-pirates-3d'), ['side','top']],
    [join(here,'production/isometric-glb'), ['isometric']]]) {
    const manifest = JSON.parse(readFileSync(join(folder,'manifest.json')));
    for (const asset of manifest.assets) if (!selected.size || selected.has(asset.id)) await render(asset, folder, views);
}
