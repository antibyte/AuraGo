/* StarTrader models: manifest, reference-counted GLB cache, primitive stand-ins and livery-tinted ship instances. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const ROOT = '/3d/startrader/v1/';
    const FETCH_TIMEOUT_MS = 20000;
    const CONCURRENCY = 4;
    const RELOAD_KEY = 'aurago.startrader.version-reload';
    const RELOAD_MAX = 3;
    const BODY = 'st_body';
    /* Material names of the legacy kit; stand-ins use them and an old GLB that still carries them is understood. */
    const NAMES = ['st_hull', 'st_paint_a', 'st_paint_b', 'st_dark', 'st_metal', 'st_glass', 'st_glow_engine', 'st_glow_light'];
    const SLOTS = ['hull', 'paintA', 'paintB', 'dark', 'metal', 'glass', 'glowEngine', 'glowLight'];
    const FALLBACK_LIVERY = { a: '#d8d4c8', b: '#e0752d', glow: '#ffb060' };
    const CLASS_OF = {
        fighter: ['sparrow', 'wasp', 'corsair', 'stiletto', 'lancer'],
        freighter: ['mule', 'drifter', 'packhorse', 'leviathan', 'argosy'],
        warship: ['caravel', 'warden', 'marauder', 'bastion']
    };
    const CLASS_DIMS = { fighter: [0.85, 0.18], freighter: [0.55, 0.35], warship: [0.5, 0.28] };

    const st = {
        refs: 0, gen: 0, manifest: null, manifestP: null, manifestSettled: false,
        ships: {}, props: {}, stands: {}, propStands: {}, assets: {}, files: {}, filePending: {}, fileFailed: {},
        requested: {}, liveries: new Map(), liveShips: new Map(), liveProps: new Set(), infos: new Map(),
        asked: 0, loaded: 0, failed: 0, listeners: new Set()
    };
    const queue = [];
    let running = 0;
    let reloadPending = false;

    function T3() { return root.AuraDriftThree || null; }

    function url(name) {
        const path = ROOT + name;
        return (root.AuraLazyAssets && root.AuraLazyAssets.versionedURL && root.AuraLazyAssets.versionedURL(path)) ||
            path + '?v=' + encodeURIComponent(root.BUILD_VERSION || 'dev');
    }

    /* ---------------------------------------------------------------- network */

    /* Reloads are counted in sessionStorage. When the storage throws (private mode, blocked cookies) the count lives in memory
       and in the tab's window name, which survives a reload, so a broken storage can never cause a reload loop. */
    const NAME_MARK = 'stt-reloads=';
    let reloadsMem = 0;
    function nameCount() {
        const m = new RegExp('(?:^|;)' + NAME_MARK + '([0-9]+)').exec(String(root.name || ''));
        return m ? Number(m[1]) || 0 : 0;
    }
    /* A page that has been up for this long was not caught in a reload loop: the earlier reloads are forgotten, so a version
       change much later in the same tab still heals itself. A loop reloads again within seconds and stays counted. */
    const LOOP_WINDOW_MS = 60000;
    function forgetOldReloads() {
        const up = root.performance && typeof root.performance.now === 'function' ? root.performance.now() : 0;
        if (!(up > LOOP_WINDOW_MS)) return;
        reloadsMem = 0;
        try { root.sessionStorage.removeItem(RELOAD_KEY); } catch (_) { /* memory count only */ }
        try { root.name = String(root.name || '').replace(new RegExp('(^|;)' + NAME_MARK + '[0-9]+', 'g'), ''); } catch (_) { /* memory only */ }
    }
    function reloadForNewVersion() {
        if (reloadPending) return false;
        forgetOldReloads();
        let count = 0;
        try {
            count = Number(root.sessionStorage.getItem(RELOAD_KEY) || 0) || 0;
            if (count >= RELOAD_MAX) return false;
            root.sessionStorage.setItem(RELOAD_KEY, String(count + 1));
        } catch (_) {
            count = Math.max(reloadsMem, nameCount());
            if (count >= RELOAD_MAX) return false;
            reloadsMem = count + 1;
            try { root.name = String(root.name || '').replace(new RegExp('(^|;)' + NAME_MARK + '[0-9]+', 'g'), '') + ';' + NAME_MARK + reloadsMem; } catch (_e) { /* memory only */ }
        }
        reloadPending = true;
        try { root.location.reload(); } catch (_) { reloadPending = false; return false; }
        return true;
    }

    function fetchTimed(name, init, read, signal) {
        if (typeof fetch !== 'function') return Promise.reject(new Error('no fetch'));
        const ctl = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = ctl ? setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS) : 0;
        let detach = null;
        if (signal && ctl) {
            if (signal.aborted) ctl.abort();
            else {
                const onAbort = () => ctl.abort();
                signal.addEventListener('abort', onAbort, { once: true });
                detach = () => signal.removeEventListener('abort', onAbort);
            }
        }
        const finish = () => { if (timer) clearTimeout(timer); if (detach) detach(); };
        const options = Object.assign({}, init, ctl ? { signal: ctl.signal } : {});
        return fetch(url(name), options).then((r) => {
            if (r.status === 409) { reloadForNewVersion(); throw new Error('asset 409'); }
            if (!r.ok) throw new Error('asset ' + r.status);
            return read(r);
        }).then((v) => { finish(); return v; }, (e) => { finish(); throw e; });
    }

    /* The bytes of one file of the pack, for the parts that decode them themselves (sound). */
    function bytes(name, signal) {
        return fetchTimed(name, { cache: 'force-cache' }, (r) => r.arrayBuffer(), signal);
    }

    function pump() {
        while (running < CONCURRENCY && queue.length) {
            const job = queue.shift();
            running++;
            job.run().then(() => { running--; pump(); }, () => { running--; pump(); });
        }
    }
    function schedule(work) {
        return new Promise((resolve) => {
            queue.push({ run: () => work().then(resolve, () => resolve(null)), resolve });
            pump();
        });
    }

    function notify(name) {
        for (const fn of Array.from(st.listeners)) {
            try { fn(name); } catch (err) { if (root.console) root.console.warn('StarTrader models listener', err); }
        }
    }
    function onChange(fn) {
        if (typeof fn !== 'function') return () => {};
        st.listeners.add(fn);
        return () => { st.listeners.delete(fn); };
    }

    function validManifest(m) {
        return !!m && typeof m === 'object' && m.version === 1 && !!m.ships && typeof m.ships === 'object';
    }

    function load(signal) {
        if (st.manifest) return Promise.resolve(st.manifest);
        if (!st.manifestP) {
            const gen = st.gen;
            st.manifestP = fetchTimed('manifest.json', {}, (r) => r.json(), signal).then((m) => {
                if (gen !== st.gen) return null;
                st.manifestSettled = true;
                if (!validManifest(m)) { st.manifestP = null; return null; }
                st.manifest = m;
                st.infos.clear();
                notify('*manifest');
                return m;
            }).catch(() => {
                if (gen === st.gen) { st.manifestP = null; st.manifestSettled = true; }
                return null;
            });
        }
        return st.manifestP;
    }
    function manifest() { return st.manifest; }

    /* ---------------------------------------------------------------- info */

    function hullOf(id) {
        try { return (ST.hulls && ST.hulls.get && ST.hulls.get(id)) || null; } catch (_) { return null; }
    }
    function radiusOf(id) {
        const h = hullOf(id);
        const r = h ? Number(h.radius) : 0;
        return r > 0 ? r : 12;
    }
    function classOf(id) {
        for (const k of Object.keys(CLASS_OF)) if (CLASS_OF[k].indexOf(id) >= 0) return k;
        const h = hullOf(id);
        if (h && h.size >= 3) return 'warship';
        if (h && /freighter|bulk|flagship/.test(String(h.role))) return 'freighter';
        return 'fighter';
    }
    function liveryOf(id) {
        const h = hullOf(id);
        if (h && h.livery && h.livery.a) return { a: h.livery.a, b: h.livery.b || h.livery.a, glow: h.livery.glow || FALLBACK_LIVERY.glow };
        try {
            const d = ST.ships && ST.ships.defaultLivery && ST.ships.defaultLivery(id);
            if (d && d.a) return { a: d.a, b: d.b || d.a, glow: d.glow || FALLBACK_LIVERY.glow };
        } catch (_) { /* default below */ }
        return Object.assign({}, FALLBACK_LIVERY);
    }
    function engineCount(radius) { return radius <= 11 ? 1 : radius <= 24 ? 2 : 3; }

    function slotPoints(count, W, y, z, span) {
        const out = [];
        for (let i = 0; i < count; i++) out.push([count === 1 ? 0 : -span * W + (2 * span * W * i) / (count - 1), y, z]);
        return out;
    }

    /* Everything a view needs about a hull when no manifest entry exists: the stand-in rules of the contract. */
    function deriveInfo(hullId, dims) {
        const radius = radiusOf(hullId);
        const cls = classOf(hullId);
        const L = dims && dims.L > 0 ? dims.L : 2 * radius;
        const W = dims && dims.W > 0 ? dims.W : CLASS_DIMS[cls][0] * L;
        const H = dims && dims.H > 0 ? dims.H : CLASS_DIMS[cls][1] * L;
        const n = engineCount(radius);
        const re = 0.09 * L;
        const engines = slotPoints(n, W, 0, -0.5 * L, 0.25).map((p) => [p[0], 0, p[2], re]);
        const hull = hullOf(hullId);
        const slots = hull && hull.slots ? hull.slots : { primary: 1, secondary: 0, turret: 0 };
        return {
            hullId, file: null, mask: null, length: L, width: W, height: H, paints: [],
            hardpoints: {
                primary: slotPoints(Number(slots.primary) || 0, W, -0.05 * H, 0.3 * L, 0.3),
                secondary: slotPoints(Number(slots.secondary) || 0, W, -0.4 * H, 0.05 * L, 0.2),
                turret: slotPoints(Number(slots.turret) || 0, W, 0.5 * H, -0.12 * L, 0.2)
            },
            engines,
            lights: [[0.5 * W, 0, -0.1 * L, 'red'], [-0.5 * W, 0, -0.1 * L, 'green'], [0, 0.5 * H, -0.45 * L, 'white']],
            livery: liveryOf(hullId), radius, scale: L > 0 ? (2 * radius) / L : 1
        };
    }

    function manifestEntry(id) {
        const m = st.manifest;
        const e = m && m.ships ? m.ships[id] : null;
        return e && typeof e === 'object' ? e : null;
    }
    function numArr(list, min) {
        const out = [];
        for (const row of Array.isArray(list) ? list : []) {
            if (Array.isArray(row) && row.length >= min && row.slice(0, min).every((v) => Number.isFinite(Number(v)))) out.push(row);
        }
        return out;
    }
    function fromEntry(hullId, e) {
        const d = deriveInfo(hullId, { L: Number(e.length), W: Number(e.width), H: Number(e.height) });
        const hp = e.hardpoints && typeof e.hardpoints === 'object' ? e.hardpoints : {};
        const eng = numArr(e.engines, 4).map((r) => [Number(r[0]), Number(r[1]), Number(r[2]), Number(r[3])]);
        const lights = Array.isArray(e.lights) ? e.lights.filter((r) => Array.isArray(r) && r.length >= 4).map((r) => [Number(r[0]), Number(r[1]), Number(r[2]), String(r[3])]) : [];
        return Object.assign(d, {
            file: typeof e.file === 'string' ? e.file : null,
            mask: typeof e.mask === 'string' ? e.mask : null,
            paints: Array.isArray(e.paints) ? e.paints : [],
            hardpoints: {
                primary: numArr(hp.primary, 3), secondary: numArr(hp.secondary, 3), turret: numArr(hp.turret, 3)
            },
            engines: eng.length ? eng : d.engines,
            lights: lights.length ? lights : d.lights
        });
    }

    function shipInfo(hullId) {
        const real = st.ships[hullId];
        if (real) return real.info;
        let info = st.infos.get(hullId);
        if (!info) {
            const e = manifestEntry(hullId);
            info = e && Number(e.length) > 0 ? fromEntry(hullId, e) : deriveInfo(hullId);
            st.infos.set(hullId, info);
        }
        return info;
    }

    /* ---------------------------------------------------------------- generic helpers */

    function disposeMaterial(m, withTextures) {
        if (!m) return;
        if (withTextures) {
            for (const key of Object.keys(m)) if (m[key] && m[key].isTexture) m[key].dispose();
        }
        m.dispose();
    }
    function disposeObject(rootObj) {
        if (!rootObj) return;
        const seen = new Set();
        rootObj.traverse((o) => {
            if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
            const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
            for (const m of mats) {
                if (seen.has(m)) continue;
                seen.add(m);
                disposeMaterial(m, true);
            }
        });
    }
    function slotOfName(name) {
        const n = String(name || '').split('.')[0];
        if (n === BODY) return 'body';
        const i = NAMES.indexOf(n);
        return i < 0 ? 'other' : SLOTS[i];
    }
    function validHex(h, fallback) { return typeof h === 'string' && /^#[0-9a-fA-F]{6}$/.test(h) ? h : fallback; }
    function normLivery(l) {
        if (!l || typeof l !== 'object') return null;
        return { a: validHex(l.a, FALLBACK_LIVERY.a), b: validHex(l.b, validHex(l.a, FALLBACK_LIVERY.b)), glow: validHex(l.glow, FALLBACK_LIVERY.glow) };
    }

    function makeCanvas(w, h) {
        if (typeof root.document !== 'undefined' && root.document.createElement) {
            const c = root.document.createElement('canvas');
            c.width = w; c.height = h;
            return c;
        }
        if (typeof root.OffscreenCanvas === 'function') return new root.OffscreenCanvas(w, h);
        return null;
    }
    function pixelsOf(img, w, h) {
        if (!img) return null;
        const sw = w || img.width || img.naturalWidth;
        const sh = h || img.height || img.naturalHeight;
        if (!(sw > 0 && sh > 0)) return null;
        const c = makeCanvas(sw, sh);
        const ctx = c && c.getContext('2d', { willReadFrequently: true });
        if (!ctx) return null;
        ctx.drawImage(img, 0, 0, sw, sh);
        return { w: sw, h: sh, data: ctx.getImageData(0, 0, sw, sh).data };
    }

    /* ---------------------------------------------------------------- stand-in geometry */

    function kit() { return ST.modelsProps || null; }

    function buildStandIn(hullId) {
        const T = T3();
        const K = kit();
        if (!T || !K) return null;
        const { taperedBox, merged, stdMat, glowMat, addMesh } = K;
        const info = shipInfo(hullId);
        const cls = classOf(hullId);
        const L = info.length, W = info.width, H = info.height;
        const group = new T.Group();
        group.name = 'standin_' + hullId;
        const hullG = taperedBox(T, W, H, L, cls === 'fighter' ? 0.18 : cls === 'warship' ? 0.45 : 0.8, cls === 'fighter');
        const stripe = new T.BoxGeometry(0.25 * W, 0.05 * H, 0.8 * L);
        stripe.translate(0, H * (cls === 'fighter' ? 0.2 : 0.5) + 0.01 * H, -0.05 * L);
        const darkParts = [];
        const discs = [];
        for (const e of info.engines) {
            const cyl = new T.CylinderGeometry(e[3] * 1.15, e[3] * 1.15, 0.1 * L, 12);
            cyl.rotateX(Math.PI / 2);
            cyl.translate(e[0], e[1], e[2] + 0.05 * L);
            darkParts.push(cyl);
            const disc = new T.CircleGeometry(e[3] * 0.9, 12);
            disc.rotateY(Math.PI);
            disc.translate(e[0], e[1], e[2] - 0.002 * L);
            discs.push(disc);
        }
        const mats = {
            paintA: stdMat(T, 'st_paint_a', info.livery.a, 0.25, 0.55),
            paintB: stdMat(T, 'st_paint_b', info.livery.b, 0.25, 0.55),
            dark: stdMat(T, 'st_dark', '#1b1d24', 0.6, 0.5),
            glass: stdMat(T, 'st_glass', '#9fd8ff', 0.1, 0.1, { transparent: true, opacity: 0.85, depthWrite: false }),
            glowEngine: glowMat(T, 'st_glow_engine', info.livery.glow, 2.5)
        };
        addMesh(T, group, hullG, mats.paintA, 'paintA');
        addMesh(T, group, stripe, mats.paintB, 'paintB');
        addMesh(T, group, merged(T, darkParts), mats.dark, 'dark');
        if (cls !== 'freighter') {
            const canopy = new T.SphereGeometry(1, 10, 8);
            canopy.scale(0.22 * W, 0.45 * H, 0.12 * L);
            canopy.translate(0, H * 0.4, 0.25 * L);
            addMesh(T, group, canopy, mats.glass, 'glass');
        }
        addMesh(T, group, merged(T, discs), mats.glowEngine, 'glowEngine');
        return { hullId, real: false, gen: st.gen, root: group, info, mats };
    }

    function standIn(hullId) {
        if (!T3()) return null;
        let s = st.stands[hullId];
        if (!s) { s = buildStandIn(hullId); if (s) st.stands[hullId] = s; }
        return s || null;
    }

    /* ---------------------------------------------------------------- real assets */

    function prepareScene(scene) {
        const T = T3();
        scene.traverse((o) => {
            if (!o.isMesh) return;
            const m = Array.isArray(o.material) ? o.material[0] : o.material;
            const slot = slotOfName(m && m.name);
            o.userData.slot = slot;
            if (m && m.map) m.map.anisotropy = 4;
            if (m && o.geometry && o.geometry.attributes && o.geometry.attributes.color) m.vertexColors = true;
            if (m && T) {
                if (slot === 'glowEngine') { m.toneMapped = true; if (!m.emissiveIntensity || m.emissiveIntensity === 1) m.emissiveIntensity = 2.5; }
                if (slot === 'glowLight') { m.toneMapped = true; if (!m.emissiveIntensity || m.emissiveIntensity === 1) m.emissiveIntensity = 1.5; }
                if (slot === 'glass') { m.transparent = true; m.opacity = 0.85; m.depthWrite = false; }
            }
        });
    }
    function loadFile(name) {
        if (st.files[name]) return Promise.resolve(st.files[name]);
        if (st.filePending[name]) return st.filePending[name];
        if (st.fileFailed[name]) return Promise.resolve(null);
        const T = T3();
        if (!T || !T.GLTFLoader) return Promise.resolve(null);
        const gen = st.gen;
        st.asked++;
        const p = schedule(() => fetchTimed(name, { cache: 'force-cache' }, (r) => r.arrayBuffer())
            .then((buf) => new T.GLTFLoader().parseAsync(buf, ''))).then((gltf) => {
            if (gen !== st.gen) { if (gltf && gltf.scene) disposeObject(gltf.scene); return null; }
            delete st.filePending[name];
            if (!gltf || !gltf.scene) { st.failed++; st.fileFailed[name] = true; return null; }
            st.loaded++;
            prepareScene(gltf.scene);
            // The ring is bare metal under the flight rig. Adjust once per cached file,
            // keeping small luminous panels distinct from the floodlit castings.
            if (name === 'relay.glb') {
                const seen = new Set();
                gltf.scene.traverse((part) => {
                    if (!part.isMesh || seen.has(part.material)) return;
                    const m = part.material;
                    seen.add(m);
                    m.color.multiplyScalar(.135);
                    m.emissiveIntensity *= .72;
                    m.roughness = .68;
                    m.envMapIntensity = .22;
                });
            }
            st.files[name] = gltf.scene;
            return gltf.scene;
        });
        st.filePending[name] = p;
        return p;
    }

    function bodyOf(scene) {
        let found = null;
        scene.traverse((o) => { if (!found && o.isMesh && o.userData.slot === 'body') found = o; });
        return found ? (Array.isArray(found.material) ? found.material[0] : found.material) : null;
    }

    /* The picture of an asset that is shared by all its instances: base pixels, mask, glow map. */
    function makeAsset(key, sceneRoot, entry, fallbackMask) {
        const asset = {
            key, root: sceneRoot, body: bodyOf(sceneRoot), maskFile: entry && typeof entry.mask === 'string' ? entry.mask : fallbackMask || null,
            paints: entry && Array.isArray(entry.paints) ? entry.paints : [], px: null, maskPx: null, glowTex: null, maskState: 'idle', gen: st.gen
        };
        st.assets[key] = asset;
        return asset;
    }
    function basePixels(asset) {
        if (asset.px) return asset.px;
        const img = asset.body && asset.body.map ? asset.body.map.image : null;
        asset.px = pixelsOf(img);
        return asset.px;
    }
    function loadMask(asset, onDone) {
        if (asset.maskP) return asset.maskP;
        if (!asset.body || !asset.body.map || !asset.maskFile || asset.maskState !== 'idle') return Promise.resolve(null);
        asset.maskState = 'loading';
        const gen = st.gen;
        st.asked++;
        asset.maskP = schedule(() => fetchTimed(asset.maskFile, { cache: 'force-cache' }, (r) => r.blob()).then((blob) => {
            if (typeof root.createImageBitmap !== 'function') throw new Error('no createImageBitmap');
            return root.createImageBitmap(blob, { colorSpaceConversion: 'none' });
        })).then((bitmap) => {
            if (gen !== st.gen || !bitmap) { if (bitmap && bitmap.close) bitmap.close(); return null; }
            const base = basePixels(asset);
            asset.maskPx = base ? pixelsOf(bitmap, base.w, base.h) : null;
            if (bitmap.close) bitmap.close();
            asset.maskState = asset.maskPx ? 'ready' : 'failed';
            if (asset.maskPx) st.loaded++; else st.failed++;
            if (onDone && asset.maskPx) onDone(asset);
            return asset.maskPx;
        }, () => null).then((px) => {
            if (!px && gen === st.gen && asset.maskState === 'loading') { asset.maskState = 'failed'; st.failed++; }
            return px;
        });
        return asset.maskP;
    }
    function glowTexture(T, asset) {
        if (asset.glowTex || !asset.maskPx) return asset.glowTex;
        const m = asset.maskPx;
        const c = makeCanvas(m.w, m.h);
        const ctx = c && c.getContext('2d');
        if (!ctx) return null;
        const img = ctx.createImageData(m.w, m.h);
        for (let i = 0; i < m.data.length; i += 4) {
            const b = m.data[i + 2];
            img.data[i] = b; img.data[i + 1] = b; img.data[i + 2] = b; img.data[i + 3] = 255;
        }
        ctx.putImageData(img, 0, 0);
        const tex = new T.CanvasTexture(c);
        tex.flipY = false;
        tex.colorSpace = T.SRGBColorSpace;
        asset.glowTex = tex;
        return tex;
    }
    function disposeAsset(asset) {
        if (asset.glowTex) asset.glowTex.dispose();
        asset.glowTex = null;
    }

    function buildTemplate(hullId, scene, entry) {
        const T = T3();
        let info;
        if (entry && Number(entry.length) > 0) info = fromEntry(hullId, entry);
        else {
            const size = new T.Vector3();
            new T.Box3().setFromObject(scene).getSize(size);
            info = deriveInfo(hullId, { L: size.z, W: size.x, H: size.y });
            info.file = 'ship-' + hullId + '.glb';
        }
        const asset = makeAsset('ship:' + hullId, scene, entry, 'ship-' + hullId + '-mask.webp');
        return { hullId, real: true, gen: st.gen, root: scene, info, asset };
    }

    function requestShip(hullId) {
        if (st.ships[hullId] || st.requested[hullId] || !T3()) return;
        const gen = st.gen;
        st.requested[hullId] = true;
        load().then(() => {
            if (gen !== st.gen) return null;
            const entry = manifestEntry(hullId);
            if (st.manifest && !entry) return null;
            return loadFile(entry && entry.file ? entry.file : 'ship-' + hullId + '.glb').then((scene) => {
                if (!scene || gen !== st.gen) return null;
                const tpl = buildTemplate(hullId, scene, entry);
                st.ships[hullId] = tpl;
                const stand = st.stands[hullId];
                if (stand) { disposeObject(stand.root); delete st.stands[hullId]; }
                st.infos.delete(hullId);
                notify('ship:' + hullId);
                return loadMask(tpl.asset, () => refreshShips(hullId));
            });
        }).catch(() => null);
    }

    function ship(hullId) {
        const real = st.ships[hullId];
        if (real) return real;
        requestShip(hullId);
        return standIn(hullId) || { hullId, real: false, gen: st.gen, root: null, info: shipInfo(hullId) };
    }

    /* ---------------------------------------------------------------- props */

    function propEntry(id) {
        const K = kit();
        return K ? K.entryOf(st.manifest, id) : null;
    }
    function propDef(id) {
        const K = kit();
        return K ? K.defOf(st.manifest, id) : null;
    }
    function installProps(file, scene) {
        const K = kit();
        if (!K) return;
        for (const id of K.idsOf(st.manifest)) {
            const def = propDef(id);
            const entry = propEntry(id) || {};
            if (!def || (entry.file || def.file) !== file || st.props[id]) continue;
            let tpl = null;
            if (id === 'asteroids' || entry.node || def.node) {
                tpl = K.nodeTemplate(id, st.manifest, scene, st.gen);
                if (!tpl) continue;
            } else {
                const asset = makeAsset('prop:' + id, scene, entry, id + '-mask.webp');
                const radius = Number(entry.radius) > 0 ? Number(entry.radius) : def.radius;
                tpl = { id, real: true, gen: st.gen, root: scene, radius, nodes: {}, asset, flat: entry.flat !== undefined ? !!entry.flat : def.flat };
            }
            st.props[id] = tpl;
            const stand = st.propStands[id];
            if (stand) {
                if (stand.root) disposeObject(stand.root);
                if (stand.own) stand.own.forEach((m) => m.dispose());
                delete st.propStands[id];
            }
            notify(id);
            if (tpl.asset) loadMask(tpl.asset, () => refreshProps());
        }
    }
    function requestProp(id) {
        const key = 'prop:' + id;
        if (st.props[id] || st.requested[key] || !T3()) return;
        const gen = st.gen;
        st.requested[key] = true;
        load().then(() => {
            if (gen !== st.gen) return null;
            const entry = propEntry(id) || {};
            const def = propDef(id);
            const file = entry.file || (def && def.file);
            if (!file) return null;
            return loadFile(file).then((scene) => { if (scene && gen === st.gen) installProps(file, scene); });
        }).catch(() => null);
    }
    /* Template of a prop id; an id that neither the manifest nor the built-in table knows becomes the pod. */
    function prop(id) {
        const K = kit();
        if (!K) return { id: String(id), real: false, gen: st.gen, root: null, radius: 1, nodes: {} };
        id = K.ALIAS[id] || id;
        if (!propDef(id)) id = 'pod';
        if (st.props[id]) return st.props[id];
        requestProp(id);
        let s = st.propStands[id];
        if (!s) { s = K.buildStand(id, st.manifest, st.gen); if (s.root) st.propStands[id] = s; }
        return s;
    }
    function propIds() {
        const K = kit();
        return K ? K.idsOf(st.manifest) : [];
    }

    /* ---------------------------------------------------------------- livery */

    function recolourFn() { return ST.shipArt && typeof ST.shipArt.recolour === 'function' ? ST.shipArt.recolour : null; }

    function buildTexture(T, tpl, liv) {
        const asset = tpl.asset;
        const fn = recolourFn();
        if (!fn || !asset || !asset.maskPx) return null;
        const base = basePixels(asset);
        if (!base || base.data.length !== asset.maskPx.data.length) return null;
        let out;
        try { out = fn(base.data, asset.maskPx.data, asset.paints, liv); } catch (_) { return null; }
        if (!out || out.length !== base.data.length) return null;
        const c = makeCanvas(base.w, base.h);
        const ctx = c && c.getContext('2d');
        if (!ctx) return null;
        const img = ctx.createImageData(base.w, base.h);
        img.data.set(out);
        ctx.putImageData(img, 0, 0);
        const tex = new T.CanvasTexture(c);
        const src = asset.body.map;
        tex.flipY = false;
        tex.colorSpace = T.SRGBColorSpace;
        tex.wrapS = src.wrapS; tex.wrapT = src.wrapT;
        tex.anisotropy = 4;
        return tex;
    }
    function acquireEntry(T, tpl, liv) {
        const key = tpl.hullId + '|' + tpl.gen + '|' + liv.a.toLowerCase() + liv.b.toLowerCase();
        let e = st.liveries.get(key);
        if (!e) {
            if (tpl.real) {
                const tex = buildTexture(T, tpl, liv);
                if (!tex) return null;
                e = { key, tex, refs: 0 };
            } else {
                e = {
                    key, refs: 0,
                    paintA: tpl.mats.paintA.clone(), paintB: tpl.mats.paintB.clone()
                };
                e.paintA.color.set(liv.a);
                e.paintB.color.set(liv.b);
            }
            st.liveries.set(key, e);
        }
        e.refs++;
        return e;
    }
    function releaseEntry(e) {
        if (!e) return;
        e.refs = Math.max(0, e.refs - 1);
        if (e.refs > 0) return;
        st.liveries.delete(e.key);
        if (e.tex) e.tex.dispose();
        if (e.paintA) e.paintA.dispose();
        if (e.paintB) e.paintB.dispose();
    }

    function meshesOf(model) {
        const list = [];
        model.traverse((o) => { if (o.isMesh) list.push(o); });
        return list;
    }

    /* Decision H4: the 2D sprite lifts dark paint more than bright paint (airbrushed, flat); a power below 1 on the linear base colour
       does the same in 3D so dark hulls do not sink into shadow while bright ones keep their shading. */
    const GRADE_LIFT = 0.86;
    function gradeHull(mat) {
        if (!mat || typeof mat.onBeforeCompile === 'undefined') return;
        mat.onBeforeCompile = (sh) => {
            sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>' + String.fromCharCode(10) +
                'diffuseColor.rgb = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(' + GRADE_LIFT.toFixed(2) + '));');
        };
        mat.customProgramCacheKey = () => 'st_hull_grade';
    }

    function instance(hullId, livery) {
        const T = T3();
        if (!T) return null;
        const tpl = ship(hullId);
        if (!tpl || !tpl.root) return null;
        const info = tpl.info;
        const s = info.scale > 0 ? info.scale : 1;
        const model = tpl.root.clone(true);
        model.scale.setScalar(s);
        const pivot = new T.Group();
        const group = new T.Group();
        pivot.add(model);
        group.add(pivot);
        const meshes = meshesOf(model);
        let glow = null;
        let hasBody = false;
        if (tpl.real) {
            const bodyMesh = meshes.find((m) => m.userData.slot === 'body');
            if (bodyMesh) {
                hasBody = true;
                glow = (Array.isArray(bodyMesh.material) ? bodyMesh.material[0] : bodyMesh.material).clone();
                bodyMesh.material = glow;
                glow.emissive.set('#000000');
                glow.emissiveIntensity = 1.2;
                gradeHull(glow);
            }
        } else {
            const eng = meshes.find((m) => m.userData.slot === 'glowEngine');
            if (eng) { glow = eng.material.clone(); eng.material = glow; }
        }
        if (!glow) glow = new T.MeshStandardMaterial();
        const inst = {
            hullId, real: tpl.real, gen: tpl.gen, root: group, pivot, model, scale: s, radius: info.radius,
            engines: info.engines.map((e) => ({ pos: new T.Vector3(e[0] * s, e[1] * s, e[2] * s), r: e[3] * s })),
            lights: info.lights.map((l) => ({ pos: new T.Vector3(l[0] * s, l[1] * s, l[2] * s), color: String(l[3]) })),
            glow, glowColor: new T.Color(info.livery.glow), setLivery: null, dispose: null
        };
        let entry = null, current = null, dead = false;
        const apply = () => {
            const eff = current || info.livery;
            const old = entry;
            entry = null;
            if (current || !tpl.real) entry = acquireEntry(T, tpl, current || normLivery(info.livery));
            if (tpl.real) {
                if (hasBody) {
                    glow.map = entry && entry.tex ? entry.tex : tpl.asset.body.map;
                    if (tpl.asset.maskPx) {
                        const g = glowTexture(T, tpl.asset);
                        if (g && glow.emissiveMap !== g) { glow.emissiveMap = g; glow.needsUpdate = true; }
                    }
                }
            } else if (entry) {
                for (const m of meshes) {
                    if (m.userData.slot === 'paintA') m.material = entry.paintA;
                    else if (m.userData.slot === 'paintB') m.material = entry.paintB;
                }
            }
            inst.glowColor.set(eff.glow);
            if (hasBody && !glow.emissiveMap) glow.emissive.set('#000000'); else glow.emissive.set(eff.glow);
            releaseEntry(old);
        };
        inst.setLivery = (l) => {
            if (dead || tpl.gen !== st.gen) return;
            current = normLivery(l);
            apply();
        };
        inst.refresh = () => { if (!dead && tpl.gen === st.gen) apply(); };
        inst.dispose = () => {
            if (dead) return;
            dead = true;
            if (tpl.gen !== st.gen) return;
            releaseEntry(entry);
            entry = null;
            glow.dispose();
            const set = st.liveShips.get(hullId);
            if (set) set.delete(inst);
            if (group.parent) group.parent.remove(group);
        };
        let set = st.liveShips.get(hullId);
        if (!set) { set = new Set(); st.liveShips.set(hullId, set); }
        set.add(inst);
        inst.setLivery(livery);
        return inst;
    }
    function refreshShips(hullId) {
        const set = st.liveShips.get(hullId);
        if (set) set.forEach((inst) => inst.refresh());
    }
    function refreshProps() { st.liveProps.forEach((p) => p.refresh()); }

    function propInstance(id, node) {
        const T = T3();
        if (!T) return null;
        const tpl = prop(id);
        if (!tpl || !tpl.root) return null;
        const nodeName = node || (tpl.id === 'asteroids' ? Object.keys(tpl.nodes)[0] : null);
        if (nodeName && tpl.nodes[nodeName]) {
            const n = tpl.nodes[nodeName];
            const mesh = new T.Mesh(n.geometry, n.material);
            return { id: tpl.id, root: mesh, radius: n.radius, real: tpl.real, dispose() { if (mesh.parent) mesh.parent.remove(mesh); } };
        }
        const model = tpl.root.clone(true);
        let mat = null;
        let dead = false;
        const asset = tpl.asset;
        const inst = { id: tpl.id, root: model, radius: tpl.radius, real: tpl.real, flat: !!tpl.flat, refresh: null, dispose: null };
        const body = tpl.real && asset ? meshesOf(model).find((m) => m.userData.slot === 'body') : null;
        if (body) {
            mat = (Array.isArray(body.material) ? body.material[0] : body.material).clone();
            body.material = mat;
        }
        inst.refresh = () => {
            if (dead || !mat || !asset) return;
            const g = glowTexture(T, asset);
            if (g && mat.emissiveMap !== g) { mat.emissiveMap = g; mat.emissive.set('#ffd9a0'); mat.emissiveIntensity = 1.6; mat.needsUpdate = true; }
        };
        inst.dispose = () => {
            if (dead) return;
            dead = true;
            st.liveProps.delete(inst);
            if (mat) mat.dispose();
            if (model.parent) model.parent.remove(model);
        };
        if (mat) { st.liveProps.add(inst); inst.refresh(); }
        return inst;
    }

    /* ---------------------------------------------------------------- lifecycle */

    function preload(ids) {
        const jobs = [];
        for (const raw of Array.isArray(ids) ? ids : []) {
            const id = String(raw);
            if (id.indexOf('ship:') === 0) {
                const hull = id.slice(5);
                if (!T3()) continue;
                ship(hull);
                jobs.push(load().then(() => {
                    const entry = manifestEntry(hull);
                    const file = entry && entry.file ? entry.file : 'ship-' + hull + '.glb';
                    if (st.manifest && !entry) return null;
                    return loadFile(file).then(() => {
                        const a = st.ships[hull] && st.ships[hull].asset;
                        return a && a.maskP ? a.maskP : null;
                    });
                }));
            } else if (kit() && propDef(kit().ALIAS[id] || id) && T3()) {
                prop(id);
                jobs.push(load().then(() => {
                    const key = kit().ALIAS[id] || id;
                    const entry = propEntry(key) || {};
                    const def = propDef(key);
                    const file = entry.file || (def && def.file);
                    return file ? loadFile(file) : null;
                }));
            }
        }
        return Promise.all(jobs.map((p) => p.then(() => null, () => null))).then(() => undefined);
    }

    function resetAll() {
        for (const k of Object.keys(st.ships)) { const t = st.ships[k]; if (t.asset) disposeAsset(t.asset); disposeObject(t.root); }
        for (const k of Object.keys(st.props)) {
            const t = st.props[k];
            if (t.asset) disposeAsset(t.asset);
            Object.keys(t.nodes || {}).forEach((n) => { if (t.nodes[n].geometry) t.nodes[n].geometry.dispose(); });
        }
        for (const k of Object.keys(st.files)) disposeObject(st.files[k]);
        for (const k of Object.keys(st.stands)) { disposeObject(st.stands[k].root); }
        for (const k of Object.keys(st.propStands)) {
            const s = st.propStands[k];
            if (s.root) disposeObject(s.root);
            if (s.own) s.own.forEach((m) => m.dispose());
        }
        st.liveries.forEach((e) => { if (e.tex) e.tex.dispose(); if (e.paintA) e.paintA.dispose(); if (e.paintB) e.paintB.dispose(); });
        st.liveries.clear();
        st.liveShips.clear();
        st.liveProps.clear();
        st.ships = {}; st.props = {}; st.stands = {}; st.propStands = {}; st.assets = {};
        st.files = {}; st.filePending = {}; st.fileFailed = {}; st.requested = {};
        st.infos.clear();
        /* a manifest request still in flight is dropped with the old generation (its late answer is ignored): the next load() asks again */
        if (!st.manifest) st.manifestP = null;
        const dropped = queue.splice(0, queue.length);
        dropped.forEach((j) => { try { j.resolve(null); } catch (_) { /* settled */ } });
        st.gen++;
    }
    function acquire() { st.refs++; return st.refs; }
    function release() {
        if (st.refs > 0) st.refs--;
        if (st.refs === 0 && (T3() || Object.keys(st.files).length || st.liveries.size)) resetAll();
        return st.refs;
    }

    function gen() { return st.gen; }
    function stats() {
        const names = [];
        Object.keys(st.ships).forEach((k) => names.push('ship:' + k));
        Object.keys(st.props).forEach((k) => names.push(k));
        return {
            refs: st.refs, gen: st.gen, manifest: !!st.manifest, asked: st.asked, loaded: st.loaded, failed: st.failed,
            pending: Object.keys(st.filePending).length,
            standIns: Object.keys(st.stands).length + Object.keys(st.propStands).length,
            liveries: st.liveries.size, names
        };
    }

    ST.models = {
        ROOT, url, bytes, manifest, load, ship, prop, standIn, acquire, release, stats,
        relay: () => loadFile('relay.glb'),
        shipInfo, preload, instance, propInstance, propIds, onChange, gen
    };
})(typeof window !== 'undefined' ? window : globalThis);
