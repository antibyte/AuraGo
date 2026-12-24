// The marks that a merge leaves in a file: which lines belong to which side, and what is cut to keep one or both of them.
// Pure functions over lines, see conflict-model.test.cjs. All line numbers count from zero, `to` is the line after the last.
//
//   conflictBlocks(lines)       [{ size, start, common, middle, end, ours, theirs, base }], every complete conflict in a text.
//                               start, common (-1 without), middle and end are the lines of the marks; ours, theirs and base
//                               are { from, to, name }, base is null without the common version
//   looksLikeMark(line)         whether a change of this line can make or break a conflict
//   conflictCuts(block, keep)   [[from, to]] of the lines that go for 'ours', 'theirs' or 'both', in order, never touching
//   refName(name)               what a mark says, short enough for a button
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioConflictModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    // Git writes seven signs, more where .gitattributes says so, and more for the conflicts inside of a common version.
    const MARK = /^(<{7,}|\|{7,}|={7,}|>{7,})(?: (.*?))?\r?$/;
    const SIGNS = { '<': 'start', '|': 'common', '=': 'middle', '>': 'end' };

    function looksLikeMark(line) {
        return MARK.test(line);
    }

    function readMark(line) {
        // Asked for every line of every file: most of them end here.
        const first = line.charCodeAt(0);
        if (first !== 60 && first !== 61 && first !== 62 && first !== 124) return null;
        const match = MARK.exec(line);
        return match && { kind: SIGNS[match[1][0]], size: match[1].length, name: (match[2] || '').trim() };
    }

    function conflictBlocks(lines) {
        const blocks = [];
        let open = null;
        let number = -1;
        for (const line of lines) {
            number += 1;
            const mark = readMark(line);
            if (!mark) continue;
            if (mark.kind === 'start' && (!open || mark.size <= open.size)) {
                // A second start of the same kind: the first one was never finished.
                open = { size: mark.size, start: number, common: -1, middle: -1, oursName: mark.name, baseName: '' };
            } else if (open && mark.size === open.size) {
                if (mark.kind === 'common' && open.common < 0 && open.middle < 0) {
                    open.common = number;
                    open.baseName = mark.name;
                } else if (mark.kind === 'middle' && open.middle < 0) {
                    if (!mark.name) open.middle = number;
                } else if (mark.kind === 'end') {
                    if (open.middle >= 0) blocks.push(finished(open, number, mark.name));
                    open = null;
                }
            }
        }
        return blocks;
    }

    function finished({ size, start, common, middle, oursName, baseName }, end, theirsName) {
        return {
            size, start, common, middle, end,
            ours: { from: start + 1, to: common < 0 ? middle : common, name: oursName },
            base: common < 0 ? null : { from: common + 1, to: middle, name: baseName },
            theirs: { from: middle + 1, to: end, name: theirsName }
        };
    }

    function conflictCuts(block, keep) {
        const { start, end, ours, theirs } = block;
        const kept = keep === 'ours' ? [ours] : keep === 'theirs' ? [theirs] : [ours, theirs];
        const cuts = [];
        let from = start;
        kept.filter(side => side.from < side.to).forEach(side => {
            if (side.from > from) cuts.push([from, side.from]);
            from = side.to;
        });
        cuts.push([from, end + 1]);
        return cuts;
    }

    // "refs/heads/main" is main, "a1b2c3d4... (Fix the store)" and "a1b2c3d (Fix the store)" are what stands in the brackets.
    function refName(name) {
        const text = String(name || '').replace(/^refs\/(?:heads|remotes|tags)\//, '');
        const commit = /^[0-9a-f]{7,64}(?:\.\.\.)? \((.+)\)$/.exec(text) || /^[0-9a-f]{7,64}\.\.\. (.+)$/.exec(text);
        if (commit) return commit[1];
        return /^[0-9a-f]{40,64}$/.test(text) ? text.slice(0, 7) : text;
    }

    return { looksLikeMark, conflictBlocks, conflictCuts, refName };
});
