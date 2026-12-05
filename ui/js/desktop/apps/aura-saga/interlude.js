/* AuraSaga interlude: AI-window play through the hand-written fallbacks. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    function empty() {
        return { bundle: null, fallback: null, fact: null };
    }

    // `ai` is the seam for the AI phase and is always null here: the hand-written fallback plays.
    // Returns null when the window is unknown or no fallback holds.
    function open(pack, state, windowId, instance, ai) {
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
            const text = SG.text.lookup(lang && lang.tables, o.label.key);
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
            fact: null
        };
    }

    SG.interlude = { open: open, commands: commands, names: names, choice: choice, empty: empty };
})(typeof window !== 'undefined' ? window : globalThis);
