// AuraSaga asset check: a story's shelf entry, art-spec, provenance, atlas, songs and the files of art/ and audio/
// against the pack that uses them. Shared by aura-saga-lint.mjs (disk run) and test-aura-saga-assets.mjs.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const STORY_RE = /^[a-z][a-z0-9_]{0,39}$/;
// The patterns and limits of ui/js/desktop/apps/aura-saga/art.js (copied, not imported).
const NAME_RE = /^[a-z0-9_-]{1,64}$/;
const FILE_RE = /^[a-z0-9_-]{1,64}\.webp$/;
const CLIP_RE = /^[a-z0-9_]{1,40}$/;
const MUSIC_RE = /^audio\/([a-z0-9_-]{1,64}\.ogg)$/;
const MAX_SHEETS = 32;
const MAX_FRAMES = 256;
const MAX_SIDE = 4096;
const PICTURE = { w: 1600, h: 900 };

const own = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);
const obj = (v) => (isObj(v) ? v : {});
const int = (v, lo, hi, def) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : def);
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// Size and alpha flag of a WebP file (lossy VP8, lossless VP8L or extended VP8X). Throws on anything else.
export function webpSize(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 30) throw new Error('too small for WebP');
    if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') throw new Error('not a WebP file');
    const kind = buf.toString('latin1', 12, 16);
    if (kind === 'VP8 ') {
        if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) throw new Error('bad VP8 start code');
        return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff, alpha: false };
    }
    if (kind === 'VP8L') {
        if (buf[20] !== 0x2f) throw new Error('bad VP8L signature');
        const bits = buf.readUInt32LE(21);
        return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1, alpha: ((bits >>> 28) & 1) === 1 };
    }
    if (kind === 'VP8X') {
        return {
            w: (buf[24] | (buf[25] << 8) | (buf[26] << 16)) + 1,
            h: (buf[27] | (buf[28] << 8) | (buf[29] << 16)) + 1,
            alpha: (buf[20] & 0x10) !== 0,
        };
    }
    throw new Error(`unknown WebP chunk ${kind}`);
}

function readJson(file, where, out, required) {
    if (!fs.existsSync(file)) {
        if (required) out.push({ level: 'error', where, text: 'file is missing' });
        return null;
    }
    try {
        const text = fs.readFileSync(file, 'utf8');
        return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
    } catch (err) {
        out.push({ level: 'error', where, text: `cannot be read: ${err.message}` });
        return null;
    }
}

function listDir(dir) {
    if (!fs.existsSync(dir)) return null;
    return fs.readdirSync(dir, { withFileTypes: true }).map((e) => (e.isFile() ? e.name : `${e.name}/`));
}

// What the pack uses: picture names (with where) and sheet names (with where).
function usage(pack) {
    const pictures = new Map();
    const sheets = new Map();
    const pic = (name, where) => { if (typeof name === 'string' && name !== '' && !pictures.has(name)) pictures.set(name, where); };
    const sheet = (name, where) => { if (typeof name === 'string' && name !== '' && !sheets.has(name)) sheets.set(name, where); };
    for (const [id, place] of Object.entries(obj(pack.places))) {
        pic(obj(place).image, `places.json place ${id}`);
        list(obj(place).sprites).forEach((s) => sheet(obj(s).sheet, `places.json place ${id}`));
        for (const v of list(obj(place).variants)) {
            pic(obj(v).image, `places.json place ${id} variant ${obj(v).id}`);
            list(obj(v).sprites).forEach((s) => sheet(obj(s).sheet, `places.json place ${id} variant ${obj(v).id}`));
        }
    }
    for (const [id, person] of Object.entries(obj(pack.people))) sheet(obj(person).sheet, `people.json person ${id}`);
    for (const [id, beat] of Object.entries(obj(pack.beats))) pic(obj(obj(beat).scene).image, `beats.json beat ${id}`);
    for (const [id, win] of Object.entries(obj(pack.windows))) {
        list(obj(win).images).forEach((n) => pic(n, `windows.json window ${id}`));
        list(obj(win).sprites).forEach((n) => sheet(n, `windows.json window ${id}`));
    }
    for (const [id, s] of Object.entries(obj(obj(pack.story).sprites))) sheet(obj(s).sheet, `story.json sprites.${id}`);
    return { pictures, sheets };
}

