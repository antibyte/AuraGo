// Where a language server points to, without a browser: the targets of "go to the implementation" and the tree of the calls.
// Tested against the recorded answers of the servers (lsp-places-model.test.cjs).
(function (root, factory) {
    const model = factory();
    if (typeof module === 'object' && module.exports) module.exports = model;
    else root.CodeStudioPlacesModel = model;
})(typeof self !== 'undefined' ? self : this, function () {
    const MOST_CALLS = 200;
    const CALLABLE = [6, 9, 12]; // method, constructor, function; "shapes.ts" is the name of a module

    const isRange = range => !!(range && range.start && Number(range.start.line) >= 0);
    const placeOf = ({ start }) => ({ line: start.line, character: Math.max(0, Number(start.character) || 0) });
    const byPlace = (a, b) => a.line - b.line || a.character - b.character;

    /* ---- Targets ---- */

    // answer: Location, Location[] or LocationLink[]. pathForUri(uri) answers '' for a file outside of the workspace.
    // Returns { targets: [{ path, line, character }], outside: number }, each place once, sorted by file and line.
    function targetsFromAnswer(answer, pathForUri) {
        const seen = new Set();
        const targets = [];
        let outside = 0;
        (Array.isArray(answer) ? answer : [answer]).forEach(item => {
            const uri = item && (item.targetUri || item.uri);
            const range = item && (item.targetSelectionRange || item.targetRange || item.range);
            if (!uri || !isRange(range)) return;
            const place = placeOf(range);
            const key = `${uri}:${place.line}:${place.character}`;
            if (seen.has(key)) return;
            seen.add(key);
            const path = pathForUri(uri);
            if (path) targets.push({ path, ...place });
            else outside += 1;
        });
        targets.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : byPlace(a, b)));
        return { targets, outside };
    }

    /* ---- The tree of the calls ----
       node: { key, item, name, kind, container, path, library, line, character, places, state, children, loops, more }
       item is what the server wants back for the next question. path is '' outside of the workspace, library then names the file
       there. places are the calls: in the file of the node while the tree
       shows who calls, in the file of its parent while it shows what is called. state: '' not asked yet, 'loading', 'open',
       'closed', 'none' or 'error'. loops: the same function stands above, so the tree would never end. */

    // file:///usr/local/go/src/sync/rwmutex.go: sync/rwmutex.go
    function libraryName(uri) {
        const tail = uri.split('/').slice(-2).join('/');
        try {
            return decodeURIComponent(tail);
        } catch (_) {
            return tail;
        }
    }

    // gopls names the package and the file, TypeScript the folder, Pyright "(module) seed.py" for the code of a file itself.
    function nodeFromItem(item, pathForUri, parent) {
        if (!item || !item.uri || !isRange(item.selectionRange || item.range)) return null;
        const place = placeOf(item.selectionRange || item.range);
        const path = pathForUri(item.uri);
        // Pyright names every overload of a library function on its own.
        const id = path ? `${item.uri}:${place.line}:${place.character}:${item.name}` : `${item.uri}:${item.name}`;
        const above = [];
        for (let node = parent; node; node = node.parent) above.push(node.id);
        const name = String(item.name || '').replace(/^\((?:module|file)\) /, '');
        const method = CALLABLE.includes(Number(item.kind)) && /^\(?\*?([\w$]+)\)?\.([\w$]+)$/.exec(name);
        return {
            id, key: parent ? `${parent.key} > ${id}` : id, parent: parent || null, item, kind: Number(item.kind) || 12,
            name: method ? method[2] : name, container: method ? method[1] : '', path, library: path ? '' : libraryName(item.uri), ...place,
            places: [], state: '', children: [], loops: above.includes(id), more: 0
        };
    }

    // answer of callHierarchy/incomingCalls or outgoingCalls. The callers are sorted by file and line, what is called by the
    // place of the call, as one reads it.
    function childrenFromCalls(answer, direction, parent, pathForUri) {
        const nodes = new Map();
        (Array.isArray(answer) ? answer : []).forEach(call => {
            const node = nodeFromItem(call && (direction === 'incoming' ? call.from : call.to), pathForUri, parent);
            if (!node) return;
            const known = nodes.get(node.id) || nodes.set(node.id, node).get(node.id);
            (call.fromRanges || []).filter(isRange).map(placeOf).forEach(place => {
                if (!known.places.some(other => !byPlace(other, place))) known.places.push(place);
            });
        });
        const list = Array.from(nodes.values());
        list.forEach(node => node.places.sort(byPlace));
        const first = node => node.places[0] || node;
        list.sort((a, b) => (direction === 'incoming' && a.path !== b.path ? (a.path < b.path ? -1 : 1) : byPlace(first(a), first(b))));
        const children = list.slice(0, MOST_CALLS);
        if (children.length) children[children.length - 1].more = list.length - children.length;
        return children;
    }

    // The visible rows from the top: { key, depth, node } or { key, depth, node, note } for a line of text below a node.
    function treeRows(root) {
        const rows = [];
        const add = (node, depth) => {
            rows.push({ key: node.key, depth, node });
            if (node.state === 'open') node.children.forEach(child => add(child, depth + 1));
            if (['none', 'error'].includes(node.state)) rows.push({ key: node.key + ' > note', depth: depth + 1, node, note: node.state });
            if (node.more) rows.push({ key: node.key + ' > more', depth, node, note: 'more' });
        };
        if (root) add(root, 0);
        return rows;
    }

    return { targetsFromAnswer, nodeFromItem, childrenFromCalls, treeRows };
});
