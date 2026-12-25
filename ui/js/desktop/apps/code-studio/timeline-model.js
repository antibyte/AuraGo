// The rows of the timeline of a file: its commits and its versions in the local history, newest first. Pure functions, see
// timeline-model.test.cjs.
//
//   saves     [{ time, kind: 'save' | 'aura', text }] in milliseconds, oldest first: what this window has seen. They stand in for
//             the versions where the history keeps none, and tell what Aura was asked for
//   commits   the commits of the file as Git tells them, newest first: [{ hash, author, date, subject, path }]
//   versions  what the local history has, newest first: [{ id, sha, size, source, label, created_at }], null when it has nothing
//             to say about the file
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTimelineModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const SAVES_KEPT = 50;          // per file
    const ONE_SAVE_MS = 60 * 1000;  // saves that follow each other this fast are one row
    const TURN_SLACK_MS = 3000;     // the clocks of a turn and of the version she has left need not be the same

    // Adds a save. Who saves after every word gets one row for it and not twenty.
    function addSave(saves, save) {
        const last = saves[saves.length - 1];
        const again = last && last.kind === save.kind && last.text === save.text && save.time - last.time < ONE_SAVE_MS;
        return [...(again ? saves.slice(0, -1) : saves), again ? { ...save, count: (last.count || 1) + 1 } : save].slice(-SAVES_KEPT);
    }

    // Where a version comes from: the names of the server and those of the rows.
    const SOURCES = { save: 'save', baseline: 'baseline', restore: 'restore', agent: 'aura', checkpoint: 'checkpoint' };

    // now: the version that is the file on disk, by its checksum. Only the newest one of them is meant.
    function versionRows(versions, saves, now) {
        const current = versions.findIndex(version => now && version.sha === now);
        return versions.map((version, index) => {
            const kind = SOURCES[version.source] || 'save';
            const time = Date.parse(version.created_at) || 0;
            // The server does not know what Aura was asked for, the window that has asked does.
            const known = kind === 'aura' && !version.label && saves.find(save => save.kind === 'aura' && save.text && Math.abs(save.time - time) < ONE_SAVE_MS / 2);
            return { key: 'version/' + version.id, kind, time, text: known ? known.text : version.label || '', count: 1, version, before: versions[index + 1] || null, now: index === current };
        });
    }

    // A turn of Aura with a span, from when to when she worked, and the version that she has left are one row. rows: newest first.
    function joinTurns(turns, rows) {
        const taken = new Set();
        const joined = turns.map(turn => {
            const left = turn.span && rows.find(({ kind, time, key }) => kind === 'aura' && !taken.has(key) && time >= turn.span[0] - TURN_SLACK_MS && time <= turn.span[1] + TURN_SLACK_MS);
            if (!left) return turn;
            taken.add(left.key);
            return { ...left, ...turn, text: turn.text || left.text };
        });
        return [...joined, ...rows.filter(row => !taken.has(row.key))];
    }

    // others: rows that other parts know, ready with their key, kind, time and text, see joinTurns().
    function timelineRows(saves, commits, versions, now, others = []) {
        const rows = [
            ...joinTurns(others, versions ? versionRows(versions, saves, now) : saves.map(save => ({ key: `${save.kind}/${save.time}`, kind: save.kind, time: save.time, text: save.text, count: save.count || 1 })).reverse()),
            ...commits.map((commit, index) => ({ key: 'commit/' + commit.hash, kind: 'commit', time: Date.parse(commit.date) || 0, text: commit.subject || '', commit, before: commits[index + 1] || null }))
        ];
        // A commit of the same minute was made from what was saved before it.
        return rows.map((row, index) => [row, index]).sort(([a, i], [b, j]) => b.time - a.time || i - j).map(([row]) => row);
    }

    // The two versions that a click on a row compares: { id } or the file as it is now ({ file: true }). A version stands beside
    // the file; the one that is the file, beside the version before it: that is what its save has changed.
    function rowSides(row, changed) {
        const right = { file: true };
        if (row.now && !changed && row.before) return { left: { id: row.before.id }, right };
        return { left: { id: row.version.id }, right };
    }

    // The saves of a file, or of all files in a folder, that has another path now.
    function movedSaves(files, from, to) {
        return new Map(Array.from(files, ([path, saves]) => [path === from || path.startsWith(from + '/') ? to + path.slice(from.length) : path, saves]));
    }

    // One line of what the user has asked for.
    function shortTask(message, most = 60) {
        const line = String(message || '').split('\n').map(text => text.trim()).find(Boolean) || '';
        const chars = Array.from(line);
        return chars.length <= most ? line : chars.slice(0, most - 1).join('').trimEnd() + '…';
    }

    return { SAVES_KEPT, addSave, timelineRows, rowSides, movedSaves, shortTask };
});
