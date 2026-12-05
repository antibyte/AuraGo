// SPDX-License-Identifier: MIT
// Synth Studio Tracker: UADE companion files (plan 5, spec 6). Multi-file Amiga formats (TFMX
// mdat.* + smpl.* and others) ask for extra files by name. This module asks the render Worker
// which names a song requests (Renderer.discover), takes them from the song's Desktop folder
// (Files.siblings) or asks the user to upload them, and returns the files for the live load.
// It reaches the engine only through the host and the tk_* ABI (spec 9.2).
(function (root, factory) {
const api = factory(root);
if (typeof module === 'object' && module && module.exports) module.exports = api;
else root.SynthStudioTrackerUade = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
'use strict';

const MAX_PASSES = 3; // a companion may ask for further files

const MAX_COMPANIONS = 64; // same budget as the player's caller-supplied companions
const MAX_COMPANION_BYTES = 32 * 1024 * 1024;

const lower = (s) => String(s || '').toLowerCase();
const sizeOf = (list) => list.reduce((n, f) => n + ((f.bytes && (f.bytes.length || f.bytes.byteLength)) || 0), 0);

// Adds files whose names are not in the list yet (case-insensitive).
function merge(files, extra) {
    const out = Array.isArray(files) ? files.slice() : [];
    const seen = new Set(out.map((f) => lower(f.name)));
    for (const f of extra || []) {
        if (!f || !f.name || !f.bytes || seen.has(lower(f.name))) continue;
        seen.add(lower(f.name));
        out.push({ name: String(f.name), bytes: f.bytes });
    }
    return out;
}

// Keeps the uploaded files whose names were asked for, under the requested spelling.
function pick(uploaded, wanted) {
    const want = new Map((wanted || []).map((n) => [lower(n), String(n)]));
    const out = [];
    for (const f of uploaded || []) {
        const key = lower(f && f.name);
        if (f && f.bytes && want.has(key)) out.push({ name: want.get(key), bytes: f.bytes });
    }
    return out;
}

// companions(viewCtx, {bytes, name, path, files}) -> Promise<{files, missing}>. `path` is the
// Desktop path of a dialog open ('' for uploads and drops). Call it from a user action: the
// upload runs right after the confirm click.
async function companions(viewCtx, opts) {
    const v = viewCtx;
    const o = opts || {};
    const rend = v.host.renderer();
    let files = merge([], o.files);
    const ask = () => rend.discover({ bytes: o.bytes, name: o.name, files });
    let missing;
    try { missing = await ask(); } catch (_err) { return { files, missing: [] }; }
    let asked = false;
    for (let pass = 0; pass < MAX_PASSES && missing.length; pass++) {
        let found = [];
        if (o.path) {
            try { found = pick(await v.files.siblings(o.path, missing), missing); } catch (_err) { found = []; }
        }
        if (!found.length && !asked) {
            asked = true;
            const ok = await v.confirm(v.tr('tk_uade_upload_title'), v.tr('tk_uade_upload_text', { files: missing.join(', ') }));
            if (ok) {
                let up = null;
                try { up = await v.files.upload({ multiple: true }); } catch (_err) { up = null; }
                found = pick(up, missing);
            }
        }
        // Same budget as the player gives caller-supplied companions.
        let room = MAX_COMPANION_BYTES - sizeOf(files);
        let slots = MAX_COMPANIONS - files.length;
        found = found.filter((f) => {
            const n = sizeOf([f]);
            if (slots <= 0 || n > room) return false;
            slots--; room -= n;
            return true;
        });
        if (!found.length) break;
        files = merge(files, found);
        v.notice(v.tr('tk_uade_found', { files: found.map((f) => f.name).join(', ') }));
        try { missing = await ask(); } catch (_err) { break; }
    }
    return { files, missing };
}

return { companions, MAX_PASSES, MAX_COMPANIONS, MAX_COMPANION_BYTES, helpers: { merge, pick } };
});
