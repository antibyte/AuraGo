/* Code Studio history pages: the rows of the commit list without the need to keep all of them. Every page remembers where it
   begins on the server and with which lanes, so it can be let go and laid out again exactly as it was.
   Runs in the code-studio bundle (window.CodeStudioHistoryPages) and under node (git-graph-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioGitGraphModel);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioHistoryPages = api;
})(typeof window !== 'undefined' ? window : null, GRAPH => {
    'use strict';

    // options:
    //   seed     the commit of the left lane
    //   plain    the commits have gaps, as in a search: they get no lanes
    //   branch   only the commits of this branch
    //   members  only these commits (a Set of hashes)
    // The list is as long as what was read so far; at(index) answers { hash, commit, row }, or null for a row that was let go.
    function createHistoryPages({ seed = '', plain = false, branch = '', members = null } = {}) {
        const pages = [];
        const places = new Map(); // hash -> index, for the rows that are there
        let carry = plain ? null : GRAPH.startCarry(seed);
        let frontier = [];
        let length = 0;
        let more = true;
        let next = 0;

        // The rows of an answer, from the state in which its page began.
        function lay(commits, begin) {
            let list = commits;
            let left = begin.frontier;
            if (branch) ({ kept: list, frontier: left } = GRAPH.keepBranch(commits, branch, begin.frontier));
            if (members) list = list.filter(commit => members.has(commit.hash));
            // A commit whose hash was searched for comes first, and can come again where it belongs.
            const lead = plain && begin.start ? pages[0].first : '';
            if (lead) list = list.filter(commit => commit.hash !== lead);
            if (plain) return { rows: list.map(commit => ({ hash: commit.hash, commit, row: null })), carry: null, frontier: left };
            const laid = GRAPH.layoutGraph(list, { carry: begin.carry });
            return { rows: list.map((commit, index) => ({ hash: commit.hash, commit, row: laid.rows[index] })), carry: laid.carry, frontier: left, width: laid.width };
        }

        function pageAt(index) {
            let low = 0;
            let high = pages.length - 1;
            while (low < high) {
                const middle = (low + high + 1) >> 1;
                if (pages[middle].start <= index) low = middle;
                else high = middle - 1;
            }
            return pages[low];
        }

        const note = page => page.rows.forEach((row, index) => places.set(row.hash, page.start + index));

        return {
            get length() { return length; },
            get more() { return more; },
            get next() { return next; },
            get carry() { return carry; },
            get loaded() { return pages.reduce((sum, page) => sum + (page.rows ? page.rows.length : 0), 0); },

            // answer: { commits, more, next_skip } for what begins at .next. asked: how many were asked for.
            append(answer, asked) {
                const page = { skip: next, asked, start: length, carry, frontier };
                const laid = lay(answer.commits, page);
                Object.assign(page, { rows: laid.rows, count: laid.rows.length, width: laid.width || 0, first: laid.rows.length ? laid.rows[0].hash : '' });
                ({ carry, frontier } = laid);
                // An empty page is only worth remembering for what it hands on.
                if (page.count) pages.push(page);
                length += page.count;
                more = !!answer.more;
                next = answer.next_skip || next + answer.commits.length;
                note(page);
                return page.count;
            },

            at(index) {
                if (index < 0 || index >= length) return null;
                const page = pageAt(index);
                return page.rows ? page.rows[index - page.start] : null;
            },

            indexOf: hash => (places.has(hash) ? places.get(hash) : -1),

            // The first page with rows between from and to that was let go: { skip, asked }.
            missing(from, to) {
                return pages.find(page => !page.rows && page.start < to && page.start + page.count > from) || null;
            },

            // Puts a page back. False when it is not the same any more: then the list is read anew.
            fill(page, answer) {
                const { rows } = lay(answer.commits, page);
                if (rows.length !== page.count) return false;
                page.rows = rows;
                note(page);
                return true;
            },

            // Lets go of everything further than so many rows from the window, but not of the page of a kept commit.
            release(from, to, spare, keep = []) {
                const kept = new Set(keep.map(hash => places.get(hash)).filter(index => index !== undefined).map(pageAt));
                pages.forEach(page => {
                    if (!page.rows || kept.has(page) || (page.start < to + spare && page.start + page.count > from - spare)) return;
                    page.rows.forEach(row => places.delete(row.hash));
                    page.rows = null;
                });
            },

            // The most lanes between two rows, by whole pages, so that the width changes seldom.
            width(from, to) {
                return pages.reduce((most, page) => (page.start < to && page.start + page.count > from ? Math.max(most, page.width) : most), 0);
            }
        };
    }

    return { createHistoryPages };
});
