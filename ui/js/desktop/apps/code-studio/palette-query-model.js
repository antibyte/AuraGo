// What the text in the field of the command search means, and how results that come late join the list. Pure functions, see
// palette-model.test.cjs.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioPaletteQuery = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const MODES = { '>': 'commands', '@': 'symbols', '#': 'project', ':': 'line' };

    /* ---- The query ---- */

    // '>' commands, '@' symbols of the file, '#' symbols of the project, ':' a line, otherwise files. A place as compilers
    // write it, store.go:44:21, opens the file there.
    function parseQuery(value) {
        const input = String(value || '').replace(/^\s+/, '');
        const mode = MODES[input[0]];
        if (mode === 'line') {
            const place = /^\s*(\d+)\s*(?:[:,]\s*(\d+)?\s*)?$/.exec(input.slice(1));
            return { mode, prefix: ':', text: input.slice(1).trim(), line: place ? Number(place[1]) : 0, column: place && place[2] ? Number(place[2]) : 0 };
        }
        if (mode) return { mode, prefix: input[0], text: input.slice(1).trim(), line: 0, column: 0 };
        let text = input.trim().replace(/^["'`]+|["'`]+$/g, '');
        let line = 0;
        let column = 0;
        const place = /^(\S+?):(\d+)(?::(\d+))?(?::.*)?$/.exec(text) || /^(\S+?)\((\d+)(?:,\s*(\d+))?\)?(?::.*)?$/.exec(text);
        if (place) {
            text = place[1];
            line = Number(place[2]);
            column = Number(place[3] || 0);
        }
        // "store.go:" is on its way to "store.go:44".
        text = text.split(String.fromCharCode(92)).join('/').replace(/^(?:\.\/|\/workspace\/)+/, '').replace(/([^:(])[:(]$/, '$1');
        return { mode: 'files', prefix: '', text, line, column };
    }

    // A sentence for Aura rather than a name.
    function isQuestion(text) {
        const words = String(text || '').trim().split(/\s+/);
        return words.length > 3 || (words.length > 1 && /\?$/.test(text.trim()));
    }

    /* ---- Late results ---- */

    // Files and symbols can arrive after the list is on the screen. Nothing above the chosen row may move then, and the chosen
    // row stays: new rows go behind the ones of their group, a new group comes last, before the one with tail: true. The next
    // letter brings the usual order. When the last group itself is chosen, nothing more is added.
    // groups: [{ id, rows: [{ key }], total, pending, tail }].
    function mergeGroups(shown, fresh, chosenKey) {
        const chosen = shown.findIndex(group => group.rows.some(row => row.key === chosenKey));
        if (chosen < 0) return fresh;
        if (shown[chosen].tail) return shown.map(group => Object.assign({}, group, { pending: false })).filter(group => group.rows.length);
        const merged = shown.map((group, at) => {
            const next = fresh.find(other => other.id === group.id);
            if (!next) return group.pending ? null : group;
            const known = new Set(group.rows.map(row => row.key));
            const added = at < chosen ? [] : next.rows.filter(row => !known.has(row.key));
            return Object.assign({}, next, { rows: group.rows.concat(added), total: Math.max(next.total || 0, group.rows.length + added.length) });
        }).filter(Boolean);
        const added = fresh.filter(group => !merged.some(other => other.id === group.id));
        const tail = merged.findIndex(group => group.tail);
        merged.splice(tail < 0 ? merged.length : tail, 0, ...added);
        return merged;
    }

    return { parseQuery, isQuestion, mergeGroups };
});
