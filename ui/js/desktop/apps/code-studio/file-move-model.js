// The rules for names, for moving files and for names that are taken already. Pure functions, see file-move-model.test.cjs.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioFileMoveModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const MAX_NAME_BYTES = 255;
    const parentOf = path => path.slice(0, Math.max(0, path.lastIndexOf('/')));
    const nameOf = path => path.slice(path.lastIndexOf('/') + 1);
    const isWithin = (path, folder) => path === folder || path.startsWith(folder + '/');

    // Where the ending of a file name starts, its dot included. A name that begins with a dot, such as .env, has none there.
    function endingAt(name, isFolder) {
        if (isFolder) return name.length;
        const double = /.\.(?:tar\.[a-z0-9]+|d\.[cm]?ts)$/i.exec(name);
        if (double) return double.index + 1;
        const dot = name.lastIndexOf('.');
        return dot > 0 ? dot : name.length;
    }

    // What is wrong with a name the user typed: '', 'empty', 'dots', 'sign', 'long' or 'exists'. A slash makes folders on the
    // way. taken(path) tells whether there is something at the path below the folder.
    function checkName(text, { taken = () => false, before = '' } = {}) {
        const value = text.trim();
        if (!value) return 'empty';
        const parts = value.split('/');
        for (const part of parts) {
            if (!part.trim()) return 'empty';
            if (part === '.' || part === '..') return 'dots';
            if (/[\u0000-\u001f\u007f\\]/.test(part)) return 'sign';
            if (new TextEncoder().encode(part).length > MAX_NAME_BYTES) return 'long';
        }
        return value !== before && taken(value) ? 'exists' : '';
    }

    // store.go => store-2.go, the first one that is free. taken: a set of names.
    function freeName(name, taken, isFolder) {
        const at = endingAt(name, isFolder);
        for (let number = 2; ; number += 1) {
            const candidate = `${name.slice(0, at)}-${number}${name.slice(at)}`;
            if (!taken.has(candidate)) return candidate;
        }
    }

    // Of a folder and something in it only the folder counts.
    function topmost(entries) {
        const folders = new Set(entries.filter(entry => entry.type === 'directory').map(entry => entry.path));
        return entries.filter(entry => {
            for (let at = parentOf(entry.path); at; at = parentOf(at)) if (folders.has(at)) return false;
            return true;
        });
    }

    // What of the entries can go into the folder. reason tells why nothing can: 'inside' for a folder that would go into itself,
    // 'same' when everything is there already.
    function movable(entries, folder) {
        const list = topmost(entries);
        if (list.some(entry => entry.type === 'directory' && isWithin(folder, entry.path))) return { entries: [], reason: 'inside' };
        const moving = list.filter(entry => parentOf(entry.path) !== folder);
        return { entries: moving, reason: moving.length ? '' : 'same' };
    }

    // Things that go into folders where their names may be taken already. The server decides about that; this only remembers
    // what the tree has listed and what the server has refused. items: [{ name, folder, type, ... }], listed(folder): the
    // entries as far as they are known. Two of the same name that arrive together are both wanted: the second is kept beside
    // the first.
    //   conflicts()             what to ask the user: [{ item, old, answer }], old is the entry with the name. Set answer to
    //                           'replace', 'keep' or 'skip'; without one, nothing happens to the item
    //   steps()                 what to do now: [{ item, to, replaces }]. It hands each of them out once
    //   refused(step, type)     the name of the step is taken by a 'file', 'folder', 'link' or 'special'. The item waits again
    //   learn(folder, entries)  a listing that was read after that
    function newArrivals(items, listed) {
        const folders = new Map(); // folder => the entries by name
        const placed = new Set();  // the paths that a step has got
        let waiting = items.map(item => ({ item, old: null, answer: '' }));
        const inFolder = folder => {
            if (!folders.has(folder)) folders.set(folder, new Map((listed(folder) || []).map(entry => [entry.name, entry])));
            return folders.get(folder);
        };
        const isTwin = ({ folder, name }) => placed.has(folder + '/' + name);
        return {
            waiting: () => waiting.length,
            conflicts() {
                const pathOf = ({ item }) => item.folder + '/' + item.name;
                // The twin of one that is asked about, or that replaces, has to wait for it.
                const asked = new Set(waiting.filter(one => one.answer === 'replace').map(pathOf));
                return waiting.filter(one => {
                    const { item } = one;
                    const path = pathOf(one);
                    one.old = inFolder(item.folder).get(item.name) || null;
                    if (one.answer || !one.old || isTwin(item) || asked.has(path)) return false;
                    asked.add(path);
                    return true;
                });
            },
            steps() {
                const steps = [];
                waiting.forEach(one => {
                    const { item } = one;
                    const there = inFolder(item.folder);
                    const old = there.get(item.name);
                    const answer = one.answer === 'skip' || !old ? one.answer : isTwin(item) ? 'keep' : one.answer || 'skip';
                    if (answer === 'skip' || (old && answer === 'replace' && !canReplace(item, old))) return;
                    const to = old && answer === 'keep' ? freeName(item.name, there, item.type === 'directory') : item.name;
                    there.set(to, { name: to, path: item.folder + '/' + to, type: item.type });
                    placed.add(item.folder + '/' + to);
                    steps.push({ item, to, replaces: old && answer === 'replace' ? old : null });
                });
                waiting = [];
                return steps;
            },
            refused({ item, to }, type) {
                const path = item.folder + '/' + to;
                placed.delete(path);
                inFolder(item.folder).set(to, { name: to, path, type: type === 'folder' ? 'directory' : type || 'file' });
                waiting.push({ item, old: null, answer: to === item.name ? '' : 'keep' });
            },
            learn(folder, entries) {
                const known = inFolder(folder);
                const refused = new Map(known);
                known.clear();
                entries.forEach(entry => known.set(entry.name, entry));
                refused.forEach((entry, name) => {
                    if (known.has(name)) return;
                    // Some computers find a file under another spelling of its name. The list has only its own one.
                    const other = entries.find(item => item.name.toLowerCase() === name.toLowerCase());
                    known.set(name, other || entry);
                });
            }
        };
    }

    // Only a file can take the place of a file. The server would refuse the rest or lose a folder.
    function canReplace(item, old) {
        return !!old && item.type !== 'directory' && old.type !== 'directory';
    }

    // The path after its folder, or the file itself, got another path.
    function movedPath(path, from, to) {
        return isWithin(path, from) ? to + path.slice(from.length) : path;
    }

    return { MAX_NAME_BYTES, parentOf, nameOf, isWithin, endingAt, checkName, freeName, topmost, movable, newArrivals, canReplace, movedPath };
});
