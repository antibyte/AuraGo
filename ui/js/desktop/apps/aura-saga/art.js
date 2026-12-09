/* AuraSaga art: picture and atlas loading, frame timing and negative cache. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const NAME_RE = /^[a-z0-9_-]{1,64}$/;
    const FILE_RE = /^[a-z0-9_-]{1,64}\.webp$/;
    const CLIP_RE = /^[a-z0-9_]{1,40}$/;
    const MAX_SHEETS = 32;
    const MAX_FRAMES = 256;
    const MAX_SIDE = 4096;

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function int(v, lo, hi, def) {
        return typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : def;
    }

    // Frame entries are [sx, sy, sw, sh, ox, oy]: the source rectangle in the sheet and where it sits inside the cell.
    function cleanFrames(raw, w, h, cols, rows, cw, ch) {
        const out = [];
        if (Array.isArray(raw)) {
            raw.slice(0, MAX_FRAMES).forEach(function (f) {
                if (!Array.isArray(f) || f.length < 4 || !f.every(function (n) { return typeof n === 'number' && Number.isFinite(n); })) return;
                const sx = Math.max(0, Math.round(f[0]));
                const sy = Math.max(0, Math.round(f[1]));
                const sw = Math.round(f[2]);
                const sh = Math.round(f[3]);
                if (sw < 1 || sh < 1 || sx + sw > w || sy + sh > h) return;
                out.push([sx, sy, sw, sh, Math.max(0, Math.round(f[4] || 0)), Math.max(0, Math.round(f[5] || 0))]);
            });
            if (out.length) return out;
        }
        // without a frame list the sheet is a plain grid of cells
        for (let r = 0; r < rows && out.length < MAX_FRAMES; r++) {
            for (let c = 0; c < cols && out.length < MAX_FRAMES; c++) {
                if ((c + 1) * cw <= w && (r + 1) * ch <= h) out.push([c * cw, r * ch, cw, ch, 0, 0]);
            }
        }
        return out;
    }

    // A clip lists frame indices: `frames` is a count (from `from`) or a list of indices.
    function cleanClip(raw, count) {
        if (raw === null || typeof raw !== 'object') return null;
        let idx = [];
        if (Array.isArray(raw.frames)) {
            idx = raw.frames.filter(function (n) { return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < count; }).slice(0, 64);
        } else {
            const from = int(raw.from, 0, count - 1, 0);
            const n = int(raw.frames, 1, 64, 1);
            for (let i = 0; i < n && from + i < count; i++) idx.push(from + i);
        }
        if (!idx.length) return null;
        return { idx: idx, ms: int(raw.ms, 40, 2000, 120), loop: raw.loop !== false };
    }

    function cleanSheet(raw) {
        if (raw === null || typeof raw !== 'object' || typeof raw.file !== 'string' || !FILE_RE.test(raw.file)) return null;
        const w = int(raw.w, 1, MAX_SIDE, 0);
        const h = int(raw.h, 1, MAX_SIDE, 0);
        const cols = int(raw.cols, 1, 64, 1);
        const rows = int(raw.rows, 1, 64, 1);
        const cw = int(raw.cw, 1, MAX_SIDE, 0);
        const ch = int(raw.ch, 1, MAX_SIDE, 0);
        if (!w || !h || !cw || !ch) return null;
        const frames = cleanFrames(raw.frames, w, h, cols, rows, cw, ch);
        if (!frames.length) return null;
        const clips = Object.create(null);
        let first = '';
        if (raw.clips !== null && typeof raw.clips === 'object') {
            Object.keys(raw.clips).slice(0, 32).forEach(function (name) {
                const c = CLIP_RE.test(name) ? cleanClip(raw.clips[name], frames.length) : null;
                if (c) {
                    clips[name] = c;
                    if (!first) first = name;
                }
            });
        }
        if (!first) {
            clips.idle = { idx: [0], ms: 120, loop: true };
            first = 'idle';
        }
        return {
            file: raw.file, w: w, h: h, cw: cw, ch: ch, frames: frames, clips: clips,
            pivot: raw.pivot === 'center' ? 'center' : 'feet',
            refH: typeof raw.refH === 'number' && Number.isFinite(raw.refH) ? Math.max(8, Math.min(2000, raw.refH)) : ch,
            default: typeof raw.default === 'string' && own(clips, raw.default) ? raw.default : first,
            lazy: raw.lazy === true
        };
    }

    function cleanAtlas(raw) {
        if (raw === null || typeof raw !== 'object' || raw.version !== 1 || raw.sheets === null || typeof raw.sheets !== 'object') return null;
        const sheets = Object.create(null);
        Object.keys(raw.sheets).slice(0, MAX_SHEETS).forEach(function (id) {
            const s = NAME_RE.test(id) ? cleanSheet(raw.sheets[id]) : null;
            if (s) sheets[id] = s;
        });
        return { sheets: sheets };
    }

    function listOf(assets) {
        const set = Object.create(null);
        const names = assets && Array.isArray(assets.art) ? assets.art : [];
        names.slice(0, 256).forEach(function (n) {
            if (typeof n === 'string' && NAME_RE.test(n)) set[n] = true;
        });
        return set;
    }

    // Requests only what the story's shelf entry lists (`assets` = { art: [names], atlas: boolean }). Every result,
    // failures included, is cached for the session, and no function throws.
    function create(storyId, assets, signal) {
        const listed = listOf(assets);
        const atlasListed = !!(assets && assets.atlas === true);
        const pictures = Object.create(null);
        const sheets = Object.create(null);
        const images = Object.create(null);
        let atlasPromise = null;
        let atlasValue = null;

        function picture(id) {
            if (typeof id !== 'string' || !NAME_RE.test(id) || listed[id] !== true) return Promise.resolve(null);
            if (own(pictures, id)) return pictures[id];
            const url = SG.net.paths.art(storyId, id);
            pictures[id] = url ? SG.net.image(url, { signal: signal }).then(function (r) { return r.ok ? r.value : null; }) : Promise.resolve(null);
            return pictures[id];
        }

        function atlas() {
            if (!atlasListed) return Promise.resolve(null);
            if (atlasPromise) return atlasPromise;
            const url = SG.net.paths.art(storyId, 'atlas');
            atlasPromise = url ? SG.net.json(url, { signal: signal }).then(function (r) {
                atlasValue = r.ok ? cleanAtlas(r.value) : null;
                return atlasValue;
            }) : Promise.resolve(null);
            return atlasPromise;
        }

        // Resolves true when the sheet's image is loaded and its description is usable.
        function sheet(id) {
            if (typeof id !== 'string' || !NAME_RE.test(id)) return Promise.resolve(false);
            if (own(sheets, id)) return sheets[id];
            sheets[id] = atlas().then(function (a) {
                if (!a || !own(a.sheets, id)) return false;
                const file = a.sheets[id].file;
                const bare = file.slice(0, -5);
                if (listed[bare] !== true) return false;
                const url = SG.net.paths.art(storyId, file);
                if (!url) return false;
                return SG.net.image(url, { signal: signal }).then(function (r) {
                    if (!r.ok) return false;
                    images[id] = r.value;
                    return true;
                });
            }, function () { return false; });
            return sheets[id];
        }

        // The cleaned description of a sheet whose image is loaded, else null.
        function info(id) {
            return atlasValue && own(images, id) && own(atlasValue.sheets, id) ? atlasValue.sheets[id] : null;
        }

        // clipKey is '<sheet>' (default clip) or '<sheet>:<clip>'. Returns the index into the sheet's frame list.
        function frameAt(clipKey, t) {
            const cut = typeof clipKey === 'string' ? clipKey.indexOf(':') : -1;
            const sid = cut < 0 ? clipKey : clipKey.slice(0, cut);
            const s = info(sid);
            if (!s) return 0;
            const name = cut < 0 ? s.default : clipKey.slice(cut + 1);
            const clip = own(s.clips, name) ? s.clips[name] : s.clips[s.default];
            const time = typeof t === 'number' && Number.isFinite(t) && t > 0 ? t : 0;
            const step = Math.floor(time / clip.ms);
            return clip.idx[clip.loop ? step % clip.idx.length : Math.min(step, clip.idx.length - 1)];
        }

        // Draws one frame so that the sheet's pivot sits at (x, y); `h` is the height of a whole cell on the canvas.
        // opts: { flip, alpha }. Draws nothing when the sheet is not loaded.
        function drawFrame(ctx, sheetId, frame, x, y, h, opts) {
            const s = info(sheetId);
            if (!s || !ctx || !(h > 0)) return false;
            const f = s.frames[frame] || s.frames[0];
            const k = h / s.ch;
            const left = -s.cw * k / 2 + f[4] * k;
            const top = (s.pivot === 'feet' ? -s.ch * k : -s.ch * k / 2) + f[5] * k;
            const o = opts || {};
            ctx.save();
            if (typeof o.alpha === 'number') ctx.globalAlpha *= Math.max(0, Math.min(1, o.alpha));
            ctx.translate(x, y);
            if (o.flip) ctx.scale(-1, 1);
            ctx.drawImage(images[sheetId], f[0], f[1], f[2], f[3], left, top, f[2] * k, f[3] * k);
            ctx.restore();
            return true;
        }

        function cover() { return picture('cover'); }

        function ending(id) {
            return typeof id === 'string' && NAME_RE.test(id) ? picture('ending_' + id) : Promise.resolve(null);
        }

        function has(id) { return typeof id === 'string' && NAME_RE.test(id) && listed[id] === true; }

        return { has: has, picture: picture, atlas: atlas, sheet: sheet, info: info, frameAt: frameAt, drawFrame: drawFrame, cover: cover, ending: ending };
    }

    SG.art = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
