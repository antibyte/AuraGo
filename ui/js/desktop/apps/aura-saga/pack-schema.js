/* AuraSaga pack-schema: shape and reference check of a story pack, returns a list of errors. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const FILES = ['story', 'places', 'things', 'people', 'dialogue', 'beats', 'rules', 'windows', 'ai'];
    const CONDITIONS = ['all', 'any', 'not', 'flag', 'meter', 'has', 'at', 'visited', 'seen', 'chapter', 'phase',
        'slot', 'inSet', 'record', 'ending', 'chance'];
    const EFFECTS = ['set', 'clear', 'add', 'setMeter', 'give', 'take', 'move', 'learn', 'slotPut', 'slotRemove',
        'record', 'beat', 'advance', 'journal', 'cue', 'ending'];
    const COND_EXTRA = {
        all: [], any: [], not: [], flag: [], meter: ['eq', 'gte', 'lte', 'between'], has: [], at: [], visited: [],
        seen: [], chapter: [], phase: [], slot: ['contains', 'gte', 'lte'], inSet: ['id'], record: ['is'],
        ending: [], chance: ['salt']
    };
    const HUD = ['counter', 'pips', 'gauge', 'hidden'];
    const TARGETS = ['none', 'thing', 'person'];
    const CUE_KINDS = ['music', 'sfx', 'sprite', 'fx', 'grade'];
    const TRIGGERS = ['enter', 'phase'];
    const RESERVED_VERBS = ['go', 'topic', 'leave', 'choose', 'slot'];
    const ID_RE = /^[a-z][a-z0-9_]{0,39}$/;
    const SONG_FILE_RE = /^audio\/[a-z0-9_-]{1,64}\.ogg$/;
    const MAX_SONGS = 16;

    function isId(s) { return typeof s === 'string' && ID_RE.test(s); }
    function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
    function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
    function isInt(v, min) { return Number.isInteger(v) && v >= min; }
    function hasOwn(o, k) { return isObj(o) && Object.prototype.hasOwnProperty.call(o, k); }
    function listOf(v) { return Array.isArray(v) ? v : []; }
    function keySet(v) { return new Set(isObj(v) ? Object.keys(v) : []); }

    function q(v) {
        const s = JSON.stringify(v);
        return s === undefined ? String(v) : s;
    }

    function at(path, key) {
        if (typeof key === 'number') return path + '[' + key + ']';
        return path ? path + '.' + key : String(key);
    }

    function err(cx, file, path, msg) {
        cx.errs.push(file + '.json: ' + (path || '(root)') + ': ' + msg);
    }

    function ref(cx, file, path, known, kind, id) {
        if (typeof id !== 'string' || !known.has(id)) err(cx, file, path, 'unknown ' + kind + ' ' + q(id));
    }

    function member(cx, file, path, map, owner, id, kind) {
        const known = typeof owner === 'string' ? map.get(owner) : undefined;
        if (known && (typeof id !== 'string' || !known.has(id))) {
            err(cx, file, path, 'unknown ' + kind + ' ' + q(id) + ' in ' + q(owner));
        }
    }

    // ---- generic shapes --------------------------------------------------------------------

    function optString(cx, file, path, v) {
        if (v !== undefined && typeof v !== 'string') err(cx, file, path, 'must be a string');
    }

    function optBool(cx, file, path, v) {
        if (v !== undefined && typeof v !== 'boolean') err(cx, file, path, 'must be true or false');
    }

    function optInt(cx, file, path, v, min) {
        if (v !== undefined && !isInt(v, min)) err(cx, file, path, 'must be a whole number >= ' + min);
    }

    function strings(cx, file, path, v) {
        if (v === undefined) return;
        if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) err(cx, file, path, 'must be an array of strings');
    }

    function idList(cx, file, path, v, nonEmpty) {
        if (!Array.isArray(v)) { err(cx, file, path, 'must be an array of ids'); return; }
        if (nonEmpty && v.length === 0) err(cx, file, path, 'must not be empty');
        const seen = new Set();
        v.forEach((id, i) => {
            if (!isId(id)) err(cx, file, at(path, i), 'invalid id ' + q(id));
            else if (seen.has(id)) err(cx, file, at(path, i), 'duplicate id ' + q(id));
            seen.add(id);
        });
    }

    function refList(cx, file, path, v, known, kind) {
        if (v === undefined) return;
        if (!Array.isArray(v)) { err(cx, file, path, 'must be an array of ids'); return; }
        v.forEach((id, i) => ref(cx, file, at(path, i), known, kind, id));
    }

    function eachKey(cx, file, path, v, fn) {
        if (v === undefined) return;
        if (!isObj(v)) { err(cx, file, path, 'must be an object'); return; }
        Object.keys(v).forEach((k) => {
            const p = at(path, k);
            if (!isId(k)) err(cx, file, p, 'invalid id ' + q(k));
            fn(p, v[k], k);
        });
    }

    function eachItem(cx, file, path, v, fn) {
        if (v === undefined) return;
        if (!Array.isArray(v)) { err(cx, file, path, 'must be an array'); return; }
        const seen = new Set();
        v.forEach((x, i) => {
            const p = at(path, i);
            if (!isObj(x)) { err(cx, file, p, 'must be an object'); return; }
            if (!isId(x.id)) err(cx, file, at(p, 'id'), 'invalid id ' + q(x.id));
            else if (seen.has(x.id)) err(cx, file, at(p, 'id'), 'duplicate id ' + q(x.id));
            seen.add(x.id);
            fn(p, x);
        });
    }

    // ---- conditions ------------------------------------------------------------------------

    function topicKnown(cx, tail) {
        const parts = String(tail).split('.');
        return parts.length === 2 && cx.topics.has(parts[0]) && cx.topics.get(parts[0]).has(parts[1]);
    }

    function seenRef(cx, file, path, v) {
        const m = typeof v === 'string' ? /^(beat|topic|window|rule):(.+)$/.exec(v) : null;
        if (!m) { err(cx, file, path, 'invalid seen target ' + q(v) + ' (beat:, topic:, window: or rule:)'); return; }
        if (m[1] === 'topic') {
            if (!topicKnown(cx, m[2])) err(cx, file, path, 'unknown topic ' + q(m[2]));
            return;
        }
        const known = m[1] === 'beat' ? cx.beats : (m[1] === 'window' ? cx.windows : cx.rules);
        ref(cx, file, path, known, m[1], m[2]);
    }

    function meterCond(cx, file, path, c) {
        ref(cx, file, at(path, 'meter'), cx.meters, 'meter', c.meter);
        const ops = ['eq', 'gte', 'lte', 'between'].filter((k) => hasOwn(c, k));
        if (ops.length !== 1) { err(cx, file, path, 'meter condition needs exactly one of eq, gte, lte, between'); return; }
        const v = c[ops[0]];
        if (ops[0] === 'between') {
            if (!Array.isArray(v) || v.length !== 2 || !isNum(v[0]) || !isNum(v[1]) || v[0] > v[1]) {
                err(cx, file, at(path, 'between'), 'must be [lo, hi] with lo <= hi');
            }
        } else if (!isNum(v)) {
            err(cx, file, at(path, ops[0]), 'must be a number');
        }
    }

    function slotCond(cx, file, path, c) {
        ref(cx, file, at(path, 'slot'), cx.slots, 'slot', c.slot);
        const ops = ['contains', 'gte', 'lte'].filter((k) => hasOwn(c, k));
        if (ops.length !== 1) { err(cx, file, path, 'slot condition needs exactly one of contains, gte, lte'); return; }
        if (ops[0] === 'contains') member(cx, file, at(path, 'contains'), cx.slots, c.slot, c.contains, 'pool item');
        else if (!isInt(c[ops[0]], 0)) err(cx, file, at(path, ops[0]), 'must be a whole number >= 0');
    }

    function cond(cx, file, path, c) {
        if (!isObj(c)) { err(cx, file, path, 'condition must be an object'); return; }
        const keys = Object.keys(c);
        const heads = keys.filter((k) => CONDITIONS.indexOf(k) >= 0);
        if (heads.length === 0) { err(cx, file, path, 'unknown condition node (' + keys.join(', ') + ')'); return; }
        if (heads.length > 1) { err(cx, file, path, 'ambiguous condition node (' + heads.join(', ') + ')'); return; }
        const head = heads[0];
        const extra = keys.filter((k) => k !== head && COND_EXTRA[head].indexOf(k) < 0);
        if (extra.length) { err(cx, file, path, 'unexpected key ' + extra.join(', ') + ' in ' + head + ' condition'); return; }
        const v = c[head];
        const p = at(path, head);
        switch (head) {
            case 'all':
            case 'any':
                if (!Array.isArray(v) || v.length === 0) err(cx, file, p, 'must be a non-empty array of conditions');
                else v.forEach((x, i) => cond(cx, file, at(p, i), x));
                break;
            case 'not': cond(cx, file, p, v); break;
            case 'flag': if (!isId(v)) err(cx, file, p, 'invalid id ' + q(v)); break;
            case 'meter': meterCond(cx, file, path, c); break;
            case 'has': ref(cx, file, p, cx.items, 'item', v); break;
            case 'at':
            case 'visited': ref(cx, file, p, cx.places, 'place', v); break;
            case 'seen': seenRef(cx, file, p, v); break;
            case 'chapter': ref(cx, file, p, cx.chapters, 'chapter', v); break;
            case 'phase': ref(cx, file, p, cx.phases, 'phase', v); break;
            case 'slot': slotCond(cx, file, path, c); break;
            case 'inSet':
                ref(cx, file, p, cx.sets, 'set', v);
                member(cx, file, at(path, 'id'), cx.sets, v, c.id, 'member');
                break;
            case 'record':
                ref(cx, file, p, cx.records, 'record entry', v);
                if (hasOwn(c, 'is')) member(cx, file, at(path, 'is'), cx.records, v, c.is, 'record variant');
                break;
            case 'ending': ref(cx, file, p, cx.endings, 'ending', v); break;
            case 'chance':
                if (!isNum(v) || v < 0 || v > 1) err(cx, file, p, 'must be a number from 0 to 1');
                if (!isId(c.salt)) err(cx, file, at(path, 'salt'), 'invalid id ' + q(c.salt));
                break;
            default: break;
        }
    }

    function optCond(cx, file, path, v) {
        if (v !== undefined) cond(cx, file, path, v);
    }

    // ---- effects and costs -----------------------------------------------------------------

    function amounts(cx, file, path, v, positive) {
        if (!isObj(v) || Object.keys(v).length === 0) {
            err(cx, file, path, (positive ? 'cost' : 'amounts') + ' must be an object of meter amounts');
            return;
        }
        Object.keys(v).forEach((k) => {
            ref(cx, file, at(path, k), cx.meters, 'meter', k);
            if (!isNum(v[k]) || (positive && v[k] <= 0)) {
                err(cx, file, at(path, k), positive ? 'cost must be a number > 0' : 'must be a number');
            }
        });
    }

    function optCost(cx, file, path, v) {
        if (v !== undefined) amounts(cx, file, path, v, true);
    }

    function effect(cx, file, path, e) {
        if (!isObj(e)) { err(cx, file, path, 'effect must be an object'); return; }
        const keys = Object.keys(e);
        const unknown = keys.filter((k) => EFFECTS.indexOf(k) < 0);
        if (unknown.length) { err(cx, file, path, 'unknown effect node (' + unknown.join(', ') + ')'); return; }
        if (keys.length !== 1) { err(cx, file, path, 'an effect needs exactly one node (' + keys.join(', ') + ')'); return; }
        const head = keys[0];
        const v = e[head];
        const p = at(path, head);
        switch (head) {
            case 'set':
            case 'clear': if (!isId(v)) err(cx, file, p, 'invalid id ' + q(v)); break;
            case 'add':
            case 'setMeter': amounts(cx, file, p, v, false); break;
            case 'give':
            case 'take':
                ref(cx, file, p, cx.items, 'item', v);
                if (head === 'give') cx.inventory.add(v);
                break;
            case 'move': ref(cx, file, p, cx.places, 'place', v); break;
            case 'learn':
                if (!isObj(v)) { err(cx, file, p, 'must be { set, id }'); break; }
                ref(cx, file, at(p, 'set'), cx.sets, 'set', v.set);
                member(cx, file, at(p, 'id'), cx.sets, v.set, v.id, 'member');
                break;
            case 'slotPut':
            case 'slotRemove':
                if (!isObj(v)) { err(cx, file, p, 'must be { slot, id }'); break; }
                ref(cx, file, at(p, 'slot'), cx.slots, 'slot', v.slot);
                member(cx, file, at(p, 'id'), cx.slots, v.slot, v.id, 'pool item');
                break;
            case 'record':
                if (!isObj(v)) { err(cx, file, p, 'must be { entry, variant }'); break; }
                ref(cx, file, at(p, 'entry'), cx.records, 'record entry', v.entry);
                member(cx, file, at(p, 'variant'), cx.records, v.entry, v.variant, 'record variant');
                break;
            case 'beat': ref(cx, file, p, cx.beats, 'beat', v); break;
            case 'advance': if (v !== 'phase' && v !== 'chapter') err(cx, file, p, 'must be "phase" or "chapter"'); break;
            case 'journal': if (!isId(v)) err(cx, file, p, 'invalid journal suffix ' + q(v)); break;
            case 'cue':
                if (!isObj(v) || CUE_KINDS.indexOf(v.kind) < 0) err(cx, file, at(p, 'kind'), 'must be one of ' + CUE_KINDS.join(', '));
                if (!isObj(v) || !isId(v.id)) err(cx, file, at(p, 'id'), 'invalid id ' + q(isObj(v) ? v.id : v));
                break;
            case 'ending': ref(cx, file, p, cx.endings, 'ending', v); break;
            default: break;
        }
    }

    function effects(cx, file, path, list) {
        if (!Array.isArray(list)) { err(cx, file, path, 'must be an array of effects'); return; }
        list.forEach((e, i) => effect(cx, file, at(path, i), e));
    }

    function optEffects(cx, file, path, v) {
        if (v !== undefined) effects(cx, file, path, v);
    }

    // ---- index -----------------------------------------------------------------------------

    function index(src, errs) {
        const s = src.story;
        const cx = {
            src: src, errs: errs,
            places: keySet(src.places), things: keySet(src.things), people: keySet(src.people),
            trees: keySet(src.dialogue), beats: keySet(src.beats), windows: keySet(src.windows),
            persons: keySet(src.ai.persons), meters: keySet(s.meters), endings: new Set(listOf(s.endings)),
            items: new Set(listOf(s.items)), inventory: new Set(listOf(s.items)),
            sets: new Map(), slots: new Map(), records: new Map(),
            chapters: new Set(), phases: new Set(), verbs: new Set(SG.BASE_VERBS),
            rules: new Set(), topics: new Map()
        };
        if (isObj(s.sets)) Object.keys(s.sets).forEach((k) => cx.sets.set(k, new Set(listOf(s.sets[k]))));
        if (isObj(s.slots)) {
            Object.keys(s.slots).forEach((k) => {
                const pool = listOf(isObj(s.slots[k]) ? s.slots[k].pool : null);
                cx.slots.set(k, new Set(pool));
                pool.forEach((id) => cx.items.add(id));
            });
        }
        if (isObj(s.records)) Object.keys(s.records).forEach((k) => cx.records.set(k, new Set(listOf(s.records[k]))));
        listOf(s.chapters).forEach((ch) => {
            if (!isObj(ch)) return;
            cx.chapters.add(ch.id);
            listOf(ch.phases).forEach((p) => cx.phases.add(p));
        });
        if (isObj(s.verbs)) Object.keys(s.verbs).forEach((k) => cx.verbs.add(k));
        src.rules.forEach((r) => { if (isObj(r)) cx.rules.add(r.id); });
        Object.keys(src.dialogue).forEach((k) => {
            const tree = src.dialogue[k];
            cx.topics.set(k, new Set(listOf(isObj(tree) ? tree.topics : null).map((t) => (isObj(t) ? t.id : null))));
        });
        return cx;
    }

    // ---- files -----------------------------------------------------------------------------

    function checkStory(cx) {
        const s = cx.src.story;
        const F = 'story';
        const format = SG.PACK_FORMAT || 1;
        if (s.v !== format) err(cx, F, 'v', 'must be ' + format);
        if (!isId(s.id)) err(cx, F, 'id', 'invalid id ' + q(s.id));
        if (s.sourceLocale !== undefined && (typeof s.sourceLocale !== 'string' || !s.sourceLocale)) {
            err(cx, F, 'sourceLocale', 'must be a locale string');
        }
        if (!isObj(s.start)) {
            err(cx, F, 'start', 'must be an object with place');
        } else {
            ref(cx, F, 'start.place', cx.places, 'place', s.start.place);
            if (s.start.beat !== undefined && s.start.beat !== null) ref(cx, F, 'start.beat', cx.beats, 'beat', s.start.beat);
        }
        eachKey(cx, F, 'meters', s.meters, (p, m) => {
            if (!isObj(m)) { err(cx, F, p, 'must be an object with min, max, start'); return; }
            ['min', 'max', 'start'].forEach((k) => { if (!isNum(m[k])) err(cx, F, at(p, k), 'must be a number'); });
            if (isNum(m.min) && isNum(m.max) && isNum(m.start) && !(m.min <= m.start && m.start <= m.max)) {
                err(cx, F, p, 'needs min <= start <= max');
            }
            if (m.hud !== undefined && HUD.indexOf(m.hud) < 0) err(cx, F, at(p, 'hud'), 'must be one of ' + HUD.join(', '));
        });
        eachKey(cx, F, 'sets', s.sets, (p, list) => idList(cx, F, p, list, true));
        eachKey(cx, F, 'slots', s.slots, (p, sl) => {
            if (!isObj(sl)) { err(cx, F, p, 'must be an object with cap and pool'); return; }
            if (!isInt(sl.cap, 1)) err(cx, F, at(p, 'cap'), 'must be a whole number >= 1');
            idList(cx, F, at(p, 'pool'), sl.pool, true);
        });
        if (s.items !== undefined) idList(cx, F, 'items', s.items, false);
        eachKey(cx, F, 'records', s.records, (p, list) => idList(cx, F, p, list, true));
        eachItem(cx, F, 'chapters', s.chapters, (p, ch) => idList(cx, F, at(p, 'phases'), ch.phases, true));
        eachKey(cx, F, 'verbs', s.verbs, (p, vb, id) => {
            if (SG.BASE_VERBS.indexOf(id) >= 0 || RESERVED_VERBS.indexOf(id) >= 0) err(cx, F, p, 'verb id ' + q(id) + ' is reserved');
            if (!isObj(vb) || TARGETS.indexOf(vb.target) < 0) err(cx, F, at(p, 'target'), 'must be one of ' + TARGETS.join(', '));
            else if (vb.target === 'none') {
                const entry = cx.src.things[id];
                const cases = entry && isObj(entry.verbs) ? listOf(entry.verbs[id]) : [];
                if (!cases.some(c => isObj(c) && c.with === undefined)) {
                    err(cx, F, p, 'needs a case without "with" in things.json at ' + id + '.verbs.' + id);
                }
            }
        });
        if (s.endings !== undefined) idList(cx, F, 'endings', s.endings, false);
        if (s.grades !== undefined && !isObj(s.grades)) err(cx, F, 'grades', 'must be an object');
        if (s.music !== undefined) {
            if (!isObj(s.music)) err(cx, F, 'music', 'must be an object');
            else {
                const keys = Object.keys(s.music);
                if (keys.length > MAX_SONGS) err(cx, F, 'music', 'has ' + keys.length + ' songs, at most ' + MAX_SONGS);
                keys.forEach((k) => {
                    if (!isId(k)) err(cx, F, at('music', k), 'invalid cue id ' + q(k));
                    if (typeof s.music[k] !== 'string' || !SONG_FILE_RE.test(s.music[k])) {
                        err(cx, F, at('music', k), 'must be a file like audio/name.ogg');
                    }
                });
            }
        }
        if (s.synth !== undefined && typeof s.synth !== 'string' && !isObj(s.synth)) err(cx, F, 'synth', 'must be a string or an object');
    }

    function exitMap(cx, path, v, allowNull) {
        eachKey(cx, 'places', path, v, (p, ex) => {
            if (allowNull && ex === null) return;
            if (!isObj(ex)) { err(cx, 'places', p, 'exit must be an object with to'); return; }
            ref(cx, 'places', at(p, 'to'), cx.places, 'place', ex.to);
            optCond(cx, 'places', at(p, 'when'), ex.when);
            optCost(cx, 'places', at(p, 'cost'), ex.cost);
        });
    }

    function presence(cx, path, v, known, kind) {
        if (v === undefined) return;
        if (!Array.isArray(v)) { err(cx, 'places', path, 'must be an array'); return; }
        v.forEach((x, i) => {
            const p = at(path, i);
            if (typeof x === 'string') {
                ref(cx, 'places', p, known, kind, x);
            } else if (isObj(x)) {
                ref(cx, 'places', at(p, 'id'), known, kind, x.id);
                optCond(cx, 'places', at(p, 'when'), x.when);
            } else {
                err(cx, 'places', p, 'must be an id or { id, when }');
            }
        });
    }

    function verbTarget(cx, id) {
        const verbs = cx.src.story.verbs;
        return hasOwn(verbs, id) && isObj(verbs[id]) ? verbs[id].target : null;
    }

    // A story verb with target 'none' takes its cases from the things entry of the same id; that entry is no place content.
    function verbEntries(cx, path, v) {
        if (!Array.isArray(v)) return;
        v.forEach((x, i) => {
            const id = typeof x === 'string' ? x : (isObj(x) ? x.id : undefined);
            if (typeof id === 'string' && verbTarget(cx, id) === 'none') {
                err(cx, 'places', at(path, i), 'thing ' + id + ' is the entry of a story verb and cannot stand in a place');
            }
        });
    }

    function checkPlaces(cx) {
        const F = 'places';
        eachKey(cx, F, '', cx.src.places, (p, pl) => {
            if (!isObj(pl)) { err(cx, F, p, 'must be an object'); return; }
            optString(cx, F, at(p, 'image'), pl.image);
            optCond(cx, F, at(p, 'open'), pl.open);
            exitMap(cx, at(p, 'exits'), pl.exits, false);
            presence(cx, at(p, 'things'), pl.things, cx.things, 'thing');
            verbEntries(cx, at(p, 'things'), pl.things);
            presence(cx, at(p, 'people'), pl.people, cx.people, 'person');
            if (pl.sprites !== undefined && (!Array.isArray(pl.sprites) || pl.sprites.some((s) => !isObj(s)))) {
                err(cx, F, at(p, 'sprites'), 'must be an array of objects');
            }
            strings(cx, F, at(p, 'fx'), pl.fx);
            optString(cx, F, at(p, 'ambience'), pl.ambience);
            eachItem(cx, F, at(p, 'variants'), pl.variants, (vp, v) => {
                optCond(cx, F, at(vp, 'when'), v.when);
                optString(cx, F, at(vp, 'image'), v.image);
                optBool(cx, F, at(vp, 'text'), v.text);
                exitMap(cx, at(vp, 'exits'), v.exits, true);
                presence(cx, at(vp, 'things'), v.things, cx.things, 'thing');
                verbEntries(cx, at(vp, 'things'), v.things);
                presence(cx, at(vp, 'people'), v.people, cx.people, 'person');
            });
        });
    }

    function caseOf(cx, file, path, c) {
        if (!isObj(c)) { err(cx, file, path, 'case must be an object'); return; }
        optCond(cx, file, at(path, 'when'), c.when);
        if (c.with !== undefined) ref(cx, file, at(path, 'with'), cx.items, 'item', c.with);
        optCost(cx, file, at(path, 'cost'), c.cost);
        optEffects(cx, file, at(path, 'do'), c.do);
        if (c.say !== undefined && !isId(c.say)) err(cx, file, at(path, 'say'), 'invalid id ' + q(c.say));
    }

    function verbCases(cx, file, id, verbs) {
        const kind = file === 'people' ? 'person' : verbTarget(cx, id) === 'none' ? 'none' : 'thing';
        eachKey(cx, file, at(id, 'verbs'), verbs, (p, list, verb) => {
            if (!cx.verbs.has(verb)) err(cx, file, p, 'unknown verb ' + q(verb));
            const target = verbTarget(cx, verb);
            if (target === 'none' && (kind !== 'none' || id !== verb)) {
                err(cx, file, p, 'targetless verb belongs in things.json at ' + verb + '.verbs.' + verb);
            } else if (target && target !== kind) {
                err(cx, file, p, 'verb requires a ' + target + ' target');
            }
            if (!Array.isArray(list)) { err(cx, file, p, 'must be an array of cases'); return; }
            list.forEach((c, i) => caseOf(cx, file, at(p, i), c));
        });
    }

    function checkThings(cx) {
        eachKey(cx, 'things', '', cx.src.things, (p, t) => {
            if (!isObj(t)) { err(cx, 'things', p, 'must be an object'); return; }
            verbCases(cx, 'things', p, t.verbs);
        });
    }

    function checkPeople(cx) {
        const F = 'people';
        eachKey(cx, F, '', cx.src.people, (p, pr) => {
            if (!isObj(pr)) { err(cx, F, p, 'must be an object'); return; }
            optString(cx, F, at(p, 'sheet'), pr.sheet);
            ref(cx, F, at(p, 'dialogue'), cx.trees, 'dialogue tree', pr.dialogue);
            if (pr.ai !== undefined) ref(cx, F, at(p, 'ai'), cx.persons, 'ai person', pr.ai);
            verbCases(cx, F, p, pr.verbs);
        });
    }

    function checkDialogue(cx) {
        const F = 'dialogue';
        eachKey(cx, F, '', cx.src.dialogue, (p, tree) => {
            if (!isObj(tree)) { err(cx, F, p, 'must be an object'); return; }
            if (tree.greet !== undefined) {
                if (!Array.isArray(tree.greet)) {
                    err(cx, F, at(p, 'greet'), 'must be an array');
                } else {
                    tree.greet.forEach((g, i) => {
                        const gp = at(at(p, 'greet'), i);
                        if (!isObj(g)) { err(cx, F, gp, 'must be an object'); return; }
                        optCond(cx, F, at(gp, 'when'), g.when);
                        if (!isId(g.say)) err(cx, F, at(gp, 'say'), 'invalid id ' + q(g.say));
                    });
                }
            }
            eachItem(cx, F, at(p, 'topics'), tree.topics, (tp, t) => {
                optCond(cx, F, at(tp, 'when'), t.when);
                optBool(cx, F, at(tp, 'once'), t.once);
                optCost(cx, F, at(tp, 'cost'), t.cost);
                optInt(cx, F, at(tp, 'lines'), t.lines, 0);
                optEffects(cx, F, at(tp, 'do'), t.do);
                // lines 0 is a silent topic (a person who does not speak the players' language): it must play a beat.
                if (t.lines === 0 && !(Array.isArray(t.do) && t.do.some((e) => isObj(e) && e.beat !== undefined))) {
                    err(cx, F, at(tp, 'lines'), 'a topic with no lines must play a beat');
                }
            });
        });
    }

    function checkBeats(cx) {
        const F = 'beats';
        eachKey(cx, F, '', cx.src.beats, (p, b) => {
            if (!isObj(b)) { err(cx, F, p, 'must be an object'); return; }
            optInt(cx, F, at(p, 'lines'), b.lines, 0);
            if (b.scene !== undefined) {
                if (!isObj(b.scene)) {
                    err(cx, F, at(p, 'scene'), 'must be an object');
                } else {
                    optString(cx, F, at(p, 'scene.image'), b.scene.image);
                    optString(cx, F, at(p, 'scene.music'), b.scene.music);
                }
            }
            optEffects(cx, F, at(p, 'do'), b.do);
            eachItem(cx, F, at(p, 'choices'), b.choices, (cp, c) => {
                optCond(cx, F, at(cp, 'when'), c.when);
                optCost(cx, F, at(cp, 'cost'), c.cost);
                optEffects(cx, F, at(cp, 'do'), c.do);
            });
        });
    }

    function checkRules(cx) {
        const F = 'rules';
        eachItem(cx, F, '', cx.src.rules, (p, r) => {
            if (r.when === undefined) err(cx, F, at(p, 'when'), 'missing condition');
            else cond(cx, F, at(p, 'when'), r.when);
            if (r.do === undefined) err(cx, F, at(p, 'do'), 'missing effects');
            else effects(cx, F, at(p, 'do'), r.do);
            optBool(cx, F, at(p, 'once'), r.once);
        });
    }

    function checkWindows(cx) {
        const F = 'windows';
        eachKey(cx, F, '', cx.src.windows, (p, w) => {
            if (!isObj(w)) { err(cx, F, p, 'must be an object'); return; }
            if (w.trigger !== undefined && TRIGGERS.indexOf(w.trigger) < 0) err(cx, F, at(p, 'trigger'), 'must be one of ' + TRIGGERS.join(', '));
            if ((w.trigger === undefined || w.trigger === 'enter') && !listOf(w.at).length) {
                err(cx, F, at(p, 'at'), 'enter windows need at least one place');
            } else refList(cx, F, at(p, 'at'), w.at, cx.places, 'place');
            optCond(cx, F, at(p, 'when'), w.when);
            optInt(cx, F, at(p, 'instances'), w.instances, 1);
            optInt(cx, F, at(p, 'cooldown'), w.cooldown, 0);
            strings(cx, F, at(p, 'reads'), w.reads);
            refList(cx, F, at(p, 'cast'), w.cast, cx.people, 'person');
            strings(cx, F, at(p, 'images'), w.images);
            strings(cx, F, at(p, 'sprites'), w.sprites);
            eachKey(cx, F, at(p, 'bundles'), w.bundles, (bp, list) => effects(cx, F, bp, list));
            optInt(cx, F, at(p, 'maxWords'), w.maxWords, 1);
            const bundles = isObj(w.bundles) ? w.bundles : {};
            if (!Array.isArray(w.fallbacks)) { err(cx, F, at(p, 'fallbacks'), 'must be an array'); return; }
            const need = Math.max(2, isInt(w.instances, 1) ? w.instances : 1);
            if (w.fallbacks.length < need) {
                err(cx, F, at(p, 'fallbacks'), 'needs at least ' + need + ' fallbacks, has ' + w.fallbacks.length);
            }
            eachItem(cx, F, at(p, 'fallbacks'), w.fallbacks, (fp, f) => {
                optCond(cx, F, at(fp, 'when'), f.when);
                optInt(cx, F, at(fp, 'lines'), f.lines, 1);
                eachItem(cx, F, at(fp, 'options'), f.options, (op, o) => {
                    if (o.bundle !== undefined && o.bundle !== null && !hasOwn(bundles, o.bundle)) {
                        err(cx, F, at(op, 'bundle'), 'unknown bundle ' + q(o.bundle));
                    }
                });
            });
        });
    }

    function unlock(cx, path, u) {
        const m = typeof u === 'string' ? /^(beat|flag|topic):(.+)$/.exec(u) : null;
        let ok = !!m;
        if (m && m[1] === 'beat') ok = cx.beats.has(m[2]);
        if (m && m[1] === 'flag') ok = isId(m[2]);
        if (m && m[1] === 'topic') ok = topicKnown(cx, m[2]);
        if (!ok) err(cx, 'ai', path, 'invalid unlockedBy ' + q(u) + ' (beat:<id>, flag:<id> or topic:<tree>.<id> that exists)');
    }

    function facts(cx, path, v) {
        if (v === undefined) return;
        if (!Array.isArray(v)) { err(cx, 'ai', path, 'must be an array'); return; }
        v.forEach((f, i) => {
            const p = at(path, i);
            if (!isObj(f)) { err(cx, 'ai', p, 'must be an object with fact'); return; }
            if (typeof f.fact !== 'string' || !f.fact) err(cx, 'ai', at(p, 'fact'), 'must be a non-empty string');
            if (f.unlockedBy !== undefined) unlock(cx, at(p, 'unlockedBy'), f.unlockedBy);
        });
    }

    function checkAi(cx) {
        const a = cx.src.ai;
        const F = 'ai';
        optString(cx, F, 'tone', a.tone);
        strings(cx, F, 'world', a.world);
        eachKey(cx, F, 'persons', a.persons, (p, pr) => {
            if (!isObj(pr)) { err(cx, F, p, 'must be an object'); return; }
            optString(cx, F, at(p, 'persona'), pr.persona);
            facts(cx, at(p, 'knows'), pr.knows);
            eachKey(cx, F, at(p, 'talkBundles'), pr.talkBundles, (bp, list) => effects(cx, F, bp, list));
            if (pr.topics !== undefined) idList(cx, F, at(p, 'topics'), pr.topics, false);
            eachKey(cx, F, at(p, 'fragments'), pr.fragments, (fp, fr) => {
                if (!isObj(fr)) { err(cx, F, fp, 'must be an object'); return; }
                optString(cx, F, at(fp, 'has'), fr.has);
                optString(cx, F, at(fp, 'lacks'), fr.lacks);
            });
        });
        eachKey(cx, F, 'windows', a.windows, (p, w, id) => {
            ref(cx, F, p, cx.windows, 'window', id);
            if (!isObj(w)) { err(cx, F, p, 'must be an object'); return; }
            optString(cx, F, at(p, 'purpose'), w.purpose);
            optString(cx, F, at(p, 'brief'), w.brief);
        });
        facts(cx, 'secrets', a.secrets);
    }

    function run(files, errs) {
        const src = isObj(files) ? files : {};
        FILES.forEach((name) => {
            const v = src[name];
            const wantArray = name === 'rules';
            if (v === undefined) errs.push(name + '.json: (root): missing file');
            else if (wantArray ? !Array.isArray(v) : !isObj(v)) errs.push(name + '.json: (root): must be ' + (wantArray ? 'an array' : 'an object'));
        });
        if (errs.length) return;
        const cx = index(src, errs);
        checkStory(cx);
        checkPlaces(cx);
        checkThings(cx);
        checkPeople(cx);
        checkDialogue(cx);
        checkBeats(cx);
        checkRules(cx);
        checkWindows(cx);
        checkAi(cx);
        // A pool member gains an inventory look command only if declared as an item or granted by an effect.
        cx.things.forEach(id => {
            if (verbTarget(cx, id) === 'none') return;
            if (cx.people.has(id)) err(cx, 'things', id, 'look:' + id + ' also names a person');
            if (cx.inventory.has(id)) err(cx, 'things', id, 'look:' + id + ' also names an inventory item');
        });
        cx.people.forEach(id => {
            if (cx.inventory.has(id)) err(cx, 'people', id, 'look:' + id + ' also names an inventory item');
        });
    }

    function check(files) {
        const errs = [];
        try {
            run(files, errs);
        } catch (e) {
            errs.push('pack: (root): check failed: ' + (e && e.message ? e.message : String(e)));
        }
        return errs;
    }

    SG.packSchema = { FILES: FILES, CONDITIONS: CONDITIONS, EFFECTS: EFFECTS, check: check };
})(typeof window !== 'undefined' ? window : globalThis);
