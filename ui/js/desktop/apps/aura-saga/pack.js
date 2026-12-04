/* AuraSaga pack: build a frozen, normalised story pack and its text keys. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    function orNull(v) { return v === undefined ? null : v; }
    function obj(v) { return SG.util.isObj(v) ? v : {}; }
    function arr(v) { return Array.isArray(v) ? v : []; }
    function int(v, fallback) { return Number.isInteger(v) ? v : fallback; }
    function str(v) { return typeof v === 'string' ? v : ''; }

    function mapObj(o, fn) {
        const src = obj(o);
        const out = {};
        Object.keys(src).forEach((k) => { out[k] = fn(src[k], k); });
        return out;
    }

    function normCase(c) {
        return {
            when: orNull(c.when), with: orNull(c.with), cost: orNull(c.cost), do: arr(c.do),
            say: typeof c.say === 'string' ? c.say : 'default'
        };
    }

    function normVerbs(verbs) {
        return mapObj(verbs, (cases) => arr(cases).map(normCase));
    }

    function normExit(e) {
        return { to: e.to, when: orNull(e.when), cost: orNull(e.cost) };
    }

    function normPresence(list) {
        return arr(list).map((x) => (typeof x === 'string' ? { id: x, when: null } : { id: x.id, when: orNull(x.when) }));
    }

    function normVariant(v) {
        const out = Object.assign({}, v, { when: orNull(v.when), text: v.text === true });
        if (v.exits !== undefined) out.exits = mapObj(v.exits, (e) => (e === null ? null : normExit(e)));
        if (v.things !== undefined) out.things = normPresence(v.things);
        if (v.people !== undefined) out.people = normPresence(v.people);
        return out;
    }

    function normPlace(p) {
        return Object.assign({}, p, {
            image: orNull(p.image), open: orNull(p.open), exits: mapObj(p.exits, normExit),
            things: normPresence(p.things), people: normPresence(p.people), variants: arr(p.variants).map(normVariant)
        });
    }

    function normStory(s) {
        return Object.assign({}, s, {
            start: Object.assign({}, s.start, { beat: orNull(s.start.beat) }),
            meters: obj(s.meters), sets: obj(s.sets), slots: obj(s.slots), items: arr(s.items),
            records: obj(s.records), chapters: arr(s.chapters), verbs: obj(s.verbs), endings: arr(s.endings)
        });
    }

    function normTree(t) {
        return Object.assign({}, t, {
            greet: arr(t.greet).map((g) => ({ when: orNull(g.when), say: g.say })),
            topics: arr(t.topics).map((tp) => ({
                id: tp.id, when: orNull(tp.when), once: tp.once === true, cost: orNull(tp.cost),
                lines: int(tp.lines, 1), do: arr(tp.do)
            }))
        });
    }

    function normBeat(b) {
        return Object.assign({}, b, {
            lines: int(b.lines, 0), scene: orNull(b.scene), do: arr(b.do),
            choices: arr(b.choices).map((c) => ({ id: c.id, when: orNull(c.when), cost: orNull(c.cost), do: arr(c.do) }))
        });
    }

    function normRule(r) {
        return { id: r.id, when: orNull(r.when), do: arr(r.do), once: r.once !== false };
    }

    function normWindow(w) {
        return Object.assign({}, w, {
            trigger: w.trigger || 'enter', at: arr(w.at), when: orNull(w.when), instances: int(w.instances, 1),
            cooldown: int(w.cooldown, 0), reads: arr(w.reads), cast: arr(w.cast), images: arr(w.images),
            sprites: arr(w.sprites), bundles: obj(w.bundles), maxWords: int(w.maxWords, 140),
            fallbacks: arr(w.fallbacks).map((f) => ({
                id: f.id, when: orNull(f.when), lines: int(f.lines, 1),
                options: arr(f.options).map((o) => ({ id: o.id, bundle: orNull(o.bundle) }))
            }))
        });
    }

    function normFact(f) {
        return { fact: f.fact, unlockedBy: orNull(f.unlockedBy) };
    }

    function normAi(a) {
        return Object.assign({}, a, {
            tone: str(a.tone), world: arr(a.world),
            persons: mapObj(a.persons, (p) => Object.assign({}, p, {
                persona: str(p.persona), knows: arr(p.knows).map(normFact), talkBundles: obj(p.talkBundles),
                topics: arr(p.topics), fragments: obj(p.fragments)
            })),
            windows: obj(a.windows), secrets: arr(a.secrets).map(normFact)
        });
    }

    function build(files) {
        const errors = SG.packSchema.check(files);
        if (errors.length) throw new Error(errors.join('\n'));
        const f = SG.util.clone(files);
        const story = normStory(f.story);
        return SG.util.deepFreeze({
            id: story.id,
            v: story.v,
            story: story,
            places: mapObj(f.places, normPlace),
            things: mapObj(f.things, (t) => Object.assign({}, t, { verbs: normVerbs(t.verbs) })),
            people: mapObj(f.people, (p) => Object.assign({}, p, { sheet: orNull(p.sheet), ai: orNull(p.ai), verbs: normVerbs(p.verbs) })),
            dialogue: mapObj(f.dialogue, normTree),
            beats: mapObj(f.beats, normBeat),
            rules: f.rules.map(normRule),
            windows: mapObj(f.windows, normWindow),
            ai: normAi(f.ai)
        });
    }

    function textKey(pack, ...parts) {
        return 'saga.' + pack.id + '.' + parts.join('.');
    }

    SG.pack = { build: build, textKey: textKey };
})(typeof window !== 'undefined' ? window : globalThis);
