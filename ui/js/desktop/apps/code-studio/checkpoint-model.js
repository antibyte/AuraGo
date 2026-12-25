// What Aura has changed in a turn, and what can be taken back. Pure functions, see checkpoint-model.test.cjs.
//
// A checkpoint is what GET /api/code-studio/checkpoints/{id} says: the files as they were before the turn against what the turn
// has left. A moved file is one row, at its new path.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioCheckpointModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const LOOKS_MS = [1000, 2000, 4000, 8000]; // after the end of a turn, until the server has compared the files
    const LOOK_MS = 10000;
    const HISTORY_BYTES = 1024 * 1024;         // the local history takes no larger file, see code_studio_keep.go
    const KINDS = ['created', 'changed', 'deleted', 'moved'];
    // Codes that say nothing about a file, but about the way to it.
    const LOST = /^ssh_|^(timeout|network|workspace_unavailable|container_not_running|container_stopped)$/;

    function nextLook(tries) { return LOOKS_MS[tries] || LOOK_MS; }

    /* ---- What the server says ---- */

    const lines = value => (Number.isFinite(value) && value >= 0 ? value : null);

    function readFile(raw) {
        if (!raw || typeof raw.path !== 'string' || !raw.path) return null;
        return {
            path: raw.path, kind: KINDS.includes(raw.kind) ? raw.kind : 'changed', from: raw.kind === 'moved' && typeof raw.from === 'string' ? raw.from : '',
            restorable: raw.restorable !== false, restored: !!raw.restored, sensitive: !!raw.sensitive, binary: !!raw.binary,
            before: Number(raw.size_before) || 0, after: Number(raw.size_after) || 0, added: lines(raw.added), deleted: lines(raw.deleted), stale: !!raw.stale, mixed: !!raw.mixed
        };
    }

    // null for an answer that is none.
    function readCheckpoint(raw) {
        if (!raw || typeof raw.id !== 'string' || !raw.id) return null;
        const files = (Array.isArray(raw.files) ? raw.files : []).map(readFile).filter(Boolean);
        const named = path => files.some(file => file.path.startsWith(path + '/') || file.from.startsWith(path + '/'));
        return {
            id: raw.id, state: ['open', 'sealed', 'restored'].includes(raw.state) ? raw.state : 'sealed', label: String(raw.label || ''),
            created: Date.parse(raw.created_at) || 0, sealed: Date.parse(raw.sealed_at) || 0,
            commands: !!raw.commands, truncated: !!raw.truncated, interrupted: !!raw.interrupted, unlisted: Number(raw.unlisted) || 0, compared: raw.compared !== false,
            files,
            // A folder that came or went with files in it is no news of its own.
            folders: (Array.isArray(raw.folders) ? raw.folders : []).filter(folder => folder && folder.path && !named(folder.path))
                .map(({ path, kind }) => ({ path, kind: kind === 'deleted' ? 'deleted' : 'created' }))
        };
    }

    // 'waiting'  the server still compares the files
    // 'changed'  there is something to keep or to take back
    // 'reset'    all of it is as it was before
    // 'empty'    no file is another one, but there is something to say about it
    // 'nothing'  no file is another one, and that is all
    function stateOf(checkpoint) {
        if (!checkpoint || checkpoint.state === 'open') return 'waiting';
        const { files, folders, commands, truncated, unlisted, interrupted } = checkpoint;
        if (!files.length && !folders.length) return commands || truncated || unlisted || interrupted ? 'empty' : 'nothing';
        return checkpoint.state === 'restored' || (files.length > 0 && files.every(file => file.restored)) ? 'reset' : 'changed';
    }

    // Lines that came and went, over the files whose lines were counted.
    function totals(files) {
        const known = files.filter(file => file.added !== null && file.deleted !== null);
        return { added: known.reduce((sum, file) => sum + file.added, 0), deleted: known.reduce((sum, file) => sum + file.deleted, 0), known: known.length };
    }

    // What the user has to know about the list:
    //   'unlisted'     so many files were changed that the last ones have no name here
    //   'truncated'    something could not be recorded
    //   'interrupted'  the turn broke off: what it did last may be missing
    //   'uncompared'   the workspace did not answer: nobody knows whether files were changed since
    function notesOf(checkpoint) {
        const { unlisted, truncated, interrupted, compared } = checkpoint;
        const now = stateOf(checkpoint);
        if (now === 'reset' || now === 'waiting') return [];
        return [unlisted ? 'unlisted' : truncated && 'truncated', interrupted && 'interrupted', !compared && checkpoint.files.length > 0 && 'uncompared'].filter(Boolean);
    }

    /* ---- Taking back ---- */

    const openFiles = checkpoint => (checkpoint ? checkpoint.files.filter(file => !file.restored) : []);

    // Is there anything the server could bring back?
    function canReset(checkpoint) {
        return stateOf(checkpoint) === 'changed' && (openFiles(checkpoint).some(file => file.restorable) || (!checkpoint.files.length && checkpoint.folders.length > 0));
    }

    // What Aura has left there is in no history: nobody can bring it back after the reset. A file that was only moved goes back
    // to its place as it is.
    function leavesNoCopy(file) {
        return !file.restored && file.restorable && (file.kind === 'created' || file.kind === 'changed') && (file.binary || file.sensitive || file.after > HISTORY_BYTES);
    }

    const isAbove = (folder, path) => !!path && path.startsWith(folder + '/');

    // Has a path of a conflict to do with this row? The server also names the old place of a moved file, folders, and what
    // others have put into a folder that has to make room.
    function concerns(path, file) {
        return [file.path, file.from].some(own => own && (own === path || isAbove(own, path) || isAbove(path, own)));
    }

    // The answer "checkpoint_stale": nothing was written, because files are others than Aura has left them.
    //   files               the rows that were to be reset
    //   conflicts, notKept  of the answer
    // Returns
    //   changed   rows that somebody has changed since
    //   others    paths that are no row: files somebody has put where a folder would have to go. They stay in any case.
    //   lost      [{ path, reason, changed, row }]: their content would be in no history after a reset. changed: somebody has
    //             changed it since. row: the path of its row
    //   more      how many more there are that the server has not named
    //   safe      rows that nobody has touched
    function readConflict(files, conflicts, notKept) {
        const paths = (Array.isArray(conflicts) ? conflicts : []).filter(path => typeof path === 'string' && path);
        const rowOf = path => files.find(file => file.path === path) || files.find(file => file.from === path);
        const meant = files.filter(file => paths.some(path => concerns(path, file)));
        const changed = meant.length || !paths.length ? meant : files; // Nobody knows which of them needs what is named there.
        const lost = notKept && Array.isArray(notKept.paths) ? notKept.paths : [];
        const reasons = notKept && notKept.reasons || {};
        return {
            changed, others: paths.filter(path => !rowOf(path) && !files.some(file => isAbove(path, file.path))),
            lost: lost.map(path => {
                const row = rowOf(path);
                return { path, reason: reasons[path] || '', changed: changed.includes(row), row: row ? row.path : path };
            }),
            more: Math.max(0, (Number(notKept && notKept.count) || 0) - lost.length),
            safe: files.filter(file => !changed.includes(file))
        };
    }

    // The paths for a button of that question. force: also those that were changed since. ticked: a Set of the rows without a
    // copy that the user has agreed to, one by one. Those nobody has agreed to stay out of it.
    function chosenPaths(conflict, { force = false, ticked = new Set() } = {}) {
        const agreed = file => ticked.has(file.path) || !conflict.lost.some(item => item.row === file.path);
        return [...conflict.safe, ...(force ? conflict.changed : [])].filter(agreed).map(file => file.path);
    }

    // The rows after a reset. answer: { state, restored, failed: [{ path, code }] }. failed: a Map of path to code, what is known
    // from before; a row that works now loses its reason.
    function afterReset(checkpoint, answer, failed) {
        const restored = new Set(Array.isArray(answer.restored) ? answer.restored : []);
        const codes = new Map(failed);
        restored.forEach(path => codes.delete(path));
        (Array.isArray(answer.failed) ? answer.failed : []).forEach(({ path, code }) => codes.set(path, code || 'write_failed'));
        const files = checkpoint.files.map(file => (restored.has(file.path) ? { ...file, restored: true, stale: false } : file));
        return { checkpoint: { ...checkpoint, state: answer.state === 'restored' ? 'restored' : checkpoint.state, files }, failed: codes };
    }

    // The answer of a reset that got lost, made up from the checkpoint as it is now: null when nothing of it has happened. rows:
    // the files that were meant, which were all open before.
    function answerFromLook(rows, now) {
        const back = new Set(now.files.filter(file => file.restored).map(file => file.path));
        const restored = rows.filter(file => back.has(file.path)).map(file => file.path);
        if (!restored.length && now.state !== 'restored') return null;
        return { state: now.state, restored, failed: rows.filter(file => file.restorable && !back.has(file.path)).map(({ path }) => ({ path, code: 'timeout' })) };
    }

    // The folder of a file when its name does not say which one it is: a hidden folder, and a name that others have as well.
    // paths: all that are shown with it, relative to the workspace like this one.
    function folderFor(path, paths = []) {
        const nameOf = value => value.slice(value.lastIndexOf('/') + 1);
        const folder = path.slice(0, Math.max(0, path.lastIndexOf('/')));
        const hidden = folder.split('/').some(part => part.startsWith('.'));
        const twice = paths.some(other => other !== path && nameOf(other).toLowerCase() === nameOf(path).toLowerCase());
        return hidden || twice ? folder : '';
    }

    // Is the connection to blame, and not the files?
    function isLost(code) { return LOST.test(String(code || '')); }

    // The files that are others now, for everybody who shows them. gone: those of them that are not there any more.
    function touchedBy(checkpoint, restored) {
        const rows = checkpoint.files.filter(file => restored.includes(file.path));
        const back = new Set(rows.flatMap(file => (file.kind === 'moved' ? [file.from] : file.kind === 'created' ? [] : [file.path])));
        const paths = Array.from(new Set(rows.flatMap(file => (file.from ? [file.from, file.path] : [file.path]))));
        return { paths, gone: paths.filter(path => !back.has(path)) };
    }

    return {
        nextLook, readCheckpoint, stateOf, totals, notesOf, openFiles, canReset, leavesNoCopy, concerns, readConflict, chosenPaths, afterReset, answerFromLook, folderFor, isLost, touchedBy
    };
});
