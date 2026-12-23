/* Aura Drift - photographic surface sets (ground, road, rock, facades, plant atlases).
 *
 * AD.surfaces.get(three, file, { srgb, repeat, aniso }) returns a THREE.Texture at once: a 1x1 stand-in
 * (the mean colour, a flat normal / mid roughness, or transparent for atlases) whose image is replaced
 * when the WebP has arrived. The texture is shared by every window and counted: release(tex) per get().
 * A file that never arrives keeps the stand-in, so the game runs without it. Bytes come through
 * AD.assetsFetchBytes, so the asset version handling of the other packs applies.
 *
 * Normal sets (<name>-n.webp) hold R,G = tangent normal xy * 0.5 + 0.5 and B = roughness; rebuild z. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const ROOT = '/3d/aura-drift/surfaces-v1/';
    const WAIT_MS = 8000;
    const st = { manifest: null, manifestP: null, entries: {}, files: {}, loaded: 0, failed: 0 };

    function loadManifest() {
        if (st.manifest) return Promise.resolve(st.manifest);
        if (!st.manifestP) {
            st.manifestP = AD.assetsFetchJson(ROOT + 'manifest.json').then(m => { st.manifest = m; return m; }).catch(() => {
                st.manifestP = null; /* a later call may retry */
                return null;
            });
        }
        return st.manifestP;
    }

    /* "grass.webp" -> "grass", "grass-n.webp" -> "grass" */
    function surfaceOf(file) { return file.replace(/\.webp$/, '').replace(/-n$/, ''); }
    function isNormalSet(file) { return /-n\.webp$/.test(file); }
    function isAtlas(file) {
        const m = st.manifest;
        if (!m || !m.atlases) return /^(plants|branches)\.webp$/.test(file);
        return Object.keys(m.atlases).some(k => m.atlases[k].map === file);
    }
    function toSrgbByte(v) {
        const c = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
        return Math.max(0, Math.min(255, Math.round(c * 255)));
    }

    /* The stand-in image: a 1x1 canvas, so the same texture can take the real image later. */
    function standInCanvas(file, srgb) {
        const c = document.createElement('canvas');
        c.width = 1; c.height = 1;
        const g = c.getContext('2d');
        let rgba;
        if (isNormalSet(file)) rgba = 'rgba(128,128,217,1)';
        else if (isAtlas(file)) rgba = 'rgba(0,0,0,0)';
        else {
            const meta = AD.surfaces.meta(surfaceOf(file));
            const mean = meta && meta.mean ? meta.mean : [0.2, 0.2, 0.2];
            const enc = srgb ? toSrgbByte : v => Math.round(Math.max(0, Math.min(1, v)) * 255);
            rgba = 'rgb(' + enc(mean[0]) + ',' + enc(mean[1]) + ',' + enc(mean[2]) + ')';
        }
        g.fillStyle = rgba;
        g.clearRect(0, 0, 1, 1);
        g.fillRect(0, 0, 1, 1);
        return c;
    }

    /* One decoded image per file, shared by the textures made from it. */
    function loadFile(file) {
        let f = st.files[file];
        if (f) return f.p;
        f = st.files[file] = { img: null, uses: 0, done: false, p: null };
        /* one retry: a failure here would leave towers without windows for the whole race */
        const bytes = () => AD.assetsFetchBytes(ROOT + file).catch(() => AD.assetsFetchBytes(ROOT + file));
        f.p = Promise.all([loadManifest(), bytes()]).then(res => new Promise((resolve, reject) => {
            const url = URL.createObjectURL(new Blob([res[1]], { type: 'image/webp' }));
            const img = new Image();
            img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
            img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('surface decode ' + file)); };
            img.src = url;
        })).then(img => {
            f.img = img; f.done = true; st.loaded++;
            return img.decode ? img.decode().catch(() => {}).then(() => img) : img;
        }).then(img => {
            const e = Object.keys(st.entries).map(k => st.entries[k]).filter(x => x.file === file);
            for (const x of e) apply(x, img);
            return true;
        }).catch(() => { f.done = true; st.failed++; return false; });
        return f.p;
    }

    function apply(entry, img) {
        const t = entry.tex;
        if (!t || entry.disposed) return;
        t.dispose(); /* the stand-in has other dimensions: storage is immutable, so the old one goes first */
        t.image = img;
        t.generateMipmaps = true;
        t.minFilter = entry.T.LinearMipmapLinearFilter;
        t.magFilter = entry.T.LinearFilter;
        t.needsUpdate = true;
        entry.loaded = true;
    }

    function keyOf(file, o) { return file + '|' + (o.srgb ? 1 : 0) + '|' + (o.repeat ? 1 : 0) + '|' + o.aniso; }

    AD.surfaces = {
        ROOT,
        /* Texture at once; call release(tex) when done. */
        get: function (T, file, opts) {
            const o = opts || {};
            const norm = {
                srgb: o.srgb !== undefined ? !!o.srgb : !isNormalSet(file) && !/-e\.webp$/.test(file) ? true : false,
                repeat: o.repeat !== undefined ? !!o.repeat : !isAtlas(file),
                aniso: o.aniso || 4
            };
            const key = keyOf(file, norm);
            let e = st.entries[key];
            if (!e) {
                const tex = new T.Texture(standInCanvas(file, norm.srgb));
                tex.colorSpace = norm.srgb ? T.SRGBColorSpace : T.NoColorSpace;
                tex.wrapS = tex.wrapT = norm.repeat ? T.RepeatWrapping : T.ClampToEdgeWrapping;
                tex.anisotropy = norm.aniso;
                tex.generateMipmaps = false;
                tex.minFilter = T.LinearFilter;
                tex.magFilter = T.LinearFilter;
                tex.needsUpdate = true;
                e = st.entries[key] = { key, file, T, tex, refs: 0, loaded: false, disposed: false };
                tex.userData.surfaceKey = key;
                const f = st.files[file];
                if (f && f.img) apply(e, f.img);
                else loadFile(file);
                if (!st.files[file]) loadFile(file);
                st.files[file].uses++;
            } else st.files[file].uses++;
            e.refs++;
            return e.tex;
        },
        release(tex) {
            const e = tex && tex.userData ? st.entries[tex.userData.surfaceKey] : null;
            if (!e || e.tex !== tex) return;
            e.refs--;
            const f = st.files[e.file];
            if (f) f.uses = Math.max(0, f.uses - 1);
            if (e.refs > 0) return;
            e.disposed = true;
            delete st.entries[e.key];
            tex.dispose();
            if (f && f.uses === 0 && f.done) delete st.files[e.file]; /* the decoded image goes with the last texture */
        },
        /* Manifest entry { map, nr, metres, mean } or null while the manifest is still on its way. */
        meta(name) {
            const m = st.manifest;
            return m && m.surfaces && m.surfaces[name] ? m.surfaces[name] : null;
        },
        /* Cells of an atlas with ready-made uv rectangles (v up), or null. */
        atlas(name) {
            const m = st.manifest;
            const a = m && m.atlases ? m.atlases[name] : null;
            if (!a) return null;
            return {
                map: a.map, width: a.width, height: a.height,
                cells: a.cells.map(c => Object.assign({}, c, {
                    u0: c.x / a.width, u1: (c.x + c.w) / a.width, v0: 1 - (c.y + c.h) / a.height, v1: 1 - c.y / a.height
                }))
            };
        },
        /* The two files (albedo, normal/roughness) of surface names. */
        files(names) {
            const out = [];
            for (const n of names) out.push(n + '.webp', n + '-n.webp');
            return out;
        },
        /* Resolves true when everything arrived, false after the wait or a failure; never rejects. */
        ready(files, ms) {
            const list = (files || []).filter(Boolean);
            const all = Promise.all([loadManifest()].concat(list.map(loadFile))).then(r => r.slice(1).every(Boolean), () => false);
            const wait = new Promise(resolve => setTimeout(() => resolve(false), ms || WAIT_MS));
            return Promise.race([all, wait]);
        },
        manifest() { return loadManifest(); },
        /* Resolves once every file asked for so far has arrived and is decoded (or has failed); never rejects. */
        settled() { return Promise.all(Object.keys(st.files).map(k => st.files[k].p)).then(() => true, () => false); },
        /* The textures that hold their picture now, for an upload ahead of the first frame that shows them. */
        textures() { return Object.keys(st.entries).map(k => st.entries[k]).filter(e => e.loaded && !e.disposed).map(e => e.tex); },
        stats() { return { loaded: st.loaded, failed: st.failed, entries: Object.keys(st.entries).length }; }
    };
}());
