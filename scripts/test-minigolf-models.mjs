import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import * as THREE from 'three';
import { MODEL_PACK_DIR, applyModelPack, createKitLoader, packModels } from '../ui/js/desktop/apps/minigolf-models.js';
import { TROPHY_MODEL, createTrophy, dimpledBall, dropHeight } from '../ui/js/desktop/apps/minigolf-trophy.js';

// ---- 1. The models of a look in a manifest ----
const listing = {
    models: [
        { look: 'pirate', node: 'prop-pirate-shell', model: 'pirate-shell.glb' },
        { look: 'temple', node: 'prop-temple-bush', model: 'temple-bush.glb' },
        { look: 'pirate', node: 'prop-temple-bush', model: 'x.glb' },
        { look: 'pirate', node: 'prop-pirate-rock', model: '../rock.glb' },
        { look: 'pirate', node: 'prop-pirate-rock', model: 'a/b.glb' },
        { look: 'pirate', node: 'prop-pirate-rock', model: 'rock.glb?x=1' },
        { look: 'pirate', node: 'prop-pirate-rock' },
        null
    ]
};
assert.deepEqual(packModels(listing, 'pirate').map(entry => entry.model), ['pirate-shell.glb']);
assert.deepEqual(packModels(listing, 'temple').map(entry => entry.model), ['temple-bush.glb']);
assert.deepEqual(packModels(listing, 'moon'), []);
assert.deepEqual(packModels(null, 'pirate'), []);
assert.deepEqual(packModels({ models: 'nope' }, 'pirate'), []);

// ---- 2. Swapping kit props for pack models ----
function prop(name, info) {
    const node = new THREE.Object3D();
    node.name = name;
    node.userData = { aurago_prop: info };
    return node;
}
function kitOf(...nodes) {
    const kit = new THREE.Group();
    for (const node of nodes) kit.add(node);
    return kit;
}
function sceneOf(name) {
    const scene = new THREE.Group(), node = prop(name, {});
    scene.add(node);
    return { scene, node };
}

const shellInfo = { radius: 0.237, height: 0.145, tags: ['flat', 'scatter'], triangles: 784 };
const kit = kitOf(prop('prop-pirate-shell', shellInfo), prop('prop-pirate-rock', { radius: 0.5, height: 0.321, tags: [] }));
const shell = sceneOf('prop-pirate-shell');
assert.equal(applyModelPack(kit, [{ node: 'prop-pirate-shell', height: 0.133, triangles: 1199, scene: shell.scene }]), 1);
assert.equal(kit.getObjectByName('prop-pirate-shell'), shell.node);
assert.equal(shell.node.parent, kit);
assert.equal(shell.scene.children.length, 0);
assert.deepEqual(shell.node.userData.aurago_prop, { radius: 0.237, height: 0.133, tags: ['flat', 'scatter'], triangles: 1199 });
assert.equal(kit.children.length, 2);
assert.equal(kit.getObjectByName('prop-pirate-rock').userData.aurago_prop.height, 0.321);
// A model without a kit node, without its own node or without kit prop info is skipped.
assert.equal(applyModelPack(kit, [{ node: 'prop-pirate-bush', height: 1, scene: sceneOf('prop-pirate-bush').scene }]), 0);
assert.equal(applyModelPack(kit, [{ node: 'prop-pirate-rock', height: 1, scene: new THREE.Group() }]), 0);
assert.equal(applyModelPack(kitOf(prop('prop-pirate-rock', undefined)), [{ node: 'prop-pirate-rock', height: 1, scene: sceneOf('prop-pirate-rock').scene }]), 0);
assert.equal(applyModelPack(kit, null), 0);
assert.equal(applyModelPack(null, []), 0);
// Without a usable height the kit height stays.
const kept = kitOf(prop('prop-pirate-shell', shellInfo)), keptShell = sceneOf('prop-pirate-shell');
assert.equal(applyModelPack(kept, [{ node: 'prop-pirate-shell', height: 'tall', scene: keptShell.scene }]), 1);
assert.equal(keptShell.node.userData.aurago_prop.height, 0.145);
assert.equal(keptShell.node.userData.aurago_prop.triangles, 784);
// A later model for the same node takes the place of the earlier one.
const again = sceneOf('prop-pirate-shell');
assert.equal(applyModelPack(kept, [{ node: 'prop-pirate-shell', height: 0.2, scene: again.scene }]), 1);
assert.equal(kept.getObjectByName('prop-pirate-shell'), again.node);
assert.equal(again.node.userData.aurago_prop.height, 0.2);

