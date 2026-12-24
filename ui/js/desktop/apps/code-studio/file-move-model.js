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

    // The steps for bringing named things into a folder. items: [{ name, type, ... }], present: what is in the folder now,
    // answers: name => 'replace', 'keep' or 'skip' for the names that are taken. Without an answer nothing happens to one.
    // A step has to, the new name, and replaces, the entry that goes.
    function arrivalSteps(items, present, answers) {
        const here = new Map(present.map(entry => [entry.name, entry]));
        const taken = new Set(here.keys());
        const placed = new Set();
        const steps = [];
        items.forEach(item => {
            const old = here.get(item.name);
            // Two of the same name that arrive together are both wanted.
            const answer = placed.has(item.name) ? 'keep' : old ? answers.get(item.name) || 'skip' : 'new';
            if (answer === 'skip' || (answer === 'replace' && !canReplace(item, old))) return;
            const to = answer === 'keep' ? freeName(item.name, taken, item.type === 'directory') : item.name;
            taken.add(to);
            placed.add(to);
            steps.push({ item, to, replaces: answer === 'replace' ? old : null });
        });
        return steps;
    }

    // Only a file can take the place of a file. The server would refuse the rest or lose a folder.
    function canReplace(item, old) {
        return !!old && item.type !== 'directory' && old.type !== 'directory';
    }

    // The path after its folder, or the file itself, got another path.
    function movedPath(path, from, to) {
        return isWithin(path, from) ? to + path.slice(from.length) : path;
    }

    return { MAX_NAME_BYTES, parentOf, nameOf, isWithin, endingAt, checkName, freeName, topmost, movable, arrivalSteps, canReplace, movedPath };
});