// The atlas rules of art.js (cleanSheet, cleanClip), reported as texts instead of silently dropped.
function atlasProblems(id, raw, size) {
    const out = [];
    const bad = (text) => out.push(`sheet ${id}: ${text}`);
    if (!NAME_RE.test(id)) bad('invalid sheet name');
    if (!isObj(raw)) { bad('is not an object'); return out; }
    if (typeof raw.file !== 'string' || !FILE_RE.test(raw.file)) { bad('file is not a name like sheet.webp'); return out; }
    const w = int(raw.w, 1, MAX_SIDE, 0);
    const h = int(raw.h, 1, MAX_SIDE, 0);
    const cols = int(raw.cols, 1, 64, 1);
    const rows = int(raw.rows, 1, 64, 1);
    const cw = int(raw.cw, 1, MAX_SIDE, 0);
    const ch = int(raw.ch, 1, MAX_SIDE, 0);
    if (!w || !h || !cw || !ch) { bad('w, h, cw and ch must be numbers from 1 to 4096'); return out; }
    if (size && (size.w !== w || size.h !== h)) bad(`w x h is ${w}x${h}, the file is ${size.w}x${size.h}`);
    if (cols * cw > w || rows * ch > h) bad(`${cols}x${rows} cells of ${cw}x${ch} do not fit ${w}x${h}`);
    if (raw.refH !== undefined && (typeof raw.refH !== 'number' || !Number.isFinite(raw.refH) || raw.refH < 8 || raw.refH > 2000)) {
        bad('refH must be a number from 8 to 2000');
    }
    let count = 0;
    if (Array.isArray(raw.frames)) {
        count = raw.frames.length;
        if (count > MAX_FRAMES) bad(`more than ${MAX_FRAMES} frames`);
        raw.frames.forEach((f, i) => {
            const ok = Array.isArray(f) && f.length >= 4 && f.every((n) => typeof n === 'number' && Number.isFinite(n));
            if (!ok) bad(`frames[${i}] is not [sx, sy, sw, sh, ox, oy]`);
            else if (f[2] < 1 || f[3] < 1 || f[0] < 0 || f[1] < 0 || f[0] + f[2] > w || f[1] + f[3] > h) bad(`frames[${i}] lies outside the sheet`);
        });
    } else {
        count = Math.min(cols, Math.floor(w / cw)) * Math.min(rows, Math.floor(h / ch));
    }
    if (count < 1) bad('has no frames');
    const clips = isObj(raw.clips) ? raw.clips : {};
    const names = Object.keys(clips);
    if (names.length === 0) bad('has no clips');
    for (const name of names) {
        const clip = clips[name];
        const cwhere = `sheet ${id} clip ${name}`;
        if (!CLIP_RE.test(name)) { out.push(`${cwhere}: invalid clip name`); continue; }
        if (!isObj(clip)) { out.push(`${cwhere}: is not an object`); continue; }
        if (Array.isArray(clip.frames)) {
            if (clip.frames.length === 0 || clip.frames.length > 64) out.push(`${cwhere}: needs 1 to 64 frame indices`);
            if (!clip.frames.every((n) => Number.isInteger(n) && n >= 0 && n < count)) out.push(`${cwhere}: a frame index is outside 0..${count - 1}`);
        } else {
            const from = int(clip.from, 0, count - 1, 0);
            if (from >= count) out.push(`${cwhere}: from is outside the frames`);
        }
        if (clip.ms !== undefined && (typeof clip.ms !== 'number' || clip.ms < 40 || clip.ms > 2000)) out.push(`${cwhere}: ms must be 40 to 2000`);
    }
    if (raw.default !== undefined && !own(clips, raw.default)) bad(`default ${raw.default} is not a clip`);
    return out;
}