// ---- 3. The kit loader with the pack ----
const packManifest = {
    version: 1, models: [
        { look: 'pirate', node: 'prop-pirate-shell', model: 'pirate-shell.glb', height: 0.133, triangles: 1199 },
        { look: 'pirate', node: 'prop-pirate-rock', model: 'pirate-rock.glb', height: 0.481, triangles: 2340 },
        { look: 'temple', node: 'prop-temple-bush', model: 'temple-bush.glb', height: 1.048, triangles: 2982 }
    ]
};
const base = '/assets' + MODEL_PACK_DIR + '/';
const files = {
    '/assets/3d/minigolf/props-pirate.glb': { kit: 'pirate' },
    '/assets/3d/minigolf/props-temple.glb': { kit: 'temple' },
    [base + 'manifest.json']: new TextEncoder().encode(JSON.stringify(packManifest)),
    [base + 'pirate-shell.glb']: { name: 'prop-pirate-shell' },
    [base + 'pirate-rock.glb']: { name: 'prop-pirate-rock' },
    [base + 'temple-bush.glb']: { name: 'prop-temple-bush' }
};
function fakeServer(missing = []) {
    const calls = [];
    const loadBytes = async url => {
        calls.push(url);
        if (missing.includes(url) || !(url in files)) throw Error('404 ' + url);
        return files[url];
    };
    const parse = async marker => {
        const scene = new THREE.Group();
        if (marker.kit) for (const name of ['shell', 'rock', 'bush']) scene.add(prop(`prop-${marker.kit}-${name}`, { radius: 1, height: 1, tags: [] }));
        else scene.add(prop(marker.name, {}));
        return scene;
    };
    return { calls, loadBytes, parse };
}
const assetURL = path => '/assets' + path;

const server = fakeServer();
const loader = createKitLoader({ assetURL, loadBytes: server.loadBytes, parse: server.parse });
const pirate = await loader.load('pirate');
assert.equal(pirate.getObjectByName('prop-pirate-shell').userData.aurago_prop.height, 0.133);
assert.equal(pirate.getObjectByName('prop-pirate-rock').userData.aurago_prop.height, 0.481);
assert.equal(pirate.getObjectByName('prop-pirate-bush').userData.aurago_prop.height, 1);
assert.equal(loader.replaced, 2);
assert.equal(await loader.load('pirate'), pirate);
const temple = await loader.load('temple');
assert.equal(temple.getObjectByName('prop-temple-bush').userData.aurago_prop.height, 1.048);
assert.equal(temple.getObjectByName('prop-temple-shell').userData.aurago_prop.height, 1);
assert.equal(loader.replaced, 3);
assert.equal(server.calls.filter(url => url.endsWith('manifest.json')).length, 1);
assert.equal(server.calls.filter(url => url.endsWith('pirate-shell.glb')).length, 1);
assert.equal(server.calls.filter(url => url.endsWith('temple-bush.glb')).length, 1);

// A model that fails to load leaves its kit prop in place.
const flaky = fakeServer([base + 'pirate-rock.glb']);
const partial = createKitLoader({ assetURL, loadBytes: flaky.loadBytes, parse: flaky.parse });
const partialKit = await partial.load('pirate');
assert.equal(partialKit.getObjectByName('prop-pirate-shell').userData.aurago_prop.height, 0.133);
assert.equal(partialKit.getObjectByName('prop-pirate-rock').userData.aurago_prop.height, 1);
assert.equal(partial.replaced, 1);

// Without the manifest the kit stays as it is.
const bare = fakeServer([base + 'manifest.json']);
const plain = createKitLoader({ assetURL, loadBytes: bare.loadBytes, parse: bare.parse });
const plainKit = await plain.load('pirate');
assert.equal(plainKit.getObjectByName('prop-pirate-shell').userData.aurago_prop.height, 1);
assert.equal(plain.replaced, 0);
assert.deepEqual(bare.calls, ['/assets/3d/minigolf/props-pirate.glb', base + 'manifest.json']);

