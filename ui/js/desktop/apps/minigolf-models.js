/* AuraGolf - the props kits and the optional model pack (ui/3d/minigolf/models-v1/).
 *
 * The pack holds Tripo-built replacements for single kit props, one GLB per model (see
 * assets/minigolf/models/). Every GLB carries the kit node name `prop-<look>-<prop>` and the kit
 * material contract, so a replacement only has to take the place of the kit node: applyModelPack()
 * swaps it in and hands the kit's prop info (tags, radius, spin) over to it, with the height of the
 * pack manifest. buildProps() and propBoundsOf() then read the replacement exactly like the kit
 * prop. Without the pack, or when one model fails to load, the kit prop stays.
 *
 * createKitLoader() fetches a kit and the models of its look together; the scene keeps the cache.
 */
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const MODEL_PACK_DIR = '/3d/minigolf/models-v1';
const MODEL_FILE = /^[A-Za-z0-9._-]+\.glb$/;

/* The models of one look in a pack manifest, without entries that could not name a file. */
export function packModels(manifest, look) {
    const models = Array.isArray(manifest?.models) ? manifest.models : [];
    return models.filter(entry => entry && entry.look === look && typeof entry.node === 'string'
        && entry.node.startsWith('prop-' + look + '-') && typeof entry.model === 'string' && MODEL_FILE.test(entry.model));
}

function positive(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : fallback;
}

/* Swaps the kit props of `models` for their pack nodes and returns how many were replaced. A model
 * whose node is missing in the kit or in its own scene, or whose kit node carries no prop info, is
 * skipped. The kit node is never rendered before the swap, so nothing has to be released here. */
export function applyModelPack(kit, models) {
    if (!kit || typeof kit.getObjectByName !== 'function' || !Array.isArray(models)) return 0;
    let replaced = 0;
    for (const entry of models) {
        const current = kit.getObjectByName(entry.node);
        const info = current?.userData?.aurago_prop;
        const node = entry.scene?.getObjectByName?.(entry.node);
        if (!current?.parent || !info || !node) continue;
        node.removeFromParent();
        node.position.copy(current.position); node.quaternion.copy(current.quaternion); node.scale.copy(current.scale);
        node.userData = { ...node.userData, aurago_prop: { ...info, height: positive(entry.height, info.height), triangles: positive(entry.triangles, info.triangles) } };
        current.parent.add(node);
        current.removeFromParent();
        replaced++;
    }
    return replaced;
}

async function fetchBytes(url) {
    const response = await fetch(url);
    if (!response.ok) throw Error('minigolf_asset');
    return response.arrayBuffer();
}

const parseScene = bytes => new GLTFLoader().parseAsync(bytes, '').then(gltf => gltf.scene);

/* The kits of one scene. The pack manifest is read once and the models of a look once; a missing
 * manifest or a model that fails to load leaves the kit prop in place. load() rejects when the kit
 * itself fails and forgets the look, so the next call retries. `replaced` counts the swapped props. */
export function createKitLoader({ assetURL = path => path, loadBytes = fetchBytes, parse = parseScene } = {}) {
    let manifest = null, replaced = 0;
    const pending = new Map(), packs = new Map();
    function readManifest() {
        if (!manifest) manifest = Promise.resolve().then(() => loadBytes(assetURL(MODEL_PACK_DIR + '/manifest.json')))
            .then(bytes => JSON.parse(new TextDecoder().decode(bytes)))
            .catch(() => null);
        return manifest;
    }
    function packFor(look) {
        if (!packs.has(look)) packs.set(look, readManifest().then(list => {
            const wanted = packModels(list, look);
            if (!wanted.length) return [];
            return Promise.all(wanted.map(entry => Promise.resolve().then(() => loadBytes(assetURL(MODEL_PACK_DIR + '/' + entry.model)))
                .then(parse)
                .then(scene => ({ ...entry, scene }))
                .catch(() => null)))
                .then(loaded => loaded.filter(Boolean));
        }).catch(() => []));
        return packs.get(look);
    }
    function load(look) {
        if (!pending.has(look)) pending.set(look, Promise.all([Promise.resolve().then(() => loadBytes(assetURL(`/3d/minigolf/props-${look}.glb`))).then(parse), packFor(look)])
            .then(([kit, models]) => { replaced += applyModelPack(kit, models); return kit; })
            .catch(error => { pending.delete(look); throw error; }));
        return pending.get(look);
    }
    return { load, get replaced() { return replaced; } };
}
