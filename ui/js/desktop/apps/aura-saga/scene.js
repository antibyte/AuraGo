/* AuraSaga scene: what the stage shows: picture, sprites, hotspots, fx, grade, ambience, music and look, cue handling and the presentation check. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const HEX = /^#[0-9a-fA-F]{6}$/;
    const NAME_RE = /^[a-z0-9_-]{1,64}$/;
    const CLIP_RE = /^[a-z0-9_]{1,40}$/;
    const LOOK_TYPES = Object.freeze(['serif', 'humanist', 'grotesk', 'mono', 'slab']);
    const ORNAMENTS = Object.freeze(['rule', 'knot', 'wave', 'circuit', 'star', 'leaf', 'frost']);
    const PALETTE_KEYS = Object.freeze(['ink', 'paper', 'accent', 'shade', 'glow']);
    const DEFAULT_PALETTE = Object.freeze({
        ink: '#1d2730', paper: '#d9d2c2', accent: '#b4643c', shade: '#3a4a58', glow: '#f2c879'
    });
    const MOODS = Object.freeze(['calm', 'tense', 'end']);
    const AMBIENCE_IDS = Object.freeze(['water', 'wind', 'room']);
    // Own copy of the song file pattern (net.js and the schema have theirs; this is a core module).
    const SONG_FILE_RE = /^audio\/[a-z0-9_-]{1,64}\.ogg$/;
    const MAX_FX = 6;
    const MAX_SPRITES = 24;
    const MAX_HOTSPOTS = 64;
    const MAX_PARTICLES = 400;
    const AUTO_X = [0.30, 0.50, 0.70];

    const GRADE_PRESETS = Object.freeze({
        dusk: Object.freeze({ tint: '#ff9a5a', mode: 'multiply', amount: 0.25, vignette: 0.25, desat: 0, lift: 0, flicker: 0 }),
        night: Object.freeze({ tint: '#1a2a4a', mode: 'multiply', amount: 0.55, vignette: 0.35, desat: 0.3, lift: 0, flicker: 0 }),
        candle: Object.freeze({ tint: '#ffb060', mode: 'multiply', amount: 0.35, vignette: 0.5, desat: 0, lift: 0, flicker: 0.15 })
    });

    // Parameter specs: [name, kind, default, lo, hi]. Kinds: n number, i integer, c colour, cols colour list,
    // rect null or four numbers in [0, 1], meter meter id or null, levels list of numbers in [0, 1] or null.
    function fxSpec(pass, list) {
        const params = {};
        list.forEach(function (p) { params[p[0]] = Object.freeze({ kind: p[1], def: p[2], lo: p[3], hi: p[4] }); });
        return Object.freeze({ pass: pass, params: Object.freeze(params) });
    }

    const FX_TYPES = Object.freeze({
        rain: fxSpec('front', [['density', 'n', 0.5, 0, 1], ['angle', 'n', 12, -45, 45], ['speed', 'n', 1, 0.1, 4],
            ['length', 'n', 0.5, 0.05, 2], ['color', 'c', '#9fb4c8'], ['alpha', 'n', 0.35, 0, 1]]),
        snow: fxSpec('front', [['density', 'n', 0.4, 0, 1], ['size', 'n', 0.5, 0.05, 2], ['drift', 'n', 0.3, 0, 2],
            ['speed', 'n', 0.3, 0.05, 3], ['color', 'c', '#ffffff'], ['alpha', 'n', 0.8, 0, 1]]),
        dust: fxSpec('back', [['density', 'n', 0.25, 0, 1], ['size', 'n', 0.3, 0.05, 2], ['speed', 'n', 0.1, 0, 2],
            ['color', 'c', '#e8d8b0'], ['alpha', 'n', 0.35, 0, 1], ['beam', 'rect', null]]),
        embers: fxSpec('front', [['density', 'n', 0.3, 0, 1], ['rise', 'n', 0.4, 0, 2], ['originY', 'n', 0.92, 0, 1],
            ['color', 'c', '#ff9a3c'], ['glow', 'n', 0.6, 0, 1]]),
        fog: fxSpec('back', [['density', 'n', 0.4, 0, 1], ['height', 'n', 0.45, 0.05, 1], ['speed', 'n', 0.05, 0, 1],
            ['layers', 'i', 3, 1, 5], ['color', 'c', '#c8d0d8']]),
        smoke: fxSpec('back', [['x', 'n', 0.5, 0, 1], ['y', 'n', 0.7, 0, 1], ['rate', 'n', 0.5, 0, 2], ['rise', 'n', 0.3, 0, 2],
            ['width', 'n', 0.08, 0.01, 0.5], ['color', 'c', '#6c6c6c'], ['alpha', 'n', 0.3, 0, 1]]),
        leaves: fxSpec('front', [['density', 'n', 0.2, 0, 1], ['wind', 'n', 0.4, -1, 1], ['colors', 'cols', ['#a86a2c', '#c9a03a']]]),
        waterline: fxSpec('back', [['meter', 'meter', null], ['levels', 'levels', null], ['y', 'n', 0.8, 0, 1],
            ['color', 'c', '#2a5a6a'], ['alpha', 'n', 0.55, 0, 1], ['reflect', 'n', 0.35, 0, 1], ['wave', 'n', 0.006, 0, 0.05]]),
        glitch: fxSpec('post', [['rate', 'n', 0.15, 0, 2], ['strength', 'n', 0.4, 0, 1], ['bands', 'i', 6, 1, 16]]),
        candle: fxSpec('post', [['x', 'n', 0.5, 0, 1], ['y', 'n', 0.6, 0, 1], ['radius', 'n', 0.35, 0.05, 1],
            ['warmth', 'c', '#ffb060'], ['flicker', 'n', 0.5, 0, 1]])
    });

    function own(o, k) {
        return o !== null && typeof o === 'object' && typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function obj(v) { return SG.util.isObj(v) ? v : {}; }
    function arr(v) { return Array.isArray(v) ? v : []; }
    function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
    function num(v, lo, hi, def) { return isNum(v) ? SG.util.clamp(v, lo, hi) : def; }
    function color(v, def) { return typeof v === 'string' && HEX.test(v) ? v : def; }
    function unit(v) { return isNum(v) ? SG.util.clamp(v, 0, 1) : null; }

    function emptySticky() {
        return { grade: null, music: null, fx: [], sprites: [] };
    }

    // ---- look -------------------------------------------------------------------------------

    function look(pack) {
        const raw = obj(pack && pack.story && pack.story.look);
        const pal = obj(raw.palette);
        const palette = {};
        PALETTE_KEYS.forEach(function (k) { palette[k] = color(pal[k], DEFAULT_PALETTE[k]); });
        return {
            palette: palette,
            type: LOOK_TYPES.indexOf(raw.type) >= 0 ? raw.type : 'serif',
            ornament: ORNAMENTS.indexOf(raw.ornament) >= 0 ? raw.ornament : 'rule'
        };
    }

    // ---- effects ----------------------------------------------------------------------------

    function fxDef(pack, id) {
        if (typeof id !== 'string') return null;
        const defs = obj(pack.story.effects);
        if (own(defs, id)) {
            const d = defs[id];
            return SG.util.isObj(d) && own(FX_TYPES, d.type) ? { type: d.type, raw: d } : null;
        }
        return own(FX_TYPES, id) ? { type: id, raw: {} } : null;
    }

    function rectOf(raw) {
        if (!Array.isArray(raw) || raw.length !== 4 || !raw.every(isNum)) return null;
        return raw.map(function (v) { return SG.util.clamp(v, 0, 1); });
    }

    // Strict form for the check: four numbers, each inside [0, 1] (describe clamps instead).
    function rectValid(raw) {
        return Array.isArray(raw) && raw.length === 4 && raw.every(function (v) { return isNum(v) && v >= 0 && v <= 1; });
    }

    function cleanParam(p, raw) {
        switch (p.kind) {
            case 'n': return num(raw, p.lo, p.hi, p.def);
            case 'i': return Math.round(num(raw, p.lo, p.hi, p.def));
            case 'c': return color(raw, p.def);
            case 'cols': {
                const list = arr(raw).filter(function (c) { return typeof c === 'string' && HEX.test(c); }).slice(0, 4);
                return list.length ? list : p.def.slice();
            }
            case 'rect': return rectOf(raw);
            case 'meter': return SG.util.isId(raw) ? raw : null;
            case 'levels': {
                if (!Array.isArray(raw) || !raw.length) return null;
                return raw.slice(0, 8).map(function (v) { return v === null ? null : unit(v); });
            }
            default: return p.def;
        }
    }

    function fxEntry(pack, id) {
        const def = fxDef(pack, id);
        if (!def) return null;
        const spec = FX_TYPES[def.type];
        const params = {};
        Object.keys(spec.params).forEach(function (name) { params[name] = cleanParam(spec.params[name], def.raw[name]); });
        params.maxParticles = MAX_PARTICLES;
        return { id: id, type: def.type, pass: spec.pass, params: params };
    }

    function fxList(pack, ids) {
        const out = [];
        const seen = Object.create(null);
        ids.forEach(function (id) {
            if (out.length >= MAX_FX || typeof id !== 'string' || seen[id]) return;
            seen[id] = true;
            const e = fxEntry(pack, id);
            if (e) out.push(e);
        });
        return out;
    }

    // ---- grades, ambience, music ------------------------------------------------------------

    function gradeKnown(pack, id) {
        return typeof id === 'string' && (own(obj(pack.story.grades), id) || own(GRADE_PRESETS, id));
    }

    function ambienceKnown(pack, id) {
        return typeof id === 'string' && (own(obj(pack.story.ambiences), id) || AMBIENCE_IDS.indexOf(id) >= 0);
    }

    // No music cue yet, or the cue `none`: silence. Any other cue id selects a mood of the story's preset.
    function musicOf(pack, sticky) {
        const id = sticky && typeof sticky.music === 'string' ? sticky.music : '';
        if (!id || id === 'none' || !SG.util.isId(id)) return { kind: 'none' };
        const synth = pack.story.synth;
        let preset = 'calm';
        let extra = {};
        if (typeof synth === 'string' && SG.util.isId(synth)) preset = synth;
        else if (SG.util.isObj(synth)) {
            if (SG.util.isId(synth.preset)) preset = synth.preset;
            extra = obj(synth.moods);
        }
        const mood = MOODS.indexOf(id) >= 0 || own(extra, id) ? id : 'calm';
        const synthDesc = { kind: 'synth', preset: preset, mood: mood };
        // A cue that is a key of story.music plays that song; the synth mood it would give is its fallback.
        const songs = obj(pack.story.music);
        if (own(songs, id) && typeof songs[id] === 'string' && SONG_FILE_RE.test(songs[id])) {
            return { kind: 'song', id: id, file: songs[id], fallback: synthDesc };
        }
        return synthDesc;
    }

    // ---- sticky presentation ----------------------------------------------------------------

    function copySticky(s) {
        const b = obj(s);
        return {
            grade: typeof b.grade === 'string' ? b.grade : null,
            music: typeof b.music === 'string' ? b.music : null,
            fx: arr(b.fx).filter(function (x) { return typeof x === 'string'; }),
            sprites: arr(b.sprites).filter(function (x) { return typeof x === 'string'; })
        };
    }

    // Returns a new sticky; the input is not changed. Ids that do not resolve leave the sticky as it was.
    function cue(pack, sticky, ev) {
        const next = copySticky(sticky);
        if (!SG.util.isObj(ev) || typeof ev.id !== 'string' || typeof ev.kind !== 'string') return next;
        const id = ev.id;
        const none = id === 'none';
        if (!none && !SG.util.isId(id)) return next;
        if (ev.kind === 'grade') {
            if (none) next.grade = null;
            else if (gradeKnown(pack, id)) next.grade = id;
        } else if (ev.kind === 'music') {
            next.music = none ? null : id;
        } else if (ev.kind === 'fx') {
            if (none) next.fx = [];
            else if (fxDef(pack, id) && next.fx.indexOf(id) < 0 && next.fx.length < MAX_FX) next.fx.push(id);
        } else if (ev.kind === 'sprite') {
            if (none) next.sprites = [];
            else if (own(obj(pack.story.sprites), id) && next.sprites.indexOf(id) < 0 && next.sprites.length < MAX_SPRITES) next.sprites.push(id);
        }
        return next;
    }

    // A sticky read from a save: every id must still resolve, the rest is dropped.
    function cleanSticky(pack, raw) {
        const b = obj(raw);
        const out = emptySticky();
        if (typeof b.grade === 'string' && gradeKnown(pack, b.grade)) out.grade = b.grade;
        if (typeof b.music === 'string' && SG.util.isId(b.music)) out.music = b.music;
        arr(b.fx).forEach(function (id) {
            if (fxDef(pack, id) && out.fx.indexOf(id) < 0 && out.fx.length < MAX_FX) out.fx.push(id);
        });
        arr(b.sprites).forEach(function (id) {
            if (typeof id === 'string' && own(obj(pack.story.sprites), id) && out.sprites.indexOf(id) < 0 && out.sprites.length < MAX_SPRITES) out.sprites.push(id);
        });
        return out;
    }

    // ---- sprites and hotspots ---------------------------------------------------------------

    function hitOf(pack, raw) {
        if (!SG.util.isObj(raw) || typeof raw.id !== 'string') return null;
        if (raw.kind === 'person' && own(pack.people, raw.id)) return { kind: 'person', id: raw.id };
        if (raw.kind === 'thing' && own(pack.things, raw.id)) return { kind: 'thing', id: raw.id };
        return null;
    }

    function spriteOf(pack, raw, key) {
        if (!SG.util.isObj(raw) || typeof raw.sheet !== 'string' || !NAME_RE.test(raw.sheet)) return null;
        return {
            key: typeof raw.key === 'string' && NAME_RE.test(raw.key) ? raw.key : key,
            sheet: raw.sheet,
            clip: typeof raw.clip === 'string' && CLIP_RE.test(raw.clip) ? raw.clip : null,
            x: num(raw.x, 0, 1, 0.5),
            y: num(raw.y, 0, 1, 0.88),
            layer: Math.round(num(raw.layer, 0, 2, 1)),
            scale: num(raw.scale, 0.2, 3, 1),
            flip: raw.flip === true,
            h: isNum(raw.h) ? SG.util.clamp(raw.h, 8, 2000) : null,
            hit: hitOf(pack, raw.hit)
        };
    }

    function spritesOf(pack, state, view, pick, sticky) {
        const out = [];
        arr(pick('sprites')).forEach(function (raw, i) {
            const s = spriteOf(pack, raw, 'p' + i);
            if (s) out.push(s);
        });
        const stand = obj(obj(pack.places[view.place]).stand);
        let auto = 0;
        view.people.forEach(function (id) {
            const person = pack.people[id];
            if (!person || typeof person.sheet !== 'string' || !NAME_RE.test(person.sheet)) return;
            // No automatic sprite when a place or variant sprite already shows this person: it uses the person's
            // sheet, or it answers for the person (hit person:<id>), e.g. a variant that swaps in another sheet.
            if (out.some(function (s) {
                return s.sheet === person.sheet || (s.hit && s.hit.kind === 'person' && s.hit.id === id);
            })) return;
            const at = own(stand, id) && SG.util.isObj(stand[id]) ? stand[id] : null;
            if (!at) auto += 1;
            out.push({
                key: 'person:' + id, sheet: person.sheet, clip: null,
                x: at ? num(at.x, 0, 1, 0.5) : AUTO_X[(auto - 1) % AUTO_X.length],
                y: at ? num(at.y, 0, 1, 0.88) : 0.88,
                layer: at ? Math.round(num(at.layer, 0, 2, 1)) : 1,
                scale: at ? num(at.scale, 0.2, 3, 1) : 1, flip: at ? at.flip === true : false, h: null, hit: { kind: 'person', id: id }
            });
        });
        const defs = obj(pack.story.sprites);
        sticky.sprites.forEach(function (id) {
            if (!own(defs, id) || !SG.util.isObj(defs[id])) return;
            if (typeof defs[id].place === 'string' && defs[id].place !== state.place) return;
            const s = spriteOf(pack, defs[id], 'sticky:' + id);
            if (s) out.push(s);
        });
        return out.slice(0, MAX_SPRITES);
    }

    function hotspotsOf(view, list) {
        const out = [];
        arr(list).forEach(function (h) {
            if (!SG.util.isObj(h) || typeof h.id !== 'string') return;
            const rect = rectOf(h.rect);
            if (!rect) return;
            let shown = false;
            if (h.kind === 'thing') shown = view.things.indexOf(h.id) >= 0;
            else if (h.kind === 'person') shown = view.people.indexOf(h.id) >= 0;
            else if (h.kind === 'exit') shown = view.exits.some(function (e) { return e.dir === h.id; });
            if (shown) out.push({ kind: h.kind, id: h.id, rect: rect });
        });
        return out.slice(0, MAX_HOTSPOTS);
    }

    // ---- describe ---------------------------------------------------------------------------

    function describe(pack, state, sticky, opts) {
        const st = copySticky(sticky);
        const view = SG.world.view(pack, state);
        const place = own(pack.places, view.place) ? pack.places[view.place] : {};
        const variant = SG.world.variant(pack, state, view.place);
        // A variant's value replaces the place's value.
        const pick = function (key) {
            if (variant && own(variant, key)) return variant[key];
            return own(place, key) ? place[key] : undefined;
        };
        const beatImage = opts && typeof opts.beatImage === 'string' && NAME_RE.test(opts.beatImage) ? opts.beatImage : null;
        const placeGrade = pick('grade');
        const ambience = pick('ambience');
        const drift = pick('drift');
        return {
            place: view.place,
            variant: view.variant,
            image: beatImage || (typeof view.image === 'string' ? view.image : null),
            title: SG.pack.textKey(pack, 'place', view.place, 'name'),
            seed: 'place:' + view.place + ':' + (view.variant || ''),
            // A beat picture is another place: no sprites or hotspots of the current one.
            sprites: beatImage ? [] : spritesOf(pack, state, view, pick, st),
            hotspots: beatImage ? [] : hotspotsOf(view, pick('hotspots')),
            fx: fxList(pack, arr(pick('fx')).concat(st.fx)),
            grade: gradeKnown(pack, placeGrade) ? placeGrade : st.grade,
            ambience: ambienceKnown(pack, ambience) ? ambience : null,
            music: musicOf(pack, st),
            drift: typeof drift === 'boolean' ? drift : true,
            look: look(pack)
        };
    }

    // ---- presentation check (the linter only) -----------------------------------------------

    function badColor(out, where, v) {
        if (typeof v !== 'string' || !HEX.test(v)) out.push(where + ' must be #rrggbb');
    }

    function checkLook(out, story) {
        if (story.look === undefined) return;
        if (!SG.util.isObj(story.look)) { out.push('story.json: look must be an object'); return; }
        const l = story.look;
        if (l.palette !== undefined) {
            if (!SG.util.isObj(l.palette)) out.push('story.json: look.palette must be an object');
            else {
                Object.keys(l.palette).forEach(function (k) {
                    if (PALETTE_KEYS.indexOf(k) < 0) out.push('story.json: look.palette.' + k + ' is not a palette colour');
                    else badColor(out, 'story.json: look.palette.' + k, l.palette[k]);
                });
            }
        }
        if (l.type !== undefined && LOOK_TYPES.indexOf(l.type) < 0) out.push('story.json: look.type must be one of ' + LOOK_TYPES.join(', '));
        if (l.ornament !== undefined && ORNAMENTS.indexOf(l.ornament) < 0) out.push('story.json: look.ornament must be one of ' + ORNAMENTS.join(', '));
    }

    function checkParam(out, where, story, p, v) {
        const isCols = function (x) { return Array.isArray(x) && x.length > 0 && x.every(function (c) { return typeof c === 'string' && HEX.test(c); }); };
        const isLevels = function (x) {
            return Array.isArray(x) && x.length <= 8 && x.every(function (n) { return n === null || (isNum(n) && n >= 0 && n <= 1); });
        };
        if ((p.kind === 'n' || p.kind === 'i') && !isNum(v)) out.push(where + ' must be a number');
        else if (p.kind === 'c') badColor(out, where, v);
        else if (p.kind === 'cols' && !isCols(v)) out.push(where + ' must be a list of #rrggbb colours');
        else if (p.kind === 'rect' && !rectValid(v)) out.push(where + ' must be four numbers in [0, 1]');
        else if (p.kind === 'meter' && !(SG.util.isId(v) && own(obj(story.meters), v))) out.push(where + ' must name a meter');
        else if (p.kind === 'levels' && !isLevels(v)) out.push(where + ' must be up to 8 numbers in [0, 1] or null');
    }

    function checkEffects(out, story) {
        if (story.effects === undefined) return;
        if (!SG.util.isObj(story.effects)) { out.push('story.json: effects must be an object'); return; }
        Object.keys(story.effects).forEach(function (id) {
            const d = story.effects[id];
            const where = 'story.json: effects.' + id;
            if (!SG.util.isObj(d) || !own(FX_TYPES, d.type)) {
                out.push(where + ' needs a type of ' + Object.keys(FX_TYPES).join(', '));
                return;
            }
            const params = FX_TYPES[d.type].params;
            Object.keys(params).forEach(function (name) {
                if (d[name] !== undefined && d[name] !== null) checkParam(out, where + '.' + name, story, params[name], d[name]);
            });
        });
    }

    function checkAmbiences(out, story) {
        if (story.ambiences === undefined) return;
        if (!SG.util.isObj(story.ambiences)) { out.push('story.json: ambiences must be an object'); return; }
        Object.keys(story.ambiences).forEach(function (id) {
            const v = story.ambiences[id];
            const where = 'story.json: ambiences.' + id;
            if (typeof v === 'string') {
                if (AMBIENCE_IDS.indexOf(v) < 0) out.push(where + ' must name a built-in bed (' + AMBIENCE_IDS.join(', ') + ') or be a bed object');
            } else if (SG.util.isObj(v)) {
                const ok = v.base !== undefined ? AMBIENCE_IDS.indexOf(v.base) >= 0 : (Array.isArray(v.layers) && v.layers.length > 0);
                if (!ok) out.push(where + ' needs a built-in base or a list of layers');
            } else out.push(where + ' must be a built-in bed id or a bed object');
        });
    }

    function checkStorySprites(out, pack) {
        const sprites = pack.story.sprites;
        if (sprites === undefined) return;
        if (!SG.util.isObj(sprites)) { out.push('story.json: sprites must be an object'); return; }
        Object.keys(sprites).forEach(function (id) {
            const s = sprites[id];
            if (!SG.util.isObj(s) || typeof s.sheet !== 'string' || !NAME_RE.test(s.sheet)) out.push('story.json: sprites.' + id + ' needs a sheet name');
            else if (s.place !== undefined && !own(pack.places, s.place)) out.push('story.json: sprites.' + id + '.place names an unknown place');
        });
    }

    function exitKeys(place) {
        const keys = Object.keys(obj(place.exits));
        arr(place.variants).forEach(function (v) {
            Object.keys(obj(v.exits)).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
        });
        return keys;
    }

    function peopleIds(place) {
        const ids = [];
        const add = function (list) {
            arr(list).forEach(function (p) {
                const id = typeof p === 'string' ? p : (p && p.id);
                if (typeof id === 'string') ids.push(id);
            });
        };
        add(place.people);
        arr(place.variants).forEach(function (v) { add(v.people); });
        return ids;
    }

    function checkHotspot(out, pack, place, at, h) {
        if (!SG.util.isObj(h)) { out.push(at + ' must be an object'); return; }
        if (!rectValid(h.rect)) out.push(at + '.rect must be four numbers in [0, 1]');
        let known = null;
        if (h.kind === 'thing') known = own(pack.things, h.id);
        else if (h.kind === 'person') known = own(pack.people, h.id);
        else if (h.kind === 'exit') known = exitKeys(place).indexOf(h.id) >= 0;
        if (known === null) out.push(at + '.kind must be thing, person or exit');
        else if (!known) out.push(at + ' names an unknown ' + h.kind + ' ' + JSON.stringify(h.id));
    }

    function checkHolder(out, pack, where, holder, place) {
        arr(holder.fx).forEach(function (id) {
            if (!fxDef(pack, id)) out.push(where + ': fx ' + JSON.stringify(id) + ' is neither a story effect nor a built-in type');
        });
        if (holder.ambience !== undefined && !ambienceKnown(pack, holder.ambience)) {
            out.push(where + ': ambience ' + JSON.stringify(holder.ambience) + ' is neither a story ambience nor a built-in bed');
        }
        if (holder.grade !== undefined && !gradeKnown(pack, holder.grade)) {
            out.push(where + ': grade ' + JSON.stringify(holder.grade) + ' is neither a story grade nor a built-in preset');
        }
        if (holder.drift !== undefined && typeof holder.drift !== 'boolean') out.push(where + ': drift must be true or false');
        if (holder.hotspots !== undefined && !Array.isArray(holder.hotspots)) out.push(where + ': hotspots must be a list');
        arr(holder.hotspots).forEach(function (h, i) { checkHotspot(out, pack, place, where + ': hotspots[' + i + ']', h); });
        arr(holder.sprites).forEach(function (s, i) {
            if (!SG.util.isObj(s) || typeof s.sheet !== 'string' || !NAME_RE.test(s.sheet)) out.push(where + ': sprites[' + i + '] needs a sheet name');
            else if (s.hit !== undefined && !hitOf(pack, s.hit)) out.push(where + ': sprites[' + i + '].hit names an unknown person or thing');
        });
    }

    function checkPlaces(out, pack) {
        Object.keys(pack.places).forEach(function (id) {
            const place = pack.places[id];
            const where = 'places.json: place ' + id;
            checkHolder(out, pack, where, place, place);
            arr(place.variants).forEach(function (v) { checkHolder(out, pack, where + ' variant ' + v.id, v, place); });
            if (place.stand === undefined) return;
            if (!SG.util.isObj(place.stand)) { out.push(where + ': stand must be an object'); return; }
            const here = peopleIds(place);
            Object.keys(place.stand).forEach(function (pid) {
                const at = place.stand[pid];
                if (here.indexOf(pid) < 0) out.push(where + ': stand names ' + pid + ', who is not a person of this place');
                if (!SG.util.isObj(at) || !isNum(at.x) || !isNum(at.y)) out.push(where + ': stand.' + pid + ' needs numbers x and y');
            });
        });
    }

    function walkCues(node, found) {
        if (Array.isArray(node)) { node.forEach(function (x) { walkCues(x, found); }); return; }
        if (!SG.util.isObj(node)) return;
        if (SG.util.isObj(node.cue)) found.push(node.cue);
        Object.keys(node).forEach(function (k) { walkCues(node[k], found); });
    }

    // `sfx` and `music` cue ids are not checked: an unknown sfx is silent and any music id selects a mood.
    function checkCues(out, pack) {
        ['places', 'things', 'people', 'dialogue', 'beats', 'rules', 'windows'].forEach(function (section) {
            const found = [];
            walkCues(pack[section], found);
            found.forEach(function (c) {
                const where = section + '.json: cue ' + String(c.kind) + ' ' + JSON.stringify(c.id);
                if (c.id === 'none') return;
                if (c.kind === 'grade' && !gradeKnown(pack, c.id)) out.push(where + ' names no story grade or built-in preset');
                else if (c.kind === 'fx' && !fxDef(pack, c.id)) out.push(where + ' names no story effect or built-in type');
                else if (c.kind === 'sprite' && !own(obj(pack.story.sprites), c.id)) out.push(where + ' names no story sprite');
            });
        });
    }

    function check(pack) {
        const out = [];
        const story = pack.story;
        checkLook(out, story);
        checkEffects(out, story);
        checkAmbiences(out, story);
        checkStorySprites(out, pack);
        if (story.synth !== undefined && !(typeof story.synth === 'string' && SG.util.isId(story.synth)) && !SG.util.isObj(story.synth)) {
            out.push('story.json: synth must be a preset id or an object');
        }
        checkPlaces(out, pack);
        checkCues(out, pack);
        return out;
    }

    SG.scene = {
        FX_TYPES: FX_TYPES, GRADE_PRESETS: GRADE_PRESETS, AMBIENCE_IDS: AMBIENCE_IDS,
        LOOK_TYPES: LOOK_TYPES, ORNAMENTS: ORNAMENTS,
        emptySticky: emptySticky, cue: cue, cleanSticky: cleanSticky, describe: describe,
        musicOf: musicOf, look: look, check: check
    };
})(typeof window !== 'undefined' ? window : globalThis);
