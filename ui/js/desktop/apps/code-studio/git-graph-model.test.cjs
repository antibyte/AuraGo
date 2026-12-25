// Tests for the commit graph: whatever the lanes look like, every line leads from a commit to its parent.
// Run: node --test ui/js/desktop/apps/code-studio/git-graph-model.test.cjs
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const bundle = {};
for (const name of ['git-graph-model.js', 'git-history-pages.js']) {
    vm.runInThisContext(`(window => {${fs.readFileSync(path.join(__dirname, name), 'utf8')}\n})`, { filename: name })(bundle);
}
const GRAPH = bundle.CodeStudioGitGraphModel;
const { createHistoryPages } = bundle.CodeStudioHistoryPages;

// 'c b a' in short: one commit each, "name:parent,parent".
const commits = text => text.trim().split(/\s+/).map(part => {
    const [hash, parents = ''] = part.split(':');
    return { hash, parents: parents.split(',').filter(Boolean), refs: [] };
});
// The lines that go on after the last row.
const openEnds = carry => carry.lanes.filter(lane => lane && !lane.virtual).length;
const lanes = rows => rows.map(row => row.lane).join('');
const layout = (text, seed) => GRAPH.layoutGraph(commits(text), { seed }).rows;

// Follows the lines from row to row, as an eye would, and answers the connections it finds: "child>parent". It only looks at
// what is drawn. A line that begins or ends between two rows, or changes its colour there, is an error.
function trace(rows, open = 0) {
    const found = [];
    let alive = new Map();
    rows.forEach((row, index) => {
        const tops = row.segments.filter(segment => segment.half !== 'bottom');
        assert.deepEqual(tops.map(segment => segment.from).sort((a, b) => a - b), Array.from(alive.keys()).sort((a, b) => a - b), `row ${index}: every line goes on`);
        const below = new Map();
        const put = (lane, children, color) => {
            const entry = below.get(lane) || { children: new Set(), color };
            assert.equal(entry.color, color, `row ${index}: one line has one colour`);
            children.forEach(child => entry.children.add(child));
            below.set(lane, entry);
        };
        tops.forEach(segment => {
            const above = alive.get(segment.from);
            assert.equal(segment.color, above.color, `row ${index}: the colour stays`);
            if (segment.half === 'full') {
                assert.equal(segment.from, segment.to);
                assert.notEqual(segment.from, row.lane, `row ${index}: no line passes through the commit of another one`);
                put(segment.to, above.children, segment.color);
            } else {
                assert.equal(segment.to, row.lane);
                above.children.forEach(child => found.push(child + '>' + row.hash));
            }
        });
        row.segments.filter(segment => segment.half === 'bottom').forEach(segment => {
            assert.equal(segment.from, row.lane);
            put(segment.to, [row.hash], segment.color);
        });
        const outside = row.segments.filter(segment => Math.max(segment.from, segment.to) >= row.width);
        assert.deepEqual(outside, [], `row ${index}: the width holds all lines`);
        alive = below;
    });
    assert.equal(alive.size, open, 'lines that go on below the last row');
    return found.sort();
}

function edges(list) {
    const known = new Set(list.map(commit => commit.hash));
    return list.flatMap(commit => commit.parents.filter(parent => known.has(parent)).map(parent => commit.hash + '>' + parent)).sort();
}

test('a history without branches is one straight line', () => {
    const rows = layout('c:b b:a a', 'c');
    assert.equal(lanes(rows), '000');
    assert.deepEqual(rows[0].segments, [{ from: 0, to: 0, half: 'bottom', color: 0 }]);
    assert.deepEqual(rows[1].segments.map(segment => segment.half), ['top', 'bottom']);
    assert.deepEqual(rows[2].segments.map(segment => segment.half), ['top']);
    assert.deepEqual(trace(rows), ['b>a', 'c>b']);
});

test('a branch and its merge', () => {
    const text = 'm:c,f c:b f:b b:a a';
    const rows = layout(text, 'm');
    assert.equal(lanes(rows), '00100');
    assert.deepEqual(rows.map(row => row.isMerge), [true, false, false, false, false]);
    assert.deepEqual(trace(rows), edges(commits(text)));
});

test('the default branch keeps the left lane, also below newer branches', () => {
    const text = 'x:w y:v w:d d:c v:c c';
    const rows = layout(text, 'd');
    assert.equal(lanes(rows), '121020');
    // Nothing is drawn in the left lane before its commit.
    assert.ok(rows.slice(0, 3).every(row => row.segments.every(segment => segment.from > 0 && segment.to > 0)));
    assert.deepEqual(trace(rows), edges(commits(text)));
    assert.equal(rows[3].color, 0);
});

