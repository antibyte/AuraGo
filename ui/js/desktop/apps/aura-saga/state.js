/* AuraSaga state: initial state, normalisation of loaded state and the AI digest. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const CHRONICLE_MAX = 12;
    const CHRONICLE_CHARS = 140;

    function hasOwn(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function list(v) {
        return Array.isArray(v) ? v : [];
    }

    function isCount(v) {
        return Number.isInteger(v) && v >= 0;
    }

    function uniq(arr) {
        const out = [];
        arr.forEach((x) => { if (out.indexOf(x) < 0) out.push(x); });
        return out;
    }

    function initial(pack, seed) {
        const s = pack.story;
        const meters = {};
        Object.keys(s.meters).forEach((id) => { meters[id] = s.meters[id].start; });
        const sets = {};
        Object.keys(s.sets).forEach((id) => { sets[id] = []; });
        const slots = {};
        Object.keys(s.slots).forEach((id) => { slots[id] = []; });
        return {
            v: SG.VERSION, story: pack.id,
            seed: typeof seed === 'string' ? seed : String(seed === undefined || seed === null ? '' : seed),
            turns: 0, place: s.start.place, chapter: 0, phase: 0,
            flags: {}, meters: meters, items: [], sets: sets, slots: slots, records: {},
            visited: {}, seen: {}, journal: [], chronicle: [], windows: {},
            talk: null, beat: null, queue: [], pending: [], ending: null
        };
    }

    function split2(id) {
        const i = id.indexOf('.');
        return i > 0 ? [id.slice(0, i), id.slice(i + 1)] : [null, null];
    }

    // `talk:<person>.<bundle>`: the person has an `ai` reference. The bundle must exist only when the talk bundles
    // of that persona are loaded; with missing AI data the key stays, so a save never changes because of it.
    function talkOk(pack, id) {
        const parts = split2(id);
        if (!parts[0] || !hasOwn(pack.people, parts[0])) return false;
        const ref = pack.people[parts[0]].ai;
        if (typeof ref !== 'string') return false;
        const persons = pack.ai && pack.ai.persons;
        const persona = hasOwn(persons, ref) ? persons[ref] : null;
        const bundles = hasOwn(persona, 'talkBundles') ? persona.talkBundles : null;
        return !bundles || Object.keys(bundles).length === 0 || hasOwn(bundles, parts[1]);
    }

    function seenOk(pack, key) {
        const m = /^(beat|topic|window|rule|fallback|talk):([a-z0-9_.]+)$/.exec(key);
        if (!m) return false;
        const id = m[2];
        if (m[1] === 'talk') return talkOk(pack, id);
        if (m[1] === 'beat') return hasOwn(pack.beats, id);
        if (m[1] === 'window') return hasOwn(pack.windows, id);
        if (m[1] === 'rule') return pack.rules.some((r) => r.id === id);
        const parts = split2(id);
        if (m[1] === 'topic') {
            return hasOwn(pack.dialogue, parts[0]) && pack.dialogue[parts[0]].topics.some((t) => t.id === parts[1]);
        }
        return hasOwn(pack.windows, parts[0]) && pack.windows[parts[0]].fallbacks.some((f) => f.id === parts[1]);
    }

    function itemIds(story) {
        const ids = story.items.slice();
        Object.keys(story.slots).forEach((k) => {
            story.slots[k].pool.forEach((id) => { if (ids.indexOf(id) < 0) ids.push(id); });
        });
        return ids;
    }

    function normalise(pack, raw) {
        const isObj = SG.util.isObj;
        const r = isObj(raw) ? raw : {};
        const s = pack.story;
        const out = initial(pack, typeof r.seed === 'string' ? r.seed : '');
        if (isCount(r.turns)) out.turns = r.turns;
        if (typeof r.place === 'string' && hasOwn(pack.places, r.place)) out.place = r.place;
        if (Number.isInteger(r.chapter) && r.chapter >= 0 && r.chapter < s.chapters.length) {
            out.chapter = r.chapter;
            if (Number.isInteger(r.phase) && r.phase >= 0 && r.phase < s.chapters[r.chapter].phases.length) out.phase = r.phase;
        }
        if (isObj(r.flags)) {
            Object.keys(r.flags).forEach((k) => { if (SG.util.isId(k) && r.flags[k] === true) out.flags[k] = true; });
        }
        if (isObj(r.meters)) {
            Object.keys(s.meters).forEach((id) => {
                const v = r.meters[id];
                const def = s.meters[id];
                if (typeof v === 'number' && Number.isFinite(v)) out.meters[id] = SG.util.clamp(v, def.min, def.max);
            });
        }
        const items = itemIds(s);
        out.items = uniq(list(r.items).filter((id) => items.indexOf(id) >= 0));
        if (isObj(r.sets)) {
            Object.keys(s.sets).forEach((id) => {
                out.sets[id] = uniq(list(r.sets[id]).filter((m) => s.sets[id].indexOf(m) >= 0));
            });
        }
        if (isObj(r.slots)) {
            Object.keys(s.slots).forEach((id) => {
                const def = s.slots[id];
                out.slots[id] = uniq(list(r.slots[id]).filter((x) => def.pool.indexOf(x) >= 0)).slice(0, def.cap);
            });
        }
        if (isObj(r.records)) {
            Object.keys(r.records).forEach((e) => {
                if (hasOwn(s.records, e) && s.records[e].indexOf(r.records[e]) >= 0) out.records[e] = r.records[e];
            });
        }
        if (isObj(r.visited)) {
            Object.keys(r.visited).forEach((p) => { if (hasOwn(pack.places, p) && r.visited[p]) out.visited[p] = true; });
        }
        if (isObj(r.seen)) {
            Object.keys(r.seen).forEach((k) => { if (r.seen[k] && seenOk(pack, k)) out.seen[k] = true; });
        }
        out.journal = uniq(list(r.journal).filter((x) => typeof x === 'string' && x.length <= 120 && /^[a-z0-9_.]+$/.test(x))).slice(-400);
        out.chronicle = list(r.chronicle).filter((x) => typeof x === 'string')
            .map((x) => SG.util.plainLine(x, CHRONICLE_CHARS)).filter((x) => x).slice(-CHRONICLE_MAX);
        if (isObj(r.windows)) {
            Object.keys(r.windows).forEach((id) => {
                const w = r.windows[id];
                if (hasOwn(pack.windows, id) && isObj(w) && isCount(w.played)) {
                    out.windows[id] = { played: w.played, last: Number.isInteger(w.last) ? w.last : 0 };
                }
            });
        }
        if (isObj(r.talk) && typeof r.talk.person === 'string' && hasOwn(pack.people, r.talk.person)) {
            out.talk = { person: r.talk.person };
        }
        if (isObj(r.beat) && typeof r.beat.id === 'string' && hasOwn(pack.beats, r.beat.id)) out.beat = { id: r.beat.id };
        out.queue = list(r.queue).filter((id) => typeof id === 'string' && hasOwn(pack.beats, id));
        out.pending = ['enter', 'phase'].filter((k) => list(r.pending).indexOf(k) >= 0);
        if (typeof r.ending === 'string' && s.endings.indexOf(r.ending) >= 0) out.ending = r.ending;
        return out;
    }

    function chapterId(pack, state) {
        const ch = pack.story.chapters[state.chapter];
        return ch ? ch.id : null;
    }

    function phaseId(pack, state) {
        const ch = pack.story.chapters[state.chapter];
        return ch && typeof ch.phases[state.phase] === 'string' ? ch.phases[state.phase] : null;
    }

    function digest(pack, state) {
        const keys = (o) => Object.keys(o && typeof o === 'object' ? o : {}).sort();
        const meters = {};
        keys(state.meters).forEach((k) => { meters[k] = state.meters[k]; });
        const sets = {};
        keys(state.sets).forEach((k) => { sets[k] = list(state.sets[k]).slice().sort(); });
        const slots = {};
        keys(state.slots).forEach((k) => { slots[k] = list(state.slots[k]).slice().sort(); });
        const records = {};
        keys(state.records).forEach((k) => { records[k] = state.records[k]; });
        return {
            place: state.place,
            chapter: chapterId(pack, state),
            phase: phaseId(pack, state),
            meters: meters,
            flags: keys(state.flags).filter((k) => state.flags[k]),
            items: list(state.items).slice().sort(),
            sets: sets,
            slots: slots,
            records: records,
            seen: keys(state.seen).filter((k) => state.seen[k]),
            chronicle: list(state.chronicle).slice()
        };
    }

    SG.state = { initial: initial, normalise: normalise, digest: digest, chapterId: chapterId, phaseId: phaseId };
})(typeof window !== 'undefined' ? window : globalThis);
