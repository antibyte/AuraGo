// The numbers of references above the functions, without a browser: under which name a number is kept, what is asked next
// and what the row says. Tested with lsp-counts-model.test.cjs.
(function (root, factory) {
    const model = factory();
    if (typeof module === 'object' && module.exports) module.exports = model;
    else root.CodeStudioCountsModel = model;
})(typeof self !== 'undefined' ? self : this, function () {
    // Two at the same time leave room in the server for what the user does. MOST: no screen shows more functions.
    const SLOTS = 2;
    const MOST = 40;
    const TIMEOUTS = 2;

    // The symbols with a number: [{ key, symbol }]. The name and not the line is the key, so a number follows its function
    // through every edit, and a new name is a new question.
    function countedSymbols(symbols) {
        const seen = new Map();
        return symbols.filter(symbol => symbol.counted).map(symbol => {
            const id = [symbol.container || '', symbol.kind, symbol.name].join('/');
            seen.set(id, (seen.get(id) || 0) + 1);
            return { key: `${id}/${seen.get(id)}`, symbol };
        });
    }

    // Those on screen, from the top. screens: [[first, last]] line of every editor of the file.
    function onScreen(entries, screens) {
        return entries.filter(({ symbol }) => screens.some(([first, last]) => symbol.line >= first && symbol.line <= last)).slice(0, MOST);
    }

    // How many people use it: places outside of the workspace are not in the list that a click opens, so they do not count.
    function countPlaces(answer, isInside) {
        const places = (Array.isArray(answer) ? answer : []).filter(place => place && place.uri && place.range && isInside(place.uri));
        return new Set(places.map(({ uri, range }) => `${uri}:${range.start.line}:${range.start.character}`)).size;
    }

    // Two timeouts in a row: the server has other things to do. Returns the new number of timeouts; from TIMEOUTS on nothing
    // is asked until something is saved.
    const afterAnswer = (timeouts, late) => (late ? timeouts + 1 : 0);
    const isPaused = timeouts => timeouts >= TIMEOUTS;

    return { SLOTS, countedSymbols, onScreen, countPlaces, afterAnswer, isPaused };
});