test('a merge of the default branch into a feature reaches the left lane before its commit does', () => {
    const text = 'm:f,d e:f f:b d:b b';
    const rows = layout(text, 'd');
    assert.deepEqual(trace(rows), edges(commits(text)));
    assert.equal(rows[0].segments.find(segment => segment.to === 0).color, 0);
});

test('a merge with many parents', () => {
    const text = 'o:a,b,c,d a:r b:r c:r d:r r';
    const rows = layout(text, 'o');
    assert.equal(lanes(rows), '001230');
    assert.equal(rows[0].width, 4);
    assert.deepEqual(trace(rows), edges(commits(text)));
});

test('two histories without a common start', () => {
    const text = 'b:a q:p a p';
    const rows = layout(text, 'b');
    assert.deepEqual(trace(rows), ['b>a', 'q>p']);
    assert.equal(lanes(rows), '0101');
});

test('a lane that ended is used again', () => {
    const rows = layout('c:b x:b b:a y:a a', 'c');
    assert.equal(lanes(rows), '01010');
    assert.notEqual(rows[1].color, rows[3].color, 'another branch, another colour');
});

test('fifteen branches at once', () => {
    const names = Array.from('abcdefghijklmno');
    const text = names.map(name => `${name}2:${name}1`).join(' ') + ' ' + names.map(name => `${name}1:r`).join(' ') + ' r';
    const rows = layout(text, 'r');
    assert.equal(Math.max(...rows.map(row => row.width)), 16);
    assert.deepEqual(trace(rows), edges(commits(text)));
    // Beside each other no two lines look the same.
    const fulls = rows[14].segments.slice().sort((a, b) => a.from - b.from);
    fulls.forEach((segment, index) => { if (index) assert.notEqual(segment.color, fulls[index - 1].color); });
});

test('a line takes a colour that no other line has, while there is one', () => {
    const { rows } = GRAPH.layoutGraph(wild(3000, 9), { seed: 'c0' });
    let shared = 0;
    rows.forEach((row, index) => {
        const above = index ? rows[index - 1].segments.filter(segment => segment.half !== 'top') : [];
        const colors = new Set(above.map(segment => segment.color));
        // A tip, or a branch that begins with this merge.
        const fresh = above.some(segment => segment.to === row.lane) ? [] : [row.color];
        row.segments.filter(segment => segment.half === 'bottom' && segment.to !== row.lane && !above.some(line => line.to === segment.to)).forEach(segment => fresh.push(segment.color));
        if (fresh.length === 1 && above.length < 7) shared += colors.has(fresh[0]) ? 1 : 0;
    });
    assert.equal(shared, 0);
});

test('a list that ends in the middle', () => {
    const { rows, carry } = GRAPH.layoutGraph(commits('c:b b:a'), { seed: 'c' });
    assert.deepEqual(trace(rows, 1), ['c>b']);
    assert.equal(openEnds(carry), 1);
    assert.equal(openEnds(GRAPH.startCarry('zzz')), 0, 'a lane nobody has reached is no history that goes on');
});

// A history as wild as it gets, always the same one: children before parents, up to four parents, several roots.
function wild(count, seed) {
    let value = seed;
    const random = most => { value = (value * 1103515245 + 12345) % 2147483648; return Math.floor(value / 2147483648 * most); };
    return Array.from({ length: count }, (_, index) => {
        const parents = new Set();
        const wanted = random(20) === 0 ? 0 : random(4) ? 1 : 2 + random(3);
        for (let turn = 0; turn < wanted; turn++) parents.add(index + 1 + random(random(5) ? 6 : 80));
        return { hash: 'c' + index, parents: Array.from(parents).filter(parent => parent < count).map(parent => 'c' + parent), refs: [] };
    });
}

