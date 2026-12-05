/* AuraSaga log-core: log entry builders, cleaning a loaded log and the sticky snapshot in the save log. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    // Entry shapes (contract 2.3):
    //   { k: 't', key, sp?, cls? }  story text, sp = speaker person id
    //   { k: 'h', place, variant }  place heading
    //   { k: 'c', s }               command echo
    //   { k: 'u', key, p? }         UI line with flat params
    //   { k: 'm', t, a, b?, c? }    receipt; item (op, id), learn (set, id), slot (slot, op, id),
    //                               record (entry, variant), journal (text key)
    //   { k: 'ai', p: [string], sp?, cls? }  generated paragraphs (1 to 4), sp = speaker person id
    //   { k: 'pres', grade, music, fx, sprites, win }  last entry of a save only
    const LIVE_MAX = 400;
    const SAVE_ENTRIES = 199;
    const SENTENCE_MAX = 200;
    const AI_MAX = 900;
    const AI_PARAGRAPHS = 4;
    const PARAM_MAX = 6;
    const CLASSES = ['line', 'desc', 'speech', 'beat', 'window', 'journal', 'refuse', 'sys', 'echo', 'mark', 'ending'];
    const MARKS = ['item', 'learn', 'slot', 'record', 'journal'];
    const KEY_RE = /^saga\.([a-z0-9_]+)\.[a-z0-9_.]+$/;
    const PARAM_NAME_RE = /^[a-z][a-z0-9_]{0,39}$/;

    function own(o, k) {
        return o !== null && typeof o === 'object' && typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
    }

    // ---- builders ---------------------------------------------------------------------------

    function text(key, sp, cls) {
        const e = { k: 't', key: key };
        if (sp) e.sp = sp;
        if (cls) e.cls = cls;
        return e;
    }

    function heading(place, variant) {
        return { k: 'h', place: place, variant: variant || null };
    }

    function command(s) {
        return { k: 'c', s: SG.util.plainLine(s, SENTENCE_MAX) };
    }

    function ui(key, params) {
        const e = { k: 'u', key: key };
        if (SG.util.isObj(params)) e.p = SG.util.clone(params);
        return e;
    }

    function mark(t, a, b, c) {
        const e = { k: 'm', t: t, a: a };
        if (b !== undefined) e.b = b;
        if (c !== undefined) e.c = c;
        return e;
    }

    function aiParagraphs(paragraphs) {
        const list = Array.isArray(paragraphs) ? paragraphs : [];
        return list.filter(function (p) { return typeof p === 'string'; })
            .map(function (p) { return SG.util.plainLine(p, AI_MAX); }).filter(Boolean).slice(0, AI_PARAGRAPHS);
    }

    function ai(paragraphs, speaker, cls) {
        const e = { k: 'ai', p: aiParagraphs(paragraphs) };
        if (speaker) e.sp = speaker;
        if (cls) e.cls = cls;
        return e;
    }

    // ---- cleaning ---------------------------------------------------------------------------

    function keyOk(pack, key) {
        if (typeof key !== 'string') return false;
        const m = KEY_RE.exec(key);
        return !!m && (m[1] === 'ui' || m[1] === pack.id);
    }

    function itemIds(pack) {
        const ids = Array.isArray(pack.story.items) ? pack.story.items.slice() : [];
        Object.keys(pack.story.slots).forEach(function (s) { ids.push.apply(ids, pack.story.slots[s].pool || []); });
        return ids;
    }

    function line(v, max) {
        return typeof v === 'string' ? SG.util.plainLine(v, max) : '';
    }

    function cleanParams(raw) {
        if (!SG.util.isObj(raw)) return null;
        const keys = Object.keys(raw);
        if (keys.length > PARAM_MAX) return null;
        const out = {};
        for (let i = 0; i < keys.length; i += 1) {
            const v = raw[keys[i]];
            if (!PARAM_NAME_RE.test(keys[i])) return null;
            if (typeof v === 'number' && Number.isFinite(v)) out[keys[i]] = v;
            else if (typeof v === 'string') out[keys[i]] = SG.util.plainLine(v, SENTENCE_MAX);
            else return null;
        }
        return out;
    }

    function cleanMark(pack, e) {
        const story = pack.story;
        const t = e.t;
        if (MARKS.indexOf(t) < 0) return null;
        if (t === 'item') {
            return (e.a === 'give' || e.a === 'take') && itemIds(pack).indexOf(e.b) >= 0 ? { k: 'm', t: t, a: e.a, b: e.b } : null;
        }
        if (t === 'learn') {
            return own(story.sets, e.a) && story.sets[e.a].indexOf(e.b) >= 0 ? { k: 'm', t: t, a: e.a, b: e.b } : null;
        }
        if (t === 'slot') {
            const pool = own(story.slots, e.a) ? story.slots[e.a].pool || [] : [];
            return (e.b === 'put' || e.b === 'remove') && pool.indexOf(e.c) >= 0 ? { k: 'm', t: t, a: e.a, b: e.b, c: e.c } : null;
        }
        if (t === 'record') {
            return own(story.records, e.a) && story.records[e.a].indexOf(e.b) >= 0 ? { k: 'm', t: t, a: e.a, b: e.b } : null;
        }
        const m = typeof e.a === 'string' ? KEY_RE.exec(e.a) : null;
        return m && m[1] === pack.id && e.a.indexOf('saga.' + pack.id + '.journal.') === 0 ? { k: 'm', t: t, a: e.a } : null;
    }

    function cleanEntry(pack, e) {
        if (e.k === 't') {
            if (!keyOk(pack, e.key)) return null;
            const out = { k: 't', key: e.key };
            if (e.sp !== undefined) {
                if (!own(pack.people, e.sp)) return null;
                out.sp = e.sp;
            }
            if (e.cls !== undefined) {
                if (CLASSES.indexOf(e.cls) < 0) return null;
                out.cls = e.cls;
            }
            return out;
        }
        if (e.k === 'ai') {
            const p = Array.isArray(e.p) && e.p.length <= AI_PARAGRAPHS && e.p.every(function (x) { return typeof x === 'string'; })
                ? aiParagraphs(e.p) : [];
            if (!p.length) return null;
            const out = { k: 'ai', p: p };
            if (e.sp !== undefined) {
                if (!own(pack.people, e.sp)) return null;
                out.sp = e.sp;
            }
            if (e.cls !== undefined) {
                if (CLASSES.indexOf(e.cls) < 0) return null;
                out.cls = e.cls;
            }
            return out;
        }
        if (e.k === 'h') {
            if (!own(pack.places, e.place)) return null;
            const v = e.variant === null || e.variant === undefined ? null : e.variant;
            if (v !== null && !pack.places[e.place].variants.some(function (x) { return x.id === v; })) return null;
            return { k: 'h', place: e.place, variant: v };
        }
        if (e.k === 'c') {
            const s = line(e.s, SENTENCE_MAX);
            return s ? { k: 'c', s: s } : null;
        }
        if (e.k === 'u') {
            if (!keyOk(pack, e.key)) return null;
            const out = { k: 'u', key: e.key };
            if (e.p !== undefined) {
                const p = cleanParams(e.p);
                if (!p) return null;
                out.p = p;
            }
            return out;
        }
        if (e.k === 'm') return cleanMark(pack, e);
        return null;
    }

    function cleanWin(pack, raw) {
        if (!SG.util.isObj(raw) || !own(pack.windows, raw.id)) return null;
        const max = pack.windows[raw.id].instances;
        if (!Number.isInteger(raw.instance) || raw.instance < 1 || raw.instance > max) return null;
        return { id: raw.id, instance: raw.instance };
    }

    // `win` is checked against the pack only; the caller checks it against the loaded state (instances left).
    function clean(pack, list) {
        const src = Array.isArray(list) ? list : [];
        let pres = null;
        const entries = [];
        src.forEach(function (e) {
            if (!SG.util.isObj(e)) return;
            if (e.k === 'pres') { pres = e; return; }
            const c = cleanEntry(pack, e);
            if (c) entries.push(c);
        });
        return {
            entries: entries.slice(-LIVE_MAX),
            sticky: pres ? SG.scene.cleanSticky(pack, pres) : SG.scene.emptySticky(),
            win: pres ? cleanWin(pack, pres.win) : null
        };
    }

    // The last 199 entries and one final `pres` entry, so saveCore's slice(-200) keeps the snapshot.
    function forSave(entries, sticky, win) {
        const list = (Array.isArray(entries) ? entries : []).filter(function (e) {
            return SG.util.isObj(e) && e.k !== 'pres';
        }).slice(-SAVE_ENTRIES);
        const s = SG.util.isObj(sticky) ? sticky : SG.scene.emptySticky();
        const w = SG.util.isObj(win) && typeof win.id === 'string' && Number.isInteger(win.instance)
            ? { id: win.id, instance: win.instance } : null;
        const out = SG.util.clone(list);
        out.push({
            k: 'pres',
            grade: typeof s.grade === 'string' ? s.grade : null,
            music: typeof s.music === 'string' ? s.music : null,
            fx: Array.isArray(s.fx) ? s.fx.slice() : [],
            sprites: Array.isArray(s.sprites) ? s.sprites.slice() : [],
            win: w
        });
        return out;
    }

    SG.logCore = {
        LIVE_MAX: LIVE_MAX, text: text, heading: heading, command: command, ui: ui, mark: mark, ai: ai,
        clean: clean, forSave: forSave
    };
})(typeof window !== 'undefined' ? window : globalThis);
