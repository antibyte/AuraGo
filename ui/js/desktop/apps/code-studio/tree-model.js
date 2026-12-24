// What the file tree shows, calculated from the folders read so far: its rows, folders that share one row, the hits of the
// filter, the Git state of a folder and the guide of the open file. Pure functions, see tree-model.test.cjs.
//
// listings: the read folders, { path: [{ name, path, type, size }] } in the order of sortEntries. A row has
//   key      stays the same while the row does: of a folder row that stands for several folders the topmost path
//   path     what the row acts on, for such a folder row the deepest folder
//   parts    the folders of the row, [{ path, name, hit }], for a file one entry. hit: the found letters, [from, to]
//   note     'loading', 'empty', 'error' or 'more' for a row that says something instead of being a file
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTreeModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const MAX_CHAIN = 32;
    const FILTER_LIMIT = 2000;
    const order = new Intl.Collator(undefined, { numeric: true });
    const isFolder = entry => !!entry && entry.type === 'directory';
    const parentOf = path => path.slice(0, Math.max(0, path.lastIndexOf('/')));
    const nameOf = path => path.slice(path.lastIndexOf('/') + 1);
    const isInside = (path, folder) => path.startsWith(folder + '/');

    // Folders first, then by name: store.go stands before store_test.go, although the "_" comes before the ".". The data of Git
    // is no part of the project; its view shows what is in it.
    function sortEntries(entries) {
        const stem = name => (name.lastIndexOf('.') > 0 ? name.slice(0, name.lastIndexOf('.')) : name);
        const keyed = (Array.isArray(entries) ? entries : []).filter(entry => entry && entry.name !== '.git')
            .map(entry => ({ entry, folder: isFolder(entry) ? 0 : 1, name: String(entry.name || ''), stem: stem(String(entry.name || '')) }));
        return keyed.sort((a, b) => a.folder - b.folder || order.compare(a.stem, b.stem) || order.compare(a.name, b.name) || (a.entry.path < b.entry.path ? -1 : 1))
            .map(({ entry }) => entry);
    }

    // A folder that holds nothing but one folder shares its row with it. Only a folder that was read says so. In stops the row
    // ends: a folder that waits for a new name in it, or one that is still being looked into.
    function chainOf(folder, listings, stops) {
        const chain = [folder];
        while (chain.length < MAX_CHAIN) {
            const last = chain[chain.length - 1];
            const inside = listings[last.path];
            if (stops.has(last.path) || !inside || inside.length !== 1 || !isFolder(inside[0])) break;
            chain.push(inside[0]);
        }
        return chain;
    }

    function rowOf(entry, chain, depth, expanded, position, hitOf) {
        const last = chain[chain.length - 1];
        return {
            key: entry.path, path: last.path, name: last.name, type: isFolder(entry) ? 'directory' : 'file', entry: last, depth, expanded,
            parts: chain.map(item => ({ path: item.path, name: item.name, hit: hitOf ? hitOf(item.path) : null })),
            position: position[0], count: position[1]
        };
    }

    const noteRow = (folder, note, depth, text) => ({ key: 'note:' + folder, path: folder, note, depth, text: text || '' });

    // draft: { folder, type } is the row in which a new file or folder gets its name. A folder starts above the others, a file
    // above the files, near to where it will stand.
    function buildRows({ root, listings, expanded, failed, draft, looking = [] }) {
        const rows = [];
        const stops = new Set(looking);
        if (draft) stops.add(draft.folder);
        const walk = (folder, depth) => {
            const entries = listings[folder];
            const isDraft = !!draft && draft.folder === folder;
            const addDraft = () => rows.push({ key: 'draft', path: folder, draft: draft.type, depth });
            if (!entries) {
                if (isDraft) addDraft();
                if (folder !== root) rows.push(failed && failed.has(folder) ? noteRow(folder, 'error', depth, failed.get(folder)) : noteRow(folder, 'loading', depth));
                return;
            }
            const folders = entries.filter(isFolder).length;
            const draftAt = !isDraft ? -1 : draft.type === 'directory' ? 0 : folders;
            entries.forEach((entry, index) => {
                if (index === draftAt) addDraft();
                if (!isFolder(entry)) {
                    rows.push(rowOf(entry, [entry], depth, null, [index + 1, entries.length]));
                    return;
                }
                const chain = chainOf(entry, listings, stops);
                const { path } = chain[chain.length - 1];
                const open = expanded.has(path);
                rows.push(rowOf(entry, chain, depth, open, [index + 1, entries.length]));
                if (open) walk(path, depth + 1);
            });
            if (draftAt === entries.length) addDraft();
            else if (!entries.length && folder !== root) rows.push(noteRow(folder, 'empty', depth));
        };
        walk(root, 0);
        return rows;
    }

    // Collapsed folders whose only content seems to be one folder. The list of the project leaves out ignored files, so this
    // is a hint which folders are worth a look and no more.
    function likelyChains(rows, names, workspaceRoot, limit) {
        const waiting = new Map();
        rows.forEach(row => { if (row.type === 'directory' && !row.expanded) waiting.set(row.path.slice(workspaceRoot.length + 1), { path: row.path, only: null }); });
        if (!waiting.size) return [];
        names.forEach(name => {
            for (let end = name.indexOf('/'); end > 0; end = name.indexOf('/', end + 1)) {
                const folder = waiting.get(name.slice(0, end));
                if (!folder || folder.only === '') continue;
                const next = name.indexOf('/', end + 1);
                const child = next < 0 ? '' : name.slice(end + 1, next);
                folder.only = folder.only === null || folder.only === child ? child : '';
            }
        });
        return Array.from(waiting.values()).filter(item => item.only).slice(0, limit).map(item => item.path);
    }

    /* ---- Filter ---- */

    // The letters of the name that were found. With a slash the way to the file counts too, and what of the hit lies in the
    // name is shown.
    function hitIn(path, relative, query) {
        const name = nameOf(path);
        if (!query.includes('/')) {
            const at = name.toLowerCase().indexOf(query);
            return at < 0 ? null : [at, at + query.length];
        }
        const at = relative.toLowerCase().lastIndexOf(query);
        const start = relative.length - name.length;
        return at < 0 || at + query.length <= start ? null : [Math.max(0, at - start), at + query.length - start];
    }

    // The files and folders below root whose name contains the query, with the folders on the way. names: all files known to the
    // project, from the workspace on. A folder that was read knows better: what it does not hold is gone. toggled: folders the
    // user has opened or closed by hand. A folder with hits is open, one that is a hit itself is closed and shows everything
    // when it is opened.
    function filterRows({ root, workspaceRoot, listings, names, query, toggled, loading, failed, limit = FILTER_LIMIT }) {
        const wanted = query.trim().toLowerCase();
        const hits = new Map();
        const inside = new Map(); // folder => Map(path => entry) of what is shown in it
        const seen = new Set();
        let files = 0;
        let more = false;
        const know = folder => {
            const list = listings[folder];
            return list && new Map(list.map(entry => [entry.path, entry]));
        };
        const listed = new Map();
        const entryOf = (path, type) => {
            const folder = parentOf(path);
            if (!listed.has(folder)) listed.set(folder, know(folder) || null);
            const known = listed.get(folder);
            return known ? known.get(path) || null : { name: nameOf(path), path, type };
        };
        const show = (path, type) => {
            for (let at = path, kind = type; at !== root; at = parentOf(at), kind = 'directory') {
                const folder = parentOf(at);
                if (!inside.has(folder)) inside.set(folder, new Map());
                if (inside.get(folder).has(at)) return;
                inside.get(folder).set(at, entryOf(at, kind));
            }
        };
        const exists = (path, type) => {
            for (let at = path, kind = type; at !== root; at = parentOf(at), kind = 'directory') if (!entryOf(at, kind)) return false;
            return true;
        };
        const look = (path, type) => {
            if (seen.has(path)) return;
            seen.add(path);
            const hit = hitIn(path, path.slice(root.length + 1), wanted);
            if (!hit) return;
            if (hits.size >= limit) { more = true; return; }
            if (!exists(path, type)) return;
            hits.set(path, hit);
            if (type !== 'directory') files += 1;
            show(path, type);
        };
        const lookUp = (path, type) => {
            look(path, type);
            for (let at = parentOf(path); at.length > root.length && !seen.has(at); at = parentOf(at)) look(at, 'directory');
        };
        if (wanted) {
            Object.keys(listings).forEach(folder => {
                if (folder === root || isInside(folder, root)) listings[folder].forEach(entry => lookUp(entry.path, entry.type));
            });
            names.forEach(name => {
                const path = workspaceRoot + '/' + name;
                if (isInside(path, root)) lookUp(path, 'file');
            });
        }
        const rows = [];
        const hitOf = path => hits.get(path) || null;
        const all = folder => {
            const list = listings[folder];
            return list ? { list } : { note: noteRow(folder, failed && failed.has(folder) ? 'error' : 'loading', 0, failed && failed.get(folder)) };
        };
        const walk = (folder, depth, whole) => {
            const { list, note } = whole ? all(folder) : { list: sortEntries(Array.from(inside.get(folder).values())) };
            if (note) { rows.push({ ...note, depth }); return; }
            list.forEach((entry, index) => {
                const position = [index + 1, list.length];
                if (!isFolder(entry)) { rows.push(rowOf(entry, [entry], depth, null, position, hitOf)); return; }
                // Folders share a row as they do without the filter, except below a hit, which would be opened with them.
                const chain = chainOf(entry, listings, new Set()).filter((item, at, items) => at === 0 || !items.slice(0, at).some(before => hits.has(before.path) && !inside.has(before.path)));
                const last = chain[chain.length - 1];
                const deeper = inside.has(last.path);
                const open = toggled.has(last.path) ? !deeper : deeper;
                rows.push(rowOf(entry, chain, depth, open, position, hitOf));
                if (open) walk(last.path, depth + 1, !deeper);
            });
            if (whole && !list.length) rows.push(noteRow(folder, 'empty', depth));
        };
        if (inside.has(root)) walk(root, 0, false);
        if (more) rows.push(noteRow(root, 'more', 0));
        return { rows, files, folders: hits.size - files, more };
    }

    /* ---- Git ---- */

    const STRENGTH = { conflict: 3, modified: 1, renamed: 1, added: 1, untracked: 1, deleted: 1 };

    // The state of the folders that hold changed files: a conflict wins, one kind of change keeps its letter, a mixture is a
    // change. states: [path, { code, kind }] of the changed files.
    function folderStates(states) {
        const folders = new Map();
        for (const [path, state] of states) {
            for (let at = parentOf(path); at; at = parentOf(at)) {
                const before = folders.get(at);
                if (!before) folders.set(at, { code: state.code, kind: state.kind, count: 1 });
                else {
                    before.count += 1;
                    if (before.kind !== state.kind && before.kind !== 'conflict') {
                        Object.assign(before, STRENGTH[state.kind] > 1 ? { code: state.code, kind: state.kind } : { code: 'M', kind: 'modified' });
                    }
                }
            }
        }
        return folders;
    }

    /* ---- Finding rows ---- */

    // The row of a path, also when the folder shares its row with others.
    function rowOfPath(rows, path) {
        return rows.find(row => !row.note && !row.draft && (row.path === path || row.parts.some(part => part.path === path))) || null;
    }

    // The guide that belongs to the open file: the line below the folder it lies in. Returns the folder and the level.
    function activeGuide(rows, path) {
        const row = path && rowOfPath(rows, path);
        if (!row || row.depth < 1) return null;
        return { folder: parentOf(row.key), level: row.depth - 1 };
    }

    function parentRow(rows, row) {
        for (let at = rows.indexOf(row) - 1; at >= 0; at -= 1) if (rows[at].depth < row.depth) return rows[at];
        return null;
    }

    return {
        FILTER_LIMIT, sortEntries, buildRows, likelyChains, filterRows, folderStates, rowOfPath, activeGuide, parentRow, parentOf, nameOf, isInside
    };
});