// A failed kit fetch rejects and is retried by the next call, without fetching the models twice.
let attempts = 0;
const retryServer = fakeServer();
const retry = createKitLoader({
    assetURL, parse: retryServer.parse,
    loadBytes: url => { if (url.endsWith('props-pirate.glb') && ++attempts === 1) throw Error('offline'); return retryServer.loadBytes(url); }
});
await assert.rejects(retry.load('pirate'), /offline/);
const retried = await retry.load('pirate');
assert.equal(retried.getObjectByName('prop-pirate-shell').userData.aurago_prop.height, 0.133);
assert.equal(attempts, 2);
assert.equal(retryServer.calls.filter(url => url.endsWith('pirate-shell.glb')).length, 1);
assert.equal(retryServer.calls.filter(url => url.endsWith('manifest.json')).length, 1);

// ---- 4. The pack in the repository ----
function glbJson(bytes) {
    assert.equal(bytes.toString('latin1', 0, 4), 'glTF');
    assert.equal(bytes.readUInt32LE(8), bytes.length);
    assert.equal(bytes.readUInt32LE(16), 0x4E4F534A);
    return JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
}
const kitManifest = JSON.parse(await fs.readFile('ui/3d/minigolf/manifest.json', 'utf8'));
const kitProps = {};
for (const [look, entry] of Object.entries(kitManifest.kits)) for (const [name, info] of Object.entries(entry.props)) kitProps[`prop-${look}-${name}`] = info;
const roster = JSON.parse(await fs.readFile('assets/minigolf/models/models.json', 'utf8'));
const pack = JSON.parse(await fs.readFile(`${MODEL_PACK_DIR.replace('/3d/minigolf/', 'ui/3d/minigolf/')}/manifest.json`, 'utf8'));
assert.equal(pack.version, 1);
assert.equal(pack.models.length, 37);
// The newest props, each in place of its kit prop.
for (const id of ['pirate-cannon', 'temple-totem', 'temple-idol', 'moon-rover', 'moon-boulder', 'volcano-maple']) {
    assert.ok(pack.models.some(entry => entry.id === id), `${id} is in the pack`);
}
const notice = await fs.readFile('ui/3d/minigolf/models-v1/NOTICE.txt', 'utf8');
// No signed or expiring URL, account or token may reach a provenance record.
async function provenance(id) {
    const text = await fs.readFile(`assets/minigolf/models/${id}/generation.json`, 'utf8');
    assert.ok(!/https?:|X-Amz|Signature=|Bearer |token/i.test(text), `${id} provenance holds no URL or token`);
    const record = JSON.parse(text);
    assert.equal(record.model, id);
    assert.match(record.tripo.raw_mesh_sha256, /^[0-9a-f]{64}$/, `${id} records the raw digest`);
    assert.ok(record.tripo.prompt_text && record.tripo.task_id && record.tripo.model_id && record.tripo.export.export_id, `${id} records its Tripo run`);
}
assert.deepEqual(pack.models.map(entry => entry.id), roster.models.map(entry => entry.id));
let total = 0;
for (const entry of pack.models) {
    await provenance(entry.id);
    assert.ok(notice.includes(`- ${entry.model} replaces ${entry.node}`), `the notice covers ${entry.model}`);
    assert.equal(entry.node, `prop-${entry.look}-${entry.prop}`, `${entry.id} carries the kit node name`);
    assert.equal(entry.model, `${entry.id}.glb`);
    const kitProp = kitProps[entry.node];
    assert.ok(kitProp, `${entry.node} is a prop of the kit`);
    assert.equal(entry.kitRadius, kitProp.radius);
    assert.equal(entry.kitHeight, kitProp.height);
    assert.ok(entry.radius > 0 && entry.radius <= entry.kitRadius + 1e-6, `${entry.id} fits the kit radius`);
    assert.ok(entry.height > 0 && entry.height <= entry.kitHeight * 1.5 + 1e-6, `${entry.id} stays within 1.5 times the kit height`);
    const bytes = await fs.readFile(`ui/3d/minigolf/models-v1/${entry.model}`);
    assert.equal(bytes.length, entry.bytes, `${entry.id} has the declared size`);
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), entry.sha256, `${entry.id} has the declared digest`);
    total += bytes.length;
    const document = glbJson(bytes);
    const node = document.nodes.find(candidate => candidate.name === entry.node);
    assert.ok(node, `${entry.id} holds the node ${entry.node}`);
    assert.deepEqual([node.translation, node.rotation, node.scale], [undefined, undefined, undefined], `${entry.id} sits untransformed at the origin`);
    assert.equal(document.meshes[node.mesh].primitives.length, 1);
    const primitive = document.meshes[node.mesh].primitives[0];
    assert.ok('COLOR_0' in primitive.attributes, `${entry.id} carries the kit palette`);
    assert.equal(document.materials[primitive.material].extras.aurago_kind, entry.kind, `${entry.id} speaks the kit material contract`);
    assert.equal(document.accessors[primitive.indices].count / 3, entry.triangles, `${entry.id} has the declared triangle count`);
    assert.ok(entry.triangles <= roster.models.find(model => model.id === entry.id).triangles * 1.1, `${entry.id} stays in its triangle budget`);
}
assert.equal(pack.totalBytes, total);
assert.ok(total <= 4 * 1024 * 1024, `the pack stays below 4 MiB (${total} bytes)`);