export function checkAssets(root, storyId) {
    const out = [];
    const err = (where, text) => out.push({ level: 'error', where, text });
    if (!STORY_RE.test(String(storyId))) { err('story', `invalid story id ${storyId}`); return out; }
    const v1 = path.join(root, 'ui', '3d', 'aura-saga', 'v1');
    const packDir = path.join(v1, storyId);
    const artDir = path.join(packDir, 'art');
    const audioDir = path.join(packDir, 'audio');
    const specFile = path.join(root, 'assets', 'aura-saga', 'stories', storyId, 'art-spec.json');
    const songsFile = path.join(root, 'assets', 'aura-saga', 'stories', storyId, 'songs.json');

    const pack = {};
    for (const name of ['story', 'places', 'people', 'beats', 'windows']) {
        const data = readJson(path.join(packDir, `${name}.json`), `${name}.json`, out, false);
        pack[name] = isObj(data) ? data : {};
    }
    const shelf = readJson(path.join(v1, 'shelf.json'), 'shelf.json', out, false);
    const entry = list(obj(shelf).stories).find((s) => obj(s).id === storyId) || null;
    const spec = readJson(specFile, 'art-spec.json', out, false);
    const artList = list(obj(entry).art);
    if (entry && obj(entry).endings !== list(obj(pack.story).endings).length) {
        err('shelf.json', `endings is ${obj(entry).endings} but story.json lists ${list(obj(pack.story).endings).length}`);
    }
    const listed = new Set(artList.filter((n) => typeof n === 'string'));
    const artFiles = listDir(artDir);
    const audioFiles = listDir(audioDir);
    const used = usage(pack);

    // art -----------------------------------------------------------------------------------------------------
    for (const n of listed) if (!NAME_RE.test(n)) err('shelf.json', `art name ${n} is not a valid name`);
    if (artList.length !== listed.size) err('shelf.json', 'art list holds a duplicate or a non-string name');
    const hasArt = artFiles !== null || listed.size > 0 || spec !== null;
    const atlasFile = path.join(artDir, 'atlas.json');
    const atlasExists = fs.existsSync(atlasFile);
    const atlasFlag = obj(entry).atlas === true;
    if (hasArt || atlasFlag || atlasExists) {
        if (atlasFlag !== atlasExists) err('shelf.json', atlasFlag ? 'atlas is true but art/atlas.json is missing' : 'art/atlas.json exists but atlas is not true');
        const atlas = atlasExists ? readJson(atlasFile, 'art/atlas.json', out, false) : null;
        const atlasSheets = new Map();
        if (atlas !== null) {
            if (!isObj(atlas) || atlas.version !== 1 || !isObj(atlas.sheets)) err('art/atlas.json', 'needs version 1 and a sheets object');
            else {
                const ids = Object.keys(atlas.sheets);
                if (ids.length > MAX_SHEETS) err('art/atlas.json', `has ${ids.length} sheets, at most ${MAX_SHEETS}`);
                for (const id of ids) {
                    const sheet = atlas.sheets[id];
                    let size = null;
                    const fileOk = isObj(sheet) && typeof sheet.file === 'string' && FILE_RE.test(sheet.file);
                    if (fileOk) {
                        const file = path.join(artDir, sheet.file);
                        if (!listed.has(sheet.file.slice(0, -5))) err('art/atlas.json', `sheet ${id}: ${sheet.file} is not in the shelf art list`);
                        if (fs.existsSync(file)) {
                            try { size = webpSize(fs.readFileSync(file)); } catch (e) { err(`art/${sheet.file}`, e.message); }
                        }
                        atlasSheets.set(id, sheet.file.slice(0, -5));
                    }
                    for (const text of atlasProblems(id, sheet, size)) err('art/atlas.json', text);
                }
            }
        }
        // rule 1: what the pack uses
        const required = new Map(used.pictures);
        if (spec !== null && own(obj(spec).pictures, 'cover')) required.set('cover', 'art-spec.json');
        if (spec !== null) for (const e of list(pack.story.endings)) if (own(obj(spec).pictures, `ending_${e}`)) required.set(`ending_${e}`, 'art-spec.json');
        if (artFiles !== null || listed.size > 0) {
            for (const [name, where] of required) {
                if (!listed.has(name)) err(where, `picture ${name} is not in the shelf art list`);
            }
        }
        // rule 2: every listed name is used
        const usedNames = new Set(used.pictures.keys());
        usedNames.add('cover');
        for (const e of list(pack.story.endings)) usedNames.add(`ending_${e}`);
        for (const file of atlasSheets.values()) usedNames.add(file);
        for (const n of listed) if (!usedNames.has(n)) err('shelf.json', `art name ${n} is not used by the pack, the cover, an ending or the atlas`);
        // rule 4: files, provenance, sizes, spec
        const sheetFiles = new Set(atlasSheets.values());
        const present = new Set(artFiles || []);
        for (const n of listed) if (!present.has(`${n}.webp`)) err(`art/${n}.webp`, 'listed file is missing');
        const allowed = new Set([...listed].map((n) => `${n}.webp`));
        if (atlasFlag || atlasExists) allowed.add('atlas.json');
        allowed.add('provenance.json');
        for (const f of present) if (!allowed.has(f)) err(`art/${f}`, 'file is not listed in the shelf art list');
        const prov = artFiles !== null ? readJson(path.join(artDir, 'provenance.json'), 'art/provenance.json', out, listed.size > 0) : null;
        const provFiles = new Map(list(obj(prov).files).map((f) => [obj(f).file, obj(f)]));
        for (const n of listed) {
            const file = `${n}.webp`;
            if (!present.has(file)) continue;
            const buf = fs.readFileSync(path.join(artDir, file));
            if (prov !== null) {
                const p = provFiles.get(file);
                if (!p) err('art/provenance.json', `no entry for ${file}`);
                else {
                    if (p.bytes !== buf.length) err('art/provenance.json', `${file}: bytes ${p.bytes}, the file has ${buf.length}`);
                    if (p.sha256 !== sha256(buf)) err('art/provenance.json', `${file}: sha256 does not match the file`);
                }
            }
            if (!sheetFiles.has(n)) {
                try {
                    const size = webpSize(buf);
                    if (size.w !== PICTURE.w || size.h !== PICTURE.h) err(`art/${file}`, `picture is ${size.w}x${size.h}, must be ${PICTURE.w}x${PICTURE.h}`);
                } catch (e) { err(`art/${file}`, e.message); }
            }
        }
        for (const f of provFiles.keys()) if (!listed.has(String(f).replace(/\.webp$/, ''))) err('art/provenance.json', `entry ${f} is not a listed file`);
        if (spec !== null) {
            const ids = new Set([...Object.keys(obj(obj(spec).pictures)), ...Object.keys(obj(obj(spec).sheets))]);
            for (const n of ids) if (!listed.has(n)) err('art-spec.json', `${n} is not in the shelf art list`);
            for (const n of listed) if (!ids.has(n)) err('art-spec.json', `listed name ${n} has no entry in the spec`);
        } else if (listed.size > 0) err('art-spec.json', 'file is missing');
    }

    // rule 3: a sheet the pack uses must be in an atlas, whether or not the story has art at all
    const atlasIds = new Set();
    if (atlasExists) {
        const atlas = readJson(atlasFile, 'art/atlas.json', [], false);
        if (isObj(obj(atlas).sheets)) for (const id of Object.keys(atlas.sheets)) atlasIds.add(id);
    }
    for (const [name, where] of used.sheets) {
        if (!atlasIds.has(name)) err(where, `sheet ${name} is not in the atlas`);
    }
    if (!hasArt && used.pictures.size > 0) {
        out.push({ level: 'warning', where: 'story', text: 'the pack uses pictures but the story has no art; the painted fallback is shown' });
    }
    // the water level belongs in the picture
    const fxDefs = obj(pack.story.effects);
    const isPegel = (id) => id === 'pegel' || obj(fxDefs[id]).type === 'waterline';
    for (const [id, place] of Object.entries(obj(pack.places))) {
        const spots = [[obj(place), `places.json place ${id}`]];
        for (const v of list(obj(place).variants)) spots.push([obj(v), `places.json place ${id} variant ${obj(v).id}`]);
        for (const [node, where] of spots) {
            if (typeof node.image === 'string' && list(node.fx).some((f) => isPegel(typeof f === 'string' ? f : obj(f).id))) {
                out.push({ level: 'warning', where, text: 'fx pegel on a place or variant that has a picture: the picture should show the water' });
            }
        }
    }

    // audio ---------------------------------------------------------------------------------------------------
    const music = obj(pack.story.music);
    const songs = readJson(songsFile, 'songs.json', out, Object.keys(music).length > 0);
    const wanted = new Set();
    for (const [cue, value] of Object.entries(music)) {
        const m = typeof value === 'string' ? MUSIC_RE.exec(value) : null;
        if (!m) { err(`story.json music.${cue}`, 'must be a file like audio/name.ogg'); continue; }
        wanted.add(m[1]);
        const file = path.join(audioDir, m[1]);
        if (!fs.existsSync(file)) { err(`story.json music.${cue}`, `${value} is missing`); continue; }
        const song = Object.values(obj(obj(songs).songs)).find((s) => obj(s).file === value);
        if (!song) { if (songs !== null) err('songs.json', `no song for ${value}`); continue; }
        const buf = fs.readFileSync(file);
        if (obj(song).bytes !== buf.length) err('songs.json', `${value}: bytes ${obj(song).bytes}, the file has ${buf.length}`);
        if (obj(song).sha256 !== sha256(buf)) err('songs.json', `${value}: sha256 does not match the file`);
    }
    if (songs !== null) {
        for (const [key, song] of Object.entries(obj(songs.songs))) {
            const m = typeof obj(song).file === 'string' ? MUSIC_RE.exec(song.file) : null;
            if (!m || !wanted.has(m[1])) err('songs.json', `song ${key} is not named by any story.json music cue`);
        }
    }
    for (const f of audioFiles || []) if (!wanted.has(f)) err(`audio/${f}`, 'file is not named by story.json music');
    return out;
}