test('pages are the same as one pass, and a page that was let go comes back as it was', () => {
    for (const seed of [1, 7, 42]) {
        const list = wild(2000, seed);
        const once = GRAPH.layoutGraph(list, { seed: 'c5' }).rows;
        assert.deepEqual(trace(once), edges(list));
        for (const size of [1, 7, 200]) {
            let carry = null;
            const paged = [];
            for (let at = 0; at < list.length; at += size) {
                const part = GRAPH.layoutGraph(list.slice(at, at + size), { seed: 'c5', carry });
                ({ carry } = part);
                paged.push(...part.rows);
            }
            assert.deepEqual(paged, once);
        }
        const pages = createHistoryPages({ seed: 'c5' });
        const answer = (skip, limit) => ({ commits: list.slice(skip, skip + limit), more: skip + limit < list.length, next_skip: Math.min(list.length, skip + limit) });
        while (pages.more) pages.append(answer(pages.next, 150), 150);
        assert.equal(pages.length, 2000);
        pages.release(900, 940, 200, ['c10']);
        assert.ok(pages.loaded <= 900, 'what is far away is let go');
        assert.equal(pages.at(10).hash, 'c10');
        assert.equal(pages.at(1999), null);
        assert.equal(pages.indexOf('c1999'), -1);
        for (let page = pages.missing(0, 2000); page; page = pages.missing(0, 2000)) assert.ok(pages.fill(page, answer(page.skip, page.asked)));
        assert.deepEqual(Array.from({ length: 2000 }, (_, index) => pages.at(index).row), once);
        assert.equal(pages.indexOf('c1234'), 1234);
    }
});

test('the history of this repository', t => {
    const log = spawnSync('git', ['log', '--date-order', '--format=%H %P', 'HEAD', '--branches', '--tags', '--remotes'], { cwd: __dirname, encoding: 'utf8', maxBuffer: 1 << 28 });
    if (log.status !== 0) return t.skip('there is no Git here');
    const list = log.stdout.trim().split('\n').map(line => { const [hash, ...parents] = line.split(' '); return { hash, parents, refs: [] }; });
    const start = process.hrtime.bigint();
    const { rows, carry, width } = GRAPH.layoutGraph(list, { seed: list[Math.floor(list.length / 9)].hash });
    const time = Number(process.hrtime.bigint() - start) / 1e6;
    // A copy that ends in the middle.
    const known = new Set(list.map(commit => commit.hash));
    const cut = new Set(list.flatMap(commit => commit.parents).filter(parent => !known.has(parent)));
    assert.equal(openEnds(carry) > 0, cut.size > 0);
    assert.deepEqual(trace(rows, openEnds(carry)), edges(list));
    t.diagnostic(`${list.length} commits, ${edges(list).length} lines, at most ${width} lanes, ${time.toFixed(1)} ms`);
});

test('the line of the open changes', () => {
    const straight = GRAPH.layoutGraph(commits('x:w w:b h:b b'), { seed: 'h' }).rows;
    assert.deepEqual(GRAPH.pendingLine(straight, 'h'), { lane: 0, end: 2, base: 0, color: 0 });
    // Newer commits stand on it: the line has a lane of its own, right of everything on its way.
    const covered = GRAPH.layoutGraph(commits('n:h x:h h:a a'), { seed: 'n' }).rows;
    const line = GRAPH.pendingLine(covered, 'h');
    assert.deepEqual(line, { lane: 2, end: 2, base: 0, color: 0 });
    assert.deepEqual(GRAPH.pendingSegment(line, -1), { from: 2, to: 2, half: 'bottom', color: 0, pending: true });
    assert.equal(GRAPH.pendingSegment(line, 1).half, 'full');
    assert.deepEqual(GRAPH.pendingSegment(line, 2), { from: 2, to: 0, half: 'top', color: 0, pending: true });
    assert.equal(GRAPH.pendingSegment(line, 3), null);
    assert.equal(GRAPH.pendingLine(covered, 'elsewhere'), null);
    assert.equal(GRAPH.pendingLine(layout('h:a a', 'h'), 'h').lane, 0);
});

test('only so many lanes are drawn', () => {
    const segments = [{ from: 1, to: 1, half: 'full' }, { from: 2, to: 9, half: 'bottom' }, { from: 9, to: 9, half: 'full' }];
    assert.deepEqual(GRAPH.visibleSegments(segments, 5), [segments[0], { from: 2, to: 5, half: 'bottom', cut: true }]);
    assert.equal(GRAPH.segmentPath(segments[0], 28, lane => lane * 10), 'M10 0V28');
    assert.match(GRAPH.segmentPath(segments[1], 28, lane => lane * 10), /^M20 14C20 21 90 [\d.]+ 90 28$/);
});

test('labels: a branch and its copies on servers are one', () => {
    const ref = (type, name, current = false) => ({ type, name, current });
    const refs = [ref('branch', 'a'), ref('branch', 'main', true), ref('remote', 'origin/main'), ref('remote', 'team/hub/main'), ref('remote', 'origin/old'), ref('tag', 'v1')];
    assert.deepEqual(GRAPH.refLabels(refs, ['origin', 'team/hub']).map(label => [label.kind, label.name, label.current, label.remotes.join()]), [
        ['branch', 'main', true, 'origin,team/hub'], ['branch', 'a', false, ''], ['remote', 'origin/old', false, ''], ['tag', 'v1', false, '']
    ]);
    // "origin/feature/main" is no copy of "main".
    assert.deepEqual(GRAPH.refLabels([ref('branch', 'main'), ref('remote', 'origin/feature/main')]).map(label => label.name), ['main', 'origin/feature/main']);
    assert.deepEqual(GRAPH.refLabels([ref('head', 'HEAD', true)]), [{ kind: 'head', name: 'HEAD', current: true, remotes: [] }]);
    assert.deepEqual(GRAPH.refLabels(null), []);
});

