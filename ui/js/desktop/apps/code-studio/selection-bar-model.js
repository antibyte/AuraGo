// The bar at a selection: when it shows and where. Pure functions, see selection-bar-model.test.cjs.
//
//   wantsBar(facts)     whether a selection is worth a bar: { on, writable, editor, secret, focus, composing, card, carets, whole, text }.
//                       whole: everything is selected. text: the selection, or its beginning when it is long
//   linesOf(doc, from, to)   { from, to }: the selection without a last line of which nothing is selected
//   placeBar({ first, last, pane, bar, blocked, dock })   { left, top, side }, or null when it would cover something everywhere.
//                       All boxes are { left, top, right, bottom } on the screen. first: the first selected line, from where the
//                       selection begins; last: the last one. pane: what can be seen of the code. blocked: what lies over the code
//                       already. bar: { width, height }. dock: at the edge of the pane instead of at the selection, for a finger
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioSelectionBarModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const GAP = 6;
    const ONE_WORD = /^[\p{L}\p{N}\p{M}_$]*$/u;

    // A double click on a word is done to read it, to copy it or to see where else it stands.
    function wantsBar({ on, writable, editor, secret, focus, composing, card, carets, whole, text }) {
        return !!on && !!writable && !!editor && !secret && !!focus && !composing && !card && carets === 1 && !whole && !ONE_WORD.test(text.trim());
    }

    function linesOf(doc, from, to) {
        return { from, to: to > from && doc.lineAt(to).from === to ? to - 1 : to };
    }

    const meets = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

    function placeBar({ first, last, pane, bar, blocked = [], dock = false }) {
        if (last.bottom <= pane.top || first.top >= pane.bottom || bar.width > pane.right - pane.left) return null;
        const spot = (side, left, top) => {
            const [least, most] = [pane.left, pane.right - bar.width];
            if (top < pane.top || top + bar.height > pane.bottom) return null;
            const at = Math.max(least, Math.min(left, most));
            // Beside what is in the way there is often room enough.
            const tries = [at, ...blocked.flatMap(box => [box.left - GAP - bar.width, box.right + GAP])].filter(x => x >= least && x <= most);
            const free = tries.find(x => !blocked.some(box => meets({ left: x, right: x + bar.width, top, bottom: top + bar.height }, box)));
            return free === undefined ? null : { side, left: free, top };
        };
        if (dock) {
            const bottom = pane.bottom - GAP - bar.height;
            const top = pane.top + GAP;
            return (last.bottom <= bottom ? spot('bottom', pane.left, bottom) : null) || (first.top >= top + bar.height ? spot('top', pane.left, top) : null);
        }
        return (first.top >= pane.top ? spot('above', first.left, first.top - GAP - bar.height) : null)
            || (last.bottom <= pane.bottom ? spot('below', last.left, last.bottom + GAP) : null);
    }

    return { wantsBar, linesOf, placeBar };
});