// ---- 5. The trophy beside the pack ----
assert.equal(TROPHY_MODEL, `${MODEL_PACK_DIR}/trophy.glb`);
const cupBytes = await fs.readFile('ui/3d/minigolf/models-v1/trophy.glb');
assert.ok(cupBytes.length <= 500 * 1024, `the trophy stays below 500 KiB (${cupBytes.length} bytes)`);
assert.ok(total + cupBytes.length <= 4 * 1024 * 1024, 'pack and trophy together stay below 4 MiB');
await provenance('trophy');
const made = JSON.parse(await fs.readFile('assets/minigolf/models/trophy/generation.json', 'utf8')).processing;
assert.equal(cupBytes.length, made.bytes);
assert.equal(crypto.createHash('sha256').update(cupBytes).digest('hex'), made.sha256);
assert.ok(notice.includes('- trophy.glb'), 'the notice covers the trophy');
const cup = glbJson(cupBytes);
assert.deepEqual(cup.materials.map(material => material.name).sort(), ['trophy-flag', 'trophy-gold', 'trophy-line', 'trophy-wood']);
assert.equal(cup.images, undefined, 'the trophy ships no textures');
const [, ballHeight, , ballRadius] = cup.nodes.find(node => node.name === 'trophy').extras.ball;
assert.ok(ballHeight > .7 && ballHeight < .9 && ballRadius > .15 && ballRadius < .25, 'the ball sits in the cup');
const bounds = cup.meshes[0].primitives.map(primitive => cup.accessors[primitive.attributes.POSITION]);
assert.ok(Math.abs(Math.min(...bounds.map(accessor => accessor.min[1]))) < .002, 'the plinth stands on y = 0');
assert.equal(cup.meshes[0].primitives.reduce((sum, primitive) => sum + cup.accessors[primitive.indices].count / 3, 0), made.triangles);

// The dimpled ball: never outside its radius, at most the dimple depth inside, unit normals.
const golfBall = dimpledBall(.2, 8), at = new THREE.Vector3();
let inner = Infinity, outer = 0;
for (let i = 0; i < golfBall.attributes.position.count; i++) {
    const distance = at.fromBufferAttribute(golfBall.attributes.position, i).length();
    inner = Math.min(inner, distance); outer = Math.max(outer, distance);
    assert.ok(Math.abs(at.fromBufferAttribute(golfBall.attributes.normal, i).length() - 1) < 1e-4);
}
assert.ok(outer <= .2 + 1e-6 && inner < .199 && inner > .19, `dimples of the ball: ${inner}..${outer}`);
golfBall.dispose();
assert.ok(dropHeight(0) > .4 && dropHeight(.5) < 1e-9 && dropHeight(.65) > 0 && dropHeight(1) === 0);

// Tier low and a browser without WebGL 2 leave the SVG: nothing is fetched and the host stays untouched.
let fetched = 0;
const slot = createTrophy({ loadBytes: async () => { fetched++; return new ArrayBuffer(0); } });
const host = { dataset: {} };
slot.mount(host, { tier: 'high' });
globalThis.WebGL2RenderingContext = function () {};
slot.mount(host, { tier: 'low' });
slot.mount(null);
delete globalThis.WebGL2RenderingContext;
assert.equal(fetched, 0);
assert.deepEqual(host.dataset, {});
slot.release();

console.log(`minigolf trophy: ${cupBytes.length} bytes, ${made.triangles} triangles`);
console.log(`minigolf models: ${pack.models.length} models, ${total} bytes, loader and swap checks passed`);