test('the drawing of a piece of the list is the same as that part of the whole', () => {
    const list = wild(80, 9);
    const { rows } = GRAPH.layoutGraph(list);
    const line = GRAPH.pendingLine(rows, 'c30');
    const paint = (from, to, more) => GRAPH.graphPaths({ from, to, above: 1, at: index => rows[index], line, head: 'c30', limit: 40, height: 28, x: lane => 10 + lane * 16, ...more });
    // Every step of a path with the row and the place in it, whatever the path begins with.
    const dots = (drawing, from) => drawing.dots.flatMap((d, color) => Array.from(d.matchAll(/M([\d.-]+) ([\d.-]+)a([\d.]+)/g), ([, x, y, r]) => `${color} ${x} ${Number(y) + from * 28} ${r}`)).sort();
    const whole = dots(paint(0, 81), 0);
    const parts = [[0, 20], [20, 33], [33, 81]].flatMap(([from, to]) => dots(paint(from, to), from)).sort();
    assert.equal(whole.length, 80); // 79 commits and the changes; the current commit is a path of its own
    assert.deepEqual(parts, whole);
    const owner = [[0, 20], [20, 33], [33, 81]].map(([from, to]) => !!paint(from, to).current.d);
    assert.deepEqual(owner, [false, true, false]);
    const strokes = drawing => drawing.lines.map(d => (d.match(/M/g) || []).length).reduce((sum, count) => sum + count, 0);
    assert.equal(strokes(paint(0, 33)) + strokes(paint(33, 81)), strokes(paint(0, 81)));
});

test('the dashes of the open changes stay in place and end at the current commit', () => {
    const list = commits('x:c h:a c:a a');
    const { rows } = GRAPH.layoutGraph(list);
    const line = GRAPH.pendingLine(rows, 'h');
    const paint = (from, to) => GRAPH.graphPaths({ from, to, above: 1, at: index => rows[index], line, head: 'h', limit: 9, height: 28, x: lane => 10 + lane * 16 });
    const start = d => Number(d.match(/^M[\d.]+ (-?[\d.]+)/)[1]);
    assert.equal(start(paint(0, 5).pending.d), 14);
    assert.equal((start(paint(1, 5).pending.d) + 28 - 14) % 6, 0);
    assert.equal(paint(3, 5).pending.d, '');
    // Without changes nothing is dashed, and a row that is not there yet is left out.
    const quiet = GRAPH.graphPaths({ from: 0, to: 4, above: 0, at: index => (index === 1 ? null : rows[index]), line: null, head: '', limit: 9, height: 28, x: lane => lane });
    assert.equal(quiet.pending.d, '');
    assert.equal(quiet.current.d, '');
    assert.equal(quiet.dots.join('').match(/M/g).length, 3);
});

test('a commit beyond the last lane there is room for is an arrow', () => {
    const { rows } = GRAPH.layoutGraph(commits('a:r b:r c:r r'));
    const { lines, dots } = GRAPH.graphPaths({ from: 0, to: 4, above: 0, at: index => rows[index], line: null, head: '', limit: 1, height: 20, x: lane => 10 + lane * 16 });
    assert.equal(lines.join('').match(/l4 4l-4 4/g).length, rows.filter(row => row.lane >= 1).length);
    assert.equal(dots.join('').match(/M/g).length, rows.filter(row => row.lane < 1).length);
});

test('a message without the line breaks of the terminal', () => {
    const long = 'The place under the pointer stays where it is. Before, the map jumped to its middle,';
    assert.equal(GRAPH.flowMessage(`${long}\nwhich made it hard to follow.\n\nCloses #42.`), `${long} which made it hard to follow.\n\nCloses #42.`);
    assert.equal(GRAPH.flowMessage('Short line.\nAnother one.'), 'Short line.\nAnother one.');
    // The second line of a point goes on, the next point does not.
    assert.equal(GRAPH.flowMessage(`- ${long}\n  and so on\n- next`), `- ${long} and so on\n- next`);
    const kept = [`${long}\n    indented code`, `${long}\nFixes: 12`, `${long}\n- a point`, '```\n' + `${long}\ncode\n` + '```', '', `${long}\n> quoted`];
    kept.forEach(text => assert.equal(GRAPH.flowMessage(text), text));
});

