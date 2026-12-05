/* AuraSaga interlude: the view of an AI window, generated or hand-written fallback. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    function empty() {
        return { bundle: null, fallback: null, fact: null };
    }

    // The view of a validated AI window value (it carries `id`); options get the ids o1, o2.
    function aiView(windowId, instance, ai) {
        const lines = (Array.isArray(ai.paragraphs) ? ai.paragraphs : []).map(function (text, n) { return { text: text, n: n }; });
        const options = (Array.isArray(ai.options) ? ai.options : []).map(function (o, i) {
            return { id: 'o' + (i + 1), label: { text: o.label }, bundle: typeof o.bundle === 'string' ? o.bundle : null };
        });
        return {
            window: windowId, instance: instance, source: 'ai', fallback: null, aiId: ai.id,
            lines: lines, options: options,
            fact: typeof ai.fact === 'string' ? ai.fact : null,
            image: typeof ai.image === 'string' ? ai.image : null,
            sprites: Array.isArray(ai.sprites) ? ai.sprites.slice() : [],
            grade: typeof ai.grade === 'string' ? ai.grade : null,
            continueOnly: options.length === 0
        };
    }

    // With a validated window value in `ai` the generated view plays; with null the hand-written fallback does.
    // Returns null when the window is unknown or no fallback holds.
    function open(pack, state, windowId, instance, ai) {
        if (ai && typeof ai === 'object' && Array.isArray(ai.paragraphs) && ai.paragraphs.length) {
            return aiView(windowId, instance, ai);
        }
        const fb = SG.director.pickFallback(pack, state, windowId);
        if (!fb) return null;
        const lines = [];
        for (let n = 1; n <= fb.lines; n += 1) {
            lines.push({ key: SG.pack.textKey(pack, 'window', windowId, fb.id, n) });
        }
        const options = fb.options.map(function (o) {
            return {
                id: o.id,
                label: { key: SG.pack.textKey(pack, 'window', windowId, fb.id, 'opt', o.id) },
                bundle: o.bundle || null
            };
        });
        return {
            window: windowId, instance: instance, source: 'fallback', fallback: fb.id,
            lines: lines, options: options, fact: null, continueOnly: options.length === 0
        };
    }

    function commands(view) {
        const options = view && Array.isArray(view.options) ? view.options : [];
        return options.map(function (o) {
            return { id: 'choose:' + o.id, verb: 'choose', choice: o.id, cost: null, enabled: true };
        });
    }

    // The parser matches `choose:` ids only against names of the kind `choice`.
    function names(view, lang, pack) {
        const options = view && Array.isArray(view.options) ? view.options : [];
        return options.map(function (o) {
            const text = typeof o.label.text === 'string' ? o.label.text : SG.text.lookup(lang && lang.tables, o.label.key);
            return { kind: 'choice', id: o.id, names: text === null ? [] : [text] };
        });
    }

    // The pick that engine.applyOption takes for an option id; null or an unknown id picks nothing.
    function choice(view, optionId) {
        const options = view && Array.isArray(view.options) ? view.options : [];
        const found = options.filter(function (o) { return o.id === optionId; })[0] || null;
        return {
            bundle: found ? found.bundle : null,
            fallback: view && typeof view.fallback === 'string' ? view.fallback : null,
            fact: view && typeof view.fact === 'string' ? view.fact : null
        };
    }

    SG.interlude = { open: open, commands: commands, names: names, choice: choice, empty: empty };
})(typeof window !== 'undefined' ? window : globalThis);
