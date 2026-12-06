// Forma props use real GLTFLoader geometry in both staged rendering and layout.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadPlayer, plain } from '../storymaker-test-support.mjs';
import { t } from '../storymaker-test-context.mjs';

const SM = loadPlayer({ TextDecoder, StorymakerVendor: { THREE, GLTFLoader } }).StorymakerCore;

function glb(edit = () => {}) {
    const json = {
        asset: { version: '2.0' },
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0, translation: [16, 5, -12] }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
        buffers: [{ byteLength: 36 }],
        bufferViews: [{ buffer: 0, byteLength: 36 }],
        accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-3, 0, 0], max: [3, 2, 0] }]
    };
    edit(json);
    const ascii = JSON.stringify(json);
    const encoded = Buffer.from(ascii.padEnd(Math.ceil(ascii.length / 4) * 4));
    const data = Buffer.alloc(28 + encoded.length + 36);
    data.write('glTF', 0);
    data.writeUInt32LE(2, 4);
    data.writeUInt32LE(data.length, 8);
    data.writeUInt32LE(encoded.length, 12);
    data.write('JSON', 16);
    encoded.copy(data, 20);
    data.writeUInt32LE(36, 20 + encoded.length);
    data.write('BIN\0', 24 + encoded.length);
    [-3,0,0, 3,0,0, 0,2,0].forEach((value, i) => data.writeFloatLE(value, 28 + encoded.length + i * 4));
    return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
}

const bytes = glb();
const hash = createHash('sha256').update(new Uint8Array(bytes)).digest('hex');
const modelPath = 'forma/' + hash + '.glb', key = 'model:' + modelPath, id = 'prop.forma-' + hash;
const entry = { id, kind: 'prop', name: 'Forma prop', forma_model: modelPath, size: { h: 0.32 }, anchor: { x: 0.5, y: 1 } };
const catalog = {
    schema: 'storymaker-catalog/2',
    entries: [entry, { id: 'env.plain-stage', kind: 'environment' }],
    files: [{ path: modelPath, bytes: bytes.byteLength, sha256: hash, type: 'model/gltf-binary' }]
};
const story = {
    schema: 'storymaker/1', cast: [], style: { captions: false }, scenes: [{
        id: 'first', duration: 3, narration: '', silent: true, props: [{ id: 'existing', item: id, at: 'left' }],
        beats: [{ do: 'show', item: id, id: 'shown', at: 'right', entry: 'fade', duration: 0.25 }]
    }]
};

t.check('Forma props and show beats request only the content-addressed model, with the normal layout and visibility', async () => {
    const rt = new SM.workerPlayer.Runtime({ makeCanvas: () => ({ getContext: () => ({}) }) });
    const compiled = await rt.handle({ type: 'compile', story, catalog });
    assert.deepEqual(plain(compiled.payload.needs), [key]);
    assert.deepEqual(plain(compiled.payload.missing), [key]);
    const shown = rt.timeline.scenes[0].entities.find(e => e.id === 'shown');
    assert.ok(SM.scene.evalEntity(shown, 0).alpha < SM.scene.evalEntity(shown, 1).alpha);
    const ready = await rt.handle({ type: 'assets', assets: { [key]: bytes } });
    assert.equal(ready.payload.missing.length, 0);
    const measured = await rt.handle({ type: 'layout' });
    assert.equal(measured.payload.layout[0].missing, 0);
    assert.deepEqual(plain(measured.payload.layout[0].props.map(prop => prop.id)), ['existing', 'shown']);
    for (const prop of measured.payload.layout[0].props) assert.ok(prop.box[2] > 0 && prop.box[3] > 0);
    assert.throws(() => SM.codescene.build(api => api.add(id), { catalog, sceneId: 'code', aspect: '16:9' }), /storyboard props or show beats/);
    await rt.handle({ type: 'dispose' });
    assert.equal(Object.keys(rt.textureData).length, 0);
});

t.check('Forma prop admission checks exact path and digest plus the static GLB subset', async () => {
    for (const invalid of [{ ...entry, forma_model: 'forma/' + 'a'.repeat(64) + '.glb' }, { ...entry, file: modelPath }]) {
        const badCatalog = { ...catalog, entries: [invalid, catalog.entries[1]] };
        assert.equal(SM.compile(story, {}, badCatalog).needs.length, 0);
        await assert.rejects(SM.models.load(badCatalog, modelPath, bytes, () => true), /Unlisted Forma model/);
    }
    const tampered = bytes.slice(0);
    new Uint8Array(tampered)[tampered.byteLength - 1] ^= 1;
    await assert.rejects(SM.models.load(catalog, modelPath, tampered, () => true), /integrity/);
    assert.throws(() => SM.models.glb(bytes), /structural limits/, 'models without skins still fail the character path');
    assert.throws(() => SM.models.glb(glb(j => { j.nodes[0].skin = 0; }), true), /Forma model node/);
    assert.throws(() => SM.models.glb(glb(j => { j.images = [{ bufferView: 0, mimeType: 'image/png' }]; }), true), /structural limits/);
    assert.throws(() => SM.models.glb(glb(j => { j.buffers[0].uri = 'https://example.invalid/mesh.bin'; }), true), /unsupported model resource/);
    assert.throws(() => SM.models.glb(glb(j => {
        j.nodes = Array.from({ length: 65 }, () => ({ mesh: 0 }));
        j.scenes[0].nodes = j.nodes.map((_, i) => i);
    }), true), /mesh or triangle budget/);
    assert.throws(() => SM.models.glb(glb(j => {
        j.meshes[0].primitives = Array.from({ length: 10001 }, () => ({ attributes: { POSITION: 0 } }));
        j.nodes = Array.from({ length: 6 }, () => ({ mesh: 0 }));
        j.scenes[0].nodes = j.nodes.map((_, i) => i);
    }), true), /mesh or triangle budget/, 'repeated draws count toward the triangle limit');
});
