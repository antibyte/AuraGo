// The rows of the timeline of a file: its commits and what was saved in this session, newest first. Pure functions, see
// timeline-model.test.cjs.
//
//   saves    [{ time, kind: 'save' | 'aura', text }] in milliseconds, oldest first
//   commits  the commits of the file as Git tells them, newest first: [{ hash, author, date, subject, path }]
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTimelineModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const SAVES_KEPT = 50;          // per file
    const ONE_SAVE_MS = 60 * 1000;  // saves that follow each other this fast are one row

    // Adds a save. Who saves after every word gets one row for it and not twenty.
    function addSave(saves, save) {
        const last = saves[saves.length - 1];
        const again = last && last.kind === save.kind && last.text === save.text && save.time - last.time < ONE_SAVE_MS;
        return [...(again ? saves.slice(0, -1) : saves), again ? { ...save, count: (last.count || 1) + 1 } : save].slice(-SAVES_KEPT);
    }

    function timelineRows(saves, commits) {
        const rows = [
            ...saves.map(save => ({ key: `${save.kind}/${save.time}`, kind: save.kind, time: save.time, text: save.text, count: save.count || 1 })),
            ...commits.map(commit => ({ key: 'commit/' + commit.hash, kind: 'commit', time: Date.parse(commit.date) || 0, text: commit.subject || '', commit }))
        ];
        // A commit of the same minute was made from what was saved before it.
        return rows.map((row, index) => [row, index]).sort(([a, i], [b, j]) => b.time - a.time || i - j).map(([row]) => row);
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

    return { SAVES_KEPT, addSave, timelineRows, movedSaves, shortTask };
});
