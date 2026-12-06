// Storymaker app assets: what the parent hands the sandboxed player. The catalog (catalog.json and the part files it lists)
// and the fonts come from the static files below /img/storymaker and /fonts, the code-scene bundles from the project API.
// prepare() builds the first `load` message; resolve() answers `need_assets` and serves only what the catalog lists
// (rig.file, entries[].file, its fonts) or the bundle of a code scene of the loaded story; every other key is answered in
// `missing`, never silently. Parsed files and font bytes are cached per catalog version. Classic script, publishes
// S.createAssets.
(function () {
    'use strict';

    const S = window.StorymakerParts = window.StorymakerParts || {};
    const FORMA_ITEM = /^prop\.forma-([0-9a-f]{64})$/;

    function formaItems(story) {
        const ids = new Set();
        for (const scene of S.model.scenesOf(story)) {
            for (const prop of (Array.isArray(scene?.props) ? scene.props : [])) {
                if (FORMA_ITEM.test(prop?.item)) ids.add(prop.item);
            }
            for (const beat of (Array.isArray(scene?.beats) ? scene.beats : [])) {
                if (beat?.do === 'show' && FORMA_ITEM.test(beat.item)) ids.add(beat.item);
            }
        }
        return ids;
    }
    const KEY_RE = /^(catalog|font|bundle|texture|model):(\S{1,230})$/;
    const FONT_FILE_RE = /^\/fonts\/(qr\/)?[A-Za-z0-9_.-]+$/;

    function createAssets(api) {
        let catalogPromise = null;
        let current = null;           // {raw, index, paths}
        const cache = new Map();      // asset key -> parsed JSON or ArrayBuffer
        let project = null;
        let projectSequence = 0;

        async function projectCatalog(raw, story, id, includeLibrary) {
            const seq = ++projectSequence;
            if (project && project.id !== id) project = null;
            const used = formaItems(story);
            if (!includeLibrary && !used.size) return { catalog: raw, index: current.index };
            if (!project || [...used].some(key => !project.models.has(key))) {
                let answer;
                try {
                    answer = await api.formaModels(id);
                } catch (err) {
                    if (used.size) throw err;
                    return { catalog: raw, index: current.index };
                }
                if (seq !== projectSequence) return { catalog: raw, index: current.index };
                const models = new Map();
                for (const model of answer.models || []) {
                    const match = FORMA_ITEM.exec(model.item);
                    if (!match || !Number.isSafeInteger(model.bytes) || model.bytes < 1 || model.bytes > 8 * 1048576 || models.size >= 24) throw new Error('Invalid Forma model.');
                    const file = { path: 'forma/' + match[1] + '.glb', sha256: match[1], type: 'model/gltf-binary', bytes: model.bytes };
                    const entry = { id: model.item, name: model.name, kind: 'prop', forma_model: file.path, size: { h: 0.32 }, anchor: { x: 0.5, y: 1 } };
                    models.set(model.item, { file, entry });
                }
                project = { id, models, cache: new Map() };
            }
            const entries = [], files = [];
            for (const item of used) {
                const model = project.models.get(item);
                if (!model) throw new Error('Missing Forma model.');
                entries.push(model.entry);
                files.push(model.file);
            }
            const catalog = Object.assign({}, raw, { entries: raw.entries.concat(entries), files: (raw.files || []).concat(files) });
            const all = Array.from(project.models.values(), m => m.entry);
            return { catalog, index: S.model.indexCatalog(Object.assign({}, raw, { entries: raw.entries.concat(all) })) };
        }

        function allowedPaths(raw) {
            const paths = new Set();
            if (raw.rig && typeof raw.rig.file === 'string') paths.add(raw.rig.file);
            (raw.entries || []).forEach(entry => { if (entry && typeof entry.file === 'string') paths.add(entry.file); });
            (raw.files || []).forEach(file => { if (file && typeof file.path === 'string') paths.add(file.path); });
            return paths;
        }

        function loadCatalog() {
            if (!catalogPromise) {
                catalogPromise = api.catalogJSON('catalog.json').then(async raw => {
                    // the coverage file travels on the catalog as glyph_data: in memory only, never in catalog.json
                    if (raw && raw.glyphs && typeof raw.glyphs.file === 'string') raw.glyph_data = await api.catalogJSON(raw.glyphs.file);
                    if (raw && raw.icons && typeof raw.icons.file === 'string') raw.icon_data = await api.catalogJSON(raw.icons.file);
                    return raw;
                }).then(raw => {
                    if (!raw || !['storymaker-catalog/1', 'storymaker-catalog/2'].includes(raw.schema) || !Array.isArray(raw.entries)) throw S.errors.normalize({ message: 'The catalog has an unknown format.' });
                    if (current && current.raw.version !== raw.version) cache.clear();
                    current = { raw, index: S.model.indexCatalog(raw), paths: allowedPaths(raw) };
                    return current;
                }, err => {
                    catalogPromise = null;
                    throw err;
                });
            }
            return catalogPromise;
        }

        async function cached(key, fetcher) {
            if (cache.has(key)) return cache.get(key);
            const value = await fetcher();
            cache.set(key, value);
            return value;
        }

        function fontFaces(raw, name) {
            return (raw.fonts || []).filter(font => font && font.name === name && typeof font.file === 'string' && FONT_FILE_RE.test(font.file));
        }

        // The fonts the story uses, as the `load.fonts` entries {name, family, weight, data}.
        async function fontsFor(raw, story) {
            const name = story && story.style && story.style.font ? story.style.font : 'default';
            const faces = fontFaces(raw, name);
            return Promise.all(faces.map(async face => ({
                name: face.name,
                family: String(face.family),
                weight: Number(face.weight),
                data: await cached('font:' + face.name + '/' + face.weight, () => api.fontBuffer(face.file))
            })));
        }

        // glyphFace(raw, id): the fallback face of the coverage file, with its file and max_bytes. Its key is always font:<id>/400.
        function glyphFace(raw, id) {
            const faces = raw.glyph_data && Array.isArray(raw.glyph_data.faces) ? raw.glyph_data.faces : [];
            return faces.find(face => face && face.id === id && typeof face.file === 'string' && FONT_FILE_RE.test(face.file));
        }

        function codeSceneIds(story) {
            return S.model.scenesOf(story).filter(scene => scene && scene.kind === 'code' && typeof scene.id === 'string').map(scene => scene.id);
        }

        // prepare(story, projectId) -> the parts of the `load` message that do not depend on the story text
        async function prepare(story, projectId, includeLibrary) {
            const { raw } = await loadCatalog();
            const prepared = await projectCatalog(raw, story, projectId, includeLibrary);
            const assets = {};
            if (raw.rig && raw.rig.file) assets['catalog:' + raw.rig.file] = await cached('catalog:' + raw.rig.file, () => api.catalogJSON(raw.rig.file));
            const fonts = await fontsFor(raw, story);
            const bundles = {};
            await Promise.all(codeSceneIds(story).map(async id => {
                try {
                    const text = await api.getBundle(projectId, id);
                    if (typeof text === 'string') bundles[id] = text;
                } catch (_) { /* the player reports the scene without a bundle */ }
            }));
            return { catalog: prepared.catalog, index: prepared.index, assets, fonts, code_bundles: bundles };
        }

        // resolve(keys, story, projectId) -> {assets, missing}
        async function resolve(keys, story, projectId) {
            const { raw, paths } = await loadCatalog();
            const assets = {};
            const missing = [];
            const codeIds = new Set(codeSceneIds(story));
            const used = formaItems(story);
            const local = project && project.id === projectId ? project : null;
            await Promise.all((Array.isArray(keys) ? keys : []).map(async key => {
                const m = typeof key === 'string' ? KEY_RE.exec(key) : null;
                if (!m) { missing.push(String(key).slice(0, 240)); return; }
                try {
                    if (m[1] === 'catalog') {
                        if (!paths.has(m[2])) { missing.push(key); return; }
                        assets[key] = await cached(key, () => api.catalogJSON(m[2]));
                    } else if (m[1] === 'model' && m[2].startsWith('forma/')) {
                        const match = /^forma\/([0-9a-f]{64})\.glb$/.exec(m[2]);
                        const item = match && 'prop.forma-' + match[1];
                        const model = local && used.has(item) && local.models.get(item);
                        if (!model) { missing.push(key); return; }
                        if (!local.cache.has(item)) local.cache.set(item, await api.textureBuffer(model.file, projectId));
                        assets[key] = local.cache.get(item);
                    } else if (m[1] === 'texture' || m[1] === 'model') {
                        const types = m[1] === 'model' ? ['model/gltf-binary'] : ['image/png','image/webp','image/jpeg'];
                        const file = (raw.files || []).find(file => file.path === m[2] && types.includes(file.type));
                        if (!file || !paths.has(m[2])) { missing.push(key); return; }
                        assets[key] = await cached(key, () => api.textureBuffer(file));
                    } else if (m[1] === 'font') {
                        const parts = /^([^/]+)\/(\d{3})$/.exec(m[2]);
                        const face = parts && (fontFaces(raw, parts[1]).find(font => String(font.weight) === parts[2]) || (parts[2] === '400' && glyphFace(raw, parts[1])));
                        if (!face) { missing.push(key); return; }
                        assets[key] = await cached(key, () => api.fontBuffer(face.file, face.max_bytes));
                    } else if (m[1] === 'bundle') {
                        if (!codeIds.has(m[2])) { missing.push(key); return; }
                        const text = await api.getBundle(projectId, m[2]);
                        if (typeof text === 'string') assets[key] = text; else missing.push(key);
                    }
                } catch (_) {
                    missing.push(key);
                }
            }));
            return { assets, missing };
        }

        return { loadCatalog, prepare, resolve, index: () => (current ? current.index : null), raw: () => (current ? current.raw : null) };
    }

    S.createAssets = createAssets;
})();
