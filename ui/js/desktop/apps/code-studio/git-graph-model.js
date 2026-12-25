/* Code Studio commit graph: which lane a commit stands in, which lines pass it, and what the labels and filters say. Pure
   functions, no DOM. A commit is { hash, parents, author, subject, refs: [{ type, name, current }] }, children come before
   their parents.
   Runs in the code-studio bundle (window.CodeStudioGitGraphModel) and under node (git-graph-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioGitGraphModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    // Colour 0 belongs to the lane on the left. The others take turns.
    const COLORS = 7;
    const DASHES = 6; // pixels of a dash and its gap, as in the style sheet

    /* ---- Lanes ---- */

    // carry is what a page hands to the next one: { lanes: [{ hash, color, virtual } | null], nextColor }. A lane waits for
    // the commit with its hash. A virtual one only keeps its place: no line has reached it yet.
    function startCarry(seed) {
        return { lanes: seed ? [{ hash: seed, color: 0, virtual: true }] : [], nextColor: seed ? 0 : -1 };
    }

    // Gives every commit its place. Pages laid out one after the other, each with the carry of the one before, are the same
    // as everything at once. seed is the commit that has the left lane, whatever stands above it.
    //   row: { hash, lane, color, isMerge, width, segments: [{ from, to, half: 'top' | 'bottom' | 'full', color }] }
    // width counts the lanes the row needs. A lane never moves: it ends in its commit, and its place becomes free.
    function layoutGraph(commits, { seed = '', carry = null } = {}) {
        const start = carry || startCarry(seed);
        const lanes = start.lanes.map(lane => lane && { ...lane });
        let { nextColor } = start;
        let width = 0;

        const freeLane = from => {
            for (let index = from; index < lanes.length; index++) if (!lanes[index]) return index;
            return Math.max(from, lanes.length);
        };
        // A colour that no line has at the moment, else the one whose lines are fewest and furthest away. In turns, so that a
        // new branch does not get the colour of the one that just ended.
        const takeColor = index => {
            const cost = color => lanes.reduce((sum, lane, at) => (lane && lane.color === color && at !== index ? sum + 1 / Math.abs(at - index) : sum), 0);
            let best = 0;
            let least = Infinity;
            for (let turn = 0; nextColor >= 0 && turn < COLORS; turn++) {
                const color = 1 + (nextColor + turn) % COLORS;
                if (cost(color) < least) [best, least] = [color, cost(color)];
            }
            nextColor = best;
            return best;
        };

        const rows = commits.map(({ hash, parents = [] }) => {
            const waiting = [];
            lanes.forEach((lane, index) => { if (lane && lane.hash === hash) waiting.push(index); });
            const lane = waiting.length ? waiting[0] : freeLane(0);
            const color = waiting.length ? lanes[lane].color : takeColor(lane);
            const segments = [];
            let used = lane + 1;
            lanes.forEach((entry, index) => {
                if (!entry || entry.virtual) return;
                const ends = entry.hash === hash;
                segments.push({ from: index, to: ends ? lane : index, half: ends ? 'top' : 'full', color: entry.color });
                used = Math.max(used, index + 1);
            });
            waiting.forEach(index => { lanes[index] = null; });

            const [first, ...others] = parents.filter((parent, index) => parents.indexOf(parent) === index);
            if (first) {
                lanes[lane] = { hash: first, color, virtual: false };
                segments.push({ from: lane, to: lane, half: 'bottom', color });
            }
            others.forEach(parent => {
                let target = lanes.findIndex((entry, index) => index !== lane && entry && entry.hash === parent);
                if (target < 0) {
                    target = freeLane(lane + 1);
                    lanes[target] = { hash: parent, color: takeColor(target), virtual: false };
                }
                lanes[target].virtual = false;
                segments.push({ from: lane, to: target, half: 'bottom', color: lanes[target].color });
                used = Math.max(used, target + 1);
            });
            while (lanes.length && !lanes[lanes.length - 1]) lanes.pop();
            for (let index = 0; index < lanes.length; index++) lanes[index] = lanes[index] || null;
            width = Math.max(width, used);
            return { hash, lane, color, isMerge: others.length > 0, width: used, segments };
        });
        return { rows, width, carry: { lanes, nextColor } };
    }

    /* ---- The open changes above the commits ---- */

    // The line from the row of the open changes, which stands above rows[0], down to the commit they are based on. In the lane
    // of that commit when it is free up to the top, else in one of its own. null when the commit is not among the rows.
    function pendingLine(rows, head) {
        const end = rows.findIndex(row => row.hash === head);
        if (end < 0) return null;
        const taken = new Set();
        const take = segment => { taken.add(segment.from); taken.add(segment.to); };
        rows.slice(0, end).forEach(row => {
            taken.add(row.lane);
            row.segments.forEach(take);
        });
        const base = rows[end];
        const straight = !taken.has(base.lane) && !base.segments.some(segment => segment.half === 'top' && segment.from === base.lane);
        if (straight) return { lane: base.lane, end, base: base.lane, color: base.color };
        base.segments.filter(segment => segment.half !== 'bottom').forEach(take);
        let lane = base.lane + 1;
        while (taken.has(lane)) lane += 1;
        return { lane, end, base: base.lane, color: base.color };
    }

    // The piece of that line in one row. index -1 is the row of the open changes itself.
    function pendingSegment(line, index) {
        if (!line || index > line.end) return null;
        const at = { color: line.color, pending: true };
        if (index < 0) return { from: line.lane, to: line.lane, half: 'bottom', ...at };
        return index < line.end ? { from: line.lane, to: line.lane, half: 'full', ...at } : { from: line.lane, to: line.base, half: 'top', ...at };
    }

    /* ---- Words ---- */

    // The body of a message without its line breaks at 72 characters: they are made for a terminal and look torn in a narrow
    // place. Paragraphs, lists, code, quotes and lines like "Fixes: 12" stay as they are.
    function flowMessage(text) {
        const out = [];
        let before = ''; // the line as it was written
        let list = false;
        let fence = false;
        String(text || '').split('\n').forEach(line => {
            const word = line.trim().split(/\s/)[0];
            const starts = /^\s*([-*+\u2022>#|]|\d+[.)]\s|[\w-]+: \S)/.test(line);
            const inside = list ? /^\s/.test(line) : !/^\s/.test(line) && !/^\s/.test(before);
            const wrapped = before.trim() && word && before.length + 1 + word.length >= 60;
            if (wrapped && inside && !starts && !fence && !line.startsWith('```')) out[out.length - 1] += ' ' + line.trim();
            else {
                out.push(line);
                list = /^\s*([-*+\u2022]|\d+[.)])\s/.test(line);
            }
            if (line.startsWith('```')) fence = !fence;
            before = line;
        });
        return out.join('\n');
    }

    /* ---- Drawing ---- */

    // The path of a segment in a row of this height. x(lane) is the middle of a lane.
    // top is the upper edge of the row.
    function segmentPath({ from, to, half }, height, x, top = 0) {
        const start = top + (half === 'bottom' ? height / 2 : 0);
        const end = top + (half === 'top' ? height / 2 : height);
        if (from === to) return `M${x(from)} ${start}V${end}`;
        const span = end - start;
        const [a, b] = half === 'top' ? [0.64, 0.5] : [0.5, 0.36];
        return `M${x(from)} ${start}C${x(from)} ${start + span * a} ${x(to)} ${start + span * b} ${x(to)} ${end}`;
    }

    // What is drawn when only so many lanes have room: the segments that begin or end there. Those that lead further to the
    // right end at the edge.
    function visibleSegments(segments, limit) {
        return segments.filter(({ from, to }) => Math.min(from, to) < limit)
            .map(segment => (Math.max(segment.from, segment.to) < limit ? segment : { ...segment, from: Math.min(segment.from, limit), to: Math.min(segment.to, limit), cut: true }));
    }

    /* ---- Labels ---- */

    // The labels of a commit. A branch and its copies on servers that stand at the same commit are one label.
    //   { kind: 'branch' | 'remote' | 'tag' | 'head', name, current, remotes: [names of the servers] }
    // The checked-out branch comes first, then branches, remote branches, tags.
    function refLabels(refs, remotes = []) {
        const list = refs || [];
        const serverOf = (name, branch) => {
            if (!name.endsWith('/' + branch)) return '';
            const server = name.slice(0, -branch.length - 1);
            return remotes.length ? (remotes.includes(server) ? server : '') : server.includes('/') ? '' : server;
        };
        const joined = new Set();
        const labels = list.filter(ref => ref.type === 'branch' || ref.type === 'head').map(ref => {
            const servers = [];
            if (ref.type === 'branch') {
                list.forEach(other => {
                    const server = other.type === 'remote' ? serverOf(other.name, ref.name) : '';
                    if (!server) return;
                    servers.push(server);
                    joined.add(other);
                });
            }
            return { kind: ref.type, name: ref.name, current: !!ref.current, remotes: servers };
        });
        const rest = type => list.filter(ref => ref.type === type && !joined.has(ref)).map(ref => ({ kind: type, name: ref.name, current: false, remotes: [] }));
        labels.sort((a, b) => Number(b.current) - Number(a.current));
        return [...labels, ...rest('remote'), ...rest('tag')];
    }

    // Pixels of a label as .cs-git-ref in the style sheet draws it: a sign, a wide one counts twice, the sides, a picture, the gap to
    // the next one, the number behind them. least: what a long name is cut to when there is little room, its beginning.
    const LABEL = { sign: 6.2, sides: 12, picture: 15, gap: 5, number: 26, least: 84 };

    // The room that a label needs, and whether its name is short: that one is never cut.
    function labelRoom({ kind, name, remotes }) {
        const signs = [...name].reduce((sum, sign) => sum + (sign.codePointAt(0) < 0x1100 ? 1 : 2), 0);
        const icons = (kind === 'tag' || kind === 'remote' ? 1 : 0) + (remotes.length ? 1 : 0);
        const whole = Math.ceil(signs * LABEL.sign + LABEL.sides + icons * LABEL.picture);
        return whole <= LABEL.least ? { least: whole, short: true } : { least: LABEL.least, short: false };
    }

    // How many of the labels can be read in so many pixels, with the number that stands for the others. The first is always drawn.
    function labelsThatFit(labels, room, most) {
        let used = 0;
        let count = 0;
        for (const label of labels.slice(0, most)) {
            used += labelRoom(label).least;
            if (count && used + (count + 1 < labels.length ? LABEL.gap + LABEL.number : 0) > room) break;
            used += LABEL.gap;
            count += 1;
        }
        return count;
    }

    /* ---- Who has a commit ---- */

    // The remote branch that already has the commit and is nearest to it, '' when none has it, null when these commits do not
    // tell. Every branch that has a commit begins above it, so everything down to the commit is enough.
    function remoteWith(commits, hash) {
        const seen = new Map();
        for (const commit of commits) {
            const label = (commit.refs || []).find(ref => ref.type === 'remote');
            const name = label ? label.name : seen.get(commit.hash) || '';
            if (commit.hash === hash) return name;
            seen.delete(commit.hash);
            if (name) (commit.parents || []).forEach(parent => { if (!seen.has(parent)) seen.set(parent, name); });
        }
        return null;
    }

    // The drawing of the rows from..to as paths, one for each colour, so that a browser has a few elements to deal with instead
    // of some for every row. The list has `above` rows (0 or 1) for the open changes before the commits.
    //   at(index) => a row of layoutGraph, or null     line: see pendingLine     head: the hash of the current commit
    function graphPaths({ from, to, above, at, line, head, limit, height, x }) {
        const lines = Array(COLORS + 1).fill('');
        const dots = Array(COLORS + 1).fill('');
        const current = { d: '', color: 0 };
        const pending = { d: '', color: line ? line.color : 0 };
        const circle = (lane, y, r) => `M${x(lane) - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
        // A commit further to the right than there is room for is only an arrow in its direction.
        const arrow = y => `M${x(limit) - 3} ${y - 4}l4 4l-4 4`;
        for (let index = Math.max(from, above); index < to; index++) {
            const row = at(index - above);
            if (!row) continue;
            const top = (index - from) * height;
            const y = top + height / 2;
            visibleSegments(row.segments, limit).forEach(segment => { lines[segment.color] += segmentPath(segment, height, x, top); });
            if (row.lane >= limit) lines[row.color] += arrow(y);
            else if (row.hash === head) Object.assign(current, { d: circle(row.lane, y, 4.5), color: row.color });
            else dots[row.color] += circle(row.lane, y, row.isMerge ? 3.5 : 4.5);
        }
        if (!above) return { lines, dots, current, pending };
        const lane = line ? line.lane : 0;
        const begin = height / 2 - from * height;
        if (from === 0 && lane < limit) dots[pending.color] += circle(lane, begin, 3);
        if (from === 0 && lane >= limit) lines[pending.color] += arrow(begin);
        if (line && lane < limit && from <= line.end + above) {
            const edge = (line.end + above - from) * height; // the upper edge of the commit the changes are based on
            // The dashes stay where they are while the list is scrolled.
            const start = begin < 0 ? begin + Math.floor(-begin / DASHES) * DASHES : begin;
            pending.d = `M${x(lane)} ${start}V${Math.min(edge, (to - from) * height)}`;
            if (line.end + above < to) pending.d += segmentPath(visibleSegments([pendingSegment(line, line.end)], limit)[0], height, x, edge).replace('M', 'L');
        }
        return { lines, dots, current, pending };
    }

    return { layoutGraph, startCarry, pendingLine, pendingSegment, segmentPath, visibleSegments, graphPaths, refLabels, labelRoom, labelsThatFit, remoteWith, flowMessage };
});