test('whether a server already has a commit', () => {
    const list = commits('n:m m:b,x h:b b:a x:a a');
    list[1].refs = [{ type: 'remote', name: 'origin/main' }];
    assert.equal(GRAPH.remoteWith(list, 'h'), '');
    assert.equal(GRAPH.remoteWith(list, 'n'), '');
    assert.equal(GRAPH.remoteWith(list, 'm'), 'origin/main');
    assert.equal(GRAPH.remoteWith(list, 'x'), 'origin/main');
    assert.equal(GRAPH.remoteWith(list, 'gone'), null);
    // The branch that ends there says more than one that goes on.
    list[3].refs = [{ type: 'remote', name: 'origin/old' }];
    assert.deepEqual(['m', 'b', 'a'].map(hash => GRAPH.remoteWith(list.concat(commits('a')), hash)), ['origin/main', 'origin/old', 'origin/old']);
});

test('the commits of one branch, page by page: its last one stands on the left', () => {
    const list = wild(600, 5);
    list[4].refs = [{ type: 'branch', name: 'topic' }];
    const parents = new Map(list.map(commit => [commit.hash, commit.parents]));
    const reach = new Set(['c4']);
    reach.forEach(hash => parents.get(hash).forEach(parent => reach.add(parent)));
    const branch = list.filter(commit => reach.has(commit.hash)); // what the server answers
    const pages = createHistoryPages({ seed: 'c4' });
    while (pages.more) pages.append({ commits: branch.slice(pages.next, pages.next + 50), more: pages.next + 50 < branch.length, next_skip: pages.next + 50 }, 50);
    const rows = Array.from({ length: pages.length }, (_, index) => pages.at(index));
    assert.deepEqual(rows.map(row => row.hash), branch.map(commit => commit.hash));
    assert.deepEqual([rows[0].hash, rows[0].row.lane], ['c4', 0]);
    assert.deepEqual(trace(rows.map(entry => entry.row)), edges(branch));
});

test('so many labels are drawn as can be read beside their number', () => {
    const label = (name, more) => ({ kind: 'branch', name, current: false, remotes: [], ...more });
    const long = label('feature/ground-stations');
    const fit = (labels, room, most = 3) => GRAPH.labelsThatFit(labels, room, most);
    // Two long names and the number for the third need 84 + 5 + 84 + 5 + 26.
    assert.deepEqual([205, 204, 203].map(room => fit([long, long, long], room)), [2, 2, 1]);
    // The last one needs no number behind it.
    assert.deepEqual([173, 172].map(room => fit([long, long], room)), [2, 1]);
    assert.deepEqual([fit([long, long], 0), fit([], 500), fit([long, long, long, long], 900), fit(Array(9).fill(long), Infinity, Infinity)], [1, 0, 3, 9]);
    assert.deepEqual([label('main'), label('feature/map'), label('feature/map', { remotes: ['origin'] }), label('über-alles'), label(String.fromCodePoint(0x5730).repeat(6))].map(item => GRAPH.labelRoom(item).short), [true, true, false, true, false]);
});

test('a list with gaps has no lanes', () => {
    const pages = createHistoryPages({ plain: true });
    assert.equal(pages.append({ commits: commits('a:b c'), more: false, next_skip: 2 }, 200), 2);
    assert.deepEqual([pages.at(0), pages.at(1)].map(entry => [entry.hash, entry.row]), [['a', null], ['c', null]]);
    assert.equal(pages.carry, null);
});

test('a commit that was searched for by its hash is listed once', () => {
    const pages = createHistoryPages({ plain: true });
    pages.append({ commits: commits('x a b'), more: true, next_skip: 2 }, 3);
    pages.append({ commits: commits('c x d'), more: false, next_skip: 5 }, 3);
    assert.deepEqual(Array.from({ length: pages.length }, (_, index) => pages.at(index).hash), ['x', 'a', 'b', 'c', 'd']);
    // Both pages come back as they were.
    pages.release(0, 1, 0);
    assert.equal(pages.at(3), null);
    assert.equal(pages.fill(pages.missing(3, 5), { commits: commits('c x d') }), true);
    pages.release(4, 5, 0);
    assert.equal(pages.fill(pages.missing(0, 2), { commits: commits('x a b') }), true);
    assert.deepEqual([pages.indexOf('x'), pages.indexOf('d')], [0, 4]);
});
