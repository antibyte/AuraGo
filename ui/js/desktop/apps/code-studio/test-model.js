/* What is known about the tests of a workspace: found in the source, waiting, running, passed, failed, skipped, no result.
     createTestModel() ->
       owners(list)            who has tests: [{ key, dir, whole, caseOf(tests, event), unitOf({ file, place }), ... }], one for each
                               project and tool. whole: the tool names no single tests. unitOf: what is compiled or loaded in
                               one piece. Who is no longer in the list goes with its tests
       discover(key, tests, files)   the tests of its source, as test-scan.js gives them; files: only these were read again
       begin(key, scope, { isQuiet })   a run was asked for. Gives the run, which the caller keeps for the calls below. scope:
                               null for all, { files } or { tests }. What it covers waits now; isQuiet: the run is an old one
                               that is only read again, and nothing waits. Set run.order to the time of the start and
                               run.context to the one of testCommand() when they are known. With run.isSoft a file that does not
                               compile counts for nothing: that is nothing special while somebody types
       apply(run, event)       an event of test-events.js. true when the views have to be drawn again
       finish(run, { isComplete, exitCode })   what did not get to its end has no result. A tool that ended with a failure is
                               never green: when no test in the list tells why, or fewer than the tool has counted, a notice
                               says so. exitCode null: nobody knows how it ended
       cancel(run)             it was never started: everything is as before
       rows({ filter, failed, isOpen(node), always })   the tree as a list of { key, kind, depth, node, open, notice }
       counts(key) stateOf(node) failed(key) notices(key) tally(run) node(key) test(key, id) known(key, files) outputOf(node)
   A node is { key, kind: 'project' | 'file' | 'group' | 'test', name, parent, children, owner, test, file, line, result, sums }.
     result  { state, ms, cached, reason, failure, run, count, bad }, the last one, also while the test waits again. When it
             ran several times in one run: count times, bad of them failed, and then it has failed, with the first failure
     sums    how many tests in it are passed, failed, skipped, running, waiting, none and unknown; bad: how many had failed
             when they ran last; errors: what went wrong outside of the tests
   What went wrong outside of the tests is kept by test-notices.js.
   A test that has others in it is not counted itself, unless it failed by itself: the tests in it are. A run changes only the
   tests it covers or reports, and green is only what has said so. A result never makes way for the one of an older run. */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioTestEvents, root && root.CodeStudioTestNotices);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTestModel = api;
})(typeof window !== 'undefined' ? window : null, (EVENTS, NOTICES) => {
    'use strict';

    const { testId, workspaceFile } = EVENTS;
    const { TROUBLE, isSoft } = NOTICES;
    const STATES = ['passed', 'failed', 'skipped', 'running', 'waiting', 'none', 'unknown'];
    const OUTCOMES = ['skipped', 'passed', 'failed'];
    const OUTPUT_HEAD = 16 * 1024;
    const OUTPUT_TAIL = 48 * 1024;
    const OUTPUT_ALL = 12 * 1024 * 1024;   // of all tests of a run together

    const noSums = () => ({ passed: 0, failed: 0, skipped: 0, running: 0, waiting: 0, none: 0, unknown: 0, bad: 0, errors: 0 });
    const isBefore = (one, other) => one !== other && one.order < other.order;
    const hasTrouble = node => node.sums.bad > 0 || node.sums.errors > 0;

    function createTestModel() {
        const roots = new Map();    // by the key of the owner
        const nodes = new Map();    // by the key of the node
        const bad = new Set();      // the nodes that count as failed
        let born = 0;

        /* ---- Counting ---- */

        function add(node, sums, sign) {
            for (let at = node; at; at = at.parent) Object.keys(sums).forEach(name => { at.sums[name] += sign * sums[name]; });
        }

        // What the node counts for itself, in all that it is in. next: { state, bad, errors }, null when it goes.
        function count(node, next) {
            const old = node.counted;
            if (old && next && old.state === next.state && old.bad === next.bad && old.errors === next.errors) return false;
            for (const [one, sign] of [[old, -1], [next, 1]]) {
                if (one) add(node, { bad: one.bad, errors: one.errors, ...(one.state ? { [one.state]: 1 } : {}) }, sign);
            }
            node.counted = next;
            return true;
        }

        const liveOf = node => (node.live && !node.live.run.isQuiet ? node.live : null);
        const leafState = node => (liveOf(node) ? node.live.state : node.result ? node.result.state : 'unknown');

        function hasFailedByItself(node) {
            const { result } = node;
            if (!result || result.state !== 'failed') return false;
            // Only a test in it has failed, says the tool. When none is known, this one has to show it.
            return !!result.failure || node.sums.bad === (node.counted ? node.counted.bad : 0);
        }

        function settle(node) {
            const { kind, result } = node;
            const next = { state: '', bad: 0, errors: 0 };
            if (kind === 'group') {
                next.errors = result && result.state === 'failed' ? 1 : 0;
            } else if (kind === 'project') {
                next.errors = node.notices.filter(notice => TROUBLE.includes(notice.code) && !isSoft(notice)).length + (result && result.state === 'failed' ? 1 : 0);
            } else if (kind === 'test' && !node.children.length) {
                next.state = leafState(node);
                next.bad = result && result.state === 'failed' ? 1 : 0;
            } else if (kind === 'test') {
                next.bad = hasFailedByItself(node) ? 1 : 0;
                if (!liveOf(node)) next.state = next.bad ? 'failed' : result && result.state === 'none' && result.hasBegun ? 'none' : '';
            }
            if (next.bad || kind === 'group' && next.errors) bad.add(node);
            else bad.delete(node);
            if (count(node, next) && node.parent && node.parent.kind === 'test') settle(node.parent);
        }

        function stateOf(node) {
            const { sums } = node;
            if (node.kind === 'project' ? node.owner.whole : node.kind === 'test' && !node.children.length) return leafState(node);
            if (sums.running || liveOf(node) && node.live.state === 'running') return 'running';
            if (sums.failed || sums.errors) return 'failed';
            if (sums.waiting) return 'waiting';
            if (sums.none) return 'none';
            if (sums.unknown) return 'unknown';
            return sums.passed ? 'passed' : sums.skipped ? 'skipped' : 'unknown';
        }

        /* ---- Nodes ---- */

        function addNode(parent, kind, id, name, more) {
            const node = {
                key: `${parent.owner.key}\n${id}`, kind, name, parent, children: [], owner: parent.owner, test: null, file: '', line: 0,
                result: null, live: null, asked: null, output: null, outputRun: null, sums: noSums(), counted: null, isFound: false, isSorted: true, born: born += 1, ...more
            };
            nodes.set(node.key, node);
            parent.children.push(node);
            parent.isSorted = false;
            settle(node);
            settle(parent);
            return node;
        }

        // A file is there for what is in it, and so is a group that only a run has named.
        function leave(parent) {
            settle(parent);
            if (!parent.children.length && (parent.kind === 'file' || parent.kind === 'group' && !parent.isFound)) removeNode(parent);
        }

        function removeNode(node) {
            node.children.slice().forEach(child => { if (nodes.has(child.key)) removeNode(child); });
            if (!nodes.has(node.key)) return;    // went with the last one in it
            const { parent } = node;
            count(node, null);
            bad.delete(node);
            nodes.delete(node.key);
            if (!parent) return;
            parent.children.splice(parent.children.indexOf(node), 1);
            leave(parent);
        }

        function moveNode(node, parent) {
            const old = node.parent;
            if (old === parent) return;
            add(old, node.sums, -1);
            old.children.splice(old.children.indexOf(node), 1);
            node.parent = parent;
            parent.children.push(node);
            parent.isSorted = false;
            add(parent, node.sums, 1);
            settle(parent);
            leave(old);
        }

        function each(node, visit) {
            node.children.forEach(child => {
                visit(child);
                each(child, visit);
            });
        }

        function sorted(node) {
            if (node.isSorted) return node.children;
            node.children.sort(node.kind === 'project' ? (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
                : (a, b) => (a.line && b.line ? a.line - b.line : a.line ? -1 : b.line ? 1 : 0) || a.born - b.born);
            node.isSorted = true;
            return node.children;
        }

        const notices = NOTICES.createTestNotices({ each, settle, pathOf: (...one) => pathOf(...one) });

        /* ---- Who has tests ---- */

        function owners(list) {
            const keys = new Set(list.map(owner => owner.key));
            [...roots.values()].filter(root => !keys.has(root.key)).forEach(removeNode);
            const old = new Map(roots);
            roots.clear();
            list.forEach(owner => {
                const root = old.get(owner.key) || {
                    key: owner.key, kind: 'project', name: '', parent: null, children: [], test: null, file: '', line: 0, result: null, live: null, sums: noSums(), counted: null, isSorted: true, born: 0, notices: [], run: null, templates: null
                };
                Object.assign(root, { owner, templates: null });
                each(root, node => { node.owner = owner; });
                roots.set(owner.key, root);
                nodes.set(owner.key, root);
            });
        }

        /* ---- Where a test belongs ---- */

        const nodeOf = (root, id) => nodes.get(`${root.key}\n${id}`);
        const idAbove = (test, depth) => testId(test.place, test.path.slice(0, depth - 1), test.path[depth - 1]);

        // Go and Rust do not say in which file a test is that the source does not show. It stands below its package then.
        function fileNode(root, file, place) {
            const name = file || place || '.';
            const id = (file ? 'file:' : 'place:') + name;
            return nodeOf(root, id) || addNode(root, 'file', id, name, { file });
        }

        // The tests with a table, by their place. Everything else is found by its path.
        function templateOf(root, test) {
            if (!root.owner.caseOf) return null;
            if (!root.templates) {
                root.templates = new Map();
                each(root, node => {
                    if (!node.isFound || !node.test.template) return;
                    if (!root.templates.has(node.test.place)) root.templates.set(node.test.place, []);
                    root.templates.get(node.test.place).push(node.test);
                });
            }
            const some = root.templates.get(test.place);
            const found = some && root.owner.caseOf(some, test);
            return found ? nodeOf(root, found.id) || null : null;
        }

        // What a case is called below its template: the parts that differ.
        function caseName(template, test) {
            const own = test.path.length === template.path.length ? test.path.filter((name, at) => name !== template.path[at]) : [];
            if (test.name !== template.name || !own.length) own.push(test.name);
            return own.join(' › ');
        }

        function nodeOfEvent(root, event) {
            const known = nodeOf(root, event.id);
            if (known) return known;
            const test = {};
            for (const name of ['id', 'name', 'path', 'file', 'line', 'place', 'n', 'groups', 'group']) if (event[name] !== undefined) test[name] = event[name];
            const kind = event.group ? 'group' : 'test';
            const template = templateOf(root, test);
            if (template) return addNode(template, kind, event.id, caseName(template.test, test), { test, file: event.file || template.file, line: event.line });
            let depth = test.path.length;
            while (depth && !nodeOf(root, idAbove(test, depth))) depth -= 1;
            let parent = depth ? nodeOf(root, idAbove(test, depth)) : fileNode(root, event.file, event.place);
            const groups = test.groups === undefined ? test.path.length : test.groups;
            for (; depth < test.path.length; depth += 1) {
                const isGroup = depth < groups;
                const around = { id: idAbove(test, depth + 1), name: test.path[depth], path: test.path.slice(0, depth), file: event.file, line: 0, place: test.place };
                if (isGroup) around.group = true;
                if (groups < depth) around.groups = groups;
                parent = addNode(parent, isGroup ? 'group' : 'test', around.id, around.name, { test: around, file: event.file || parent.file });
            }
            return addNode(parent, kind, event.id, event.name, { test, file: event.file || parent.file, line: event.line });
        }

        function discover(key, tests, files) {
            const root = roots.get(key);
            if (!root) return;
            const read = files && new Set(files);
            const ids = new Set(tests.map(test => test.id));
            const gone = [];
            each(root, node => { if (node.isFound && !ids.has(node.test.id) && (!read || read.has(node.test.file))) gone.push(node); });
            root.templates = null;
            // First the ones around the others.
            [...tests].sort((a, b) => a.path.length - b.path.length).forEach(test => {
                const above = test.path.length ? nodeOf(root, idAbove(test, test.path.length)) : null;
                const parent = above && above.isFound && above.test.file === test.file ? above : fileNode(root, test.file, test.place);
                const kind = test.group ? 'group' : 'test';
                const known = nodeOf(root, test.id);
                if (known && known.kind === kind) {
                    if (known.line !== test.line) known.parent.isSorted = false;
                    Object.assign(known, { test, name: test.name, file: test.file, line: test.line, isFound: true });
                    moveNode(known, parent);
                    return;
                }
                if (known) removeNode(known);
                // The parent can have gone with its last test.
                addNode(nodes.get(parent.key) || fileNode(root, test.file, test.place), kind, test.id, test.name, { test, file: test.file, line: test.line, isFound: true });
            });
            gone.forEach(node => { if (nodes.get(node.key) === node) removeNode(node); });
        }

        /* ---- A run ---- */

        function covered(root, scope) {
            const inside = new Set();
            const take = node => {
                inside.add(node);
                node.children.forEach(take);
            };
            if (scope && scope.tests) {
                scope.tests.map(test => nodeOf(root, test.id)).filter(Boolean).forEach(take);
            } else {
                const files = scope && scope.files && new Set(scope.files);
                root.children.filter(node => !files || files.has(node.file)).forEach(take);
            }
            return inside;
        }

        function begin(key, scope = null, { isQuiet = false, order = Infinity } = {}) {
            const root = roots.get(key);
            const run = { key, scope, isQuiet, order, context: null, notices: [], isOver: false, isComplete: false, isIncomplete: false, hasGone: false, failures: 0, counted: 0, kept: 0, before: null };
            if (!root) return run;
            covered(root, scope).forEach(node => {
                if (node.asked && isBefore(run, node.asked) || node.live && isBefore(run, node.live.run) || node.result && isBefore(run, node.result.run)) return;
                node.asked = run;
                if (node.kind === 'test') node.live = { state: 'waiting', run };
                settle(node);
            });
            if (root.run && isBefore(run, root.run)) return run;
            run.before = { run: root.run, notices: root.notices };
            notices.begin(root, run);
            Object.assign(root, { run, live: { state: 'running', run } });
            settle(root);
            return run;
        }

        function cancel(run) {
            const root = roots.get(run.key);
            if (!root) return;
            each(root, node => {
                if (node.asked === run) node.asked = null;
                if (!node.live || node.live.run !== run) return;
                node.live = null;
                settle(node);
            });
            if (root.run !== run) {
                // A newer one that is not started either must not bring this one back.
                if (root.run && root.run.before && root.run.before.run === run) root.run.before = run.before;
                return;
            }
            Object.assign(root, run.before, { live: null });
            settle(root);
        }

        const pathOf = (root, run, file) => workspaceFile(file, run.context || { dir: root.owner.dir });

        function keepOutput(node, run, text) {
            if (!node.output) node.output = { head: '', tail: '', isCut: false };
            const { output } = node;
            if (run.kept > OUTPUT_ALL) {
                output.isCut = true;
                return;
            }
            run.kept += text.length;
            const free = output.tail ? 0 : OUTPUT_HEAD - output.head.length;
            output.head += text.slice(0, free);
            output.tail += text.slice(free);
            if (output.tail.length <= 2 * OUTPUT_TAIL) return;
            output.tail = output.tail.slice(-OUTPUT_TAIL);
            output.isCut = true;
        }

        function apply(run, event) {
            const root = roots.get(run.key);
            if (!root) return false;
            if (event.type === 'sum') {
                run.counted += event.failed;
                return false;
            }
            // A tool that names no tests ends with a code of its own when one of them fails. That is its result.
            if (event.type === 'notice') return !(root.owner.whole && event.code === 'run_error') && notices.add(root, run, event);
            const node = event.type === 'output' ? nodeOf(root, event.id) : nodeOfEvent(root, event);
            if (!node) return false;
            if (node.result && isBefore(run, node.result.run) || node.live && isBefore(run, node.live.run)) {
                run.hasGone = true;
                return false;
            }
            if (node.outputRun !== run) Object.assign(node, { output: null, outputRun: run });
            if (event.type === 'output') {
                keepOutput(node, run, event.text);
                return false;
            }
            // The source knows better than the tool where the test is now.
            if (!node.isFound && event.line && node.line !== event.line) {
                node.line = event.line;
                node.parent.isSorted = false;
            }
            if (event.type === 'start') {
                node.live = { state: 'running', run };
            } else {
                const old = node.result && node.result.run === run ? node.result : null;
                node.result = joined(event.again ? old && old.before : old, event, event.failure && placed(root, run, event.failure), run);
                run.failures += node.result.bad - (old ? old.bad : 0);
                node.live = null;
            }
            settle(node);
            return !run.isQuiet || event.type === 'end';
        }

        // One more end of a test in the same run. The failure stays the answer, whoever comes after it.
        function joined(before, { state, ms, cached, reason = '' }, failure, run) {
            const now = { state, ms, cached, reason, failure, run, hasBegun: true, count: 1, bad: state === 'failed' ? 1 : 0, before: null };
            if (!before) return now;
            const isWorse = OUTCOMES.indexOf(state) > OUTCOMES.indexOf(before.state) || state === 'failed' && !before.failure;
            const times = [before.ms, ms].filter(Number.isFinite);
            return {
                ...(isWorse ? now : before), cached, ms: times.length ? times.reduce((sum, one) => sum + one) : null,
                count: before.count + 1, bad: before.bad + now.bad, before: { ...before, before: null }
            };
        }

        function placed(root, run, failure) {
            const also = failure.also && failure.also.map(one => ({ ...one, path: pathOf(root, run, one.file) }));
            return { ...failure, path: pathOf(root, run, failure.file), ...(also ? { also } : {}) };
        }

        function finish(run, { isComplete = false, exitCode = null } = {}) {
            const root = roots.get(run.key);
            if (root) notices.doubt(root, run, exitCode);
            Object.assign(run, { isOver: true, isComplete: isComplete && !run.isIncomplete, exitCode });
            if (root) notices.finish(root, run);
            run.before = null;
            if (!root) return;
            const gone = new Set();
            each(root, node => {
                const isOpen = !!node.live && node.live.run === run;
                if (node.asked !== run && !isOpen) return;
                node.asked = null;
                if (node.kind === 'group') {
                    // It only says something when it fails.
                    if (node.result && isBefore(node.result.run, run)) node.result = null;
                } else if (isOpen) {
                    const hasBegun = node.live.state === 'running';
                    node.live = null;
                    // A case that a whole run does not name any more is no longer in the table.
                    if (run.isComplete && !hasBegun && !node.isFound) gone.add(node);
                    else node.result = { state: 'none', ms: null, cached: false, reason: '', failure: null, run, hasBegun, count: 0, bad: 0, before: null };
                }
                settle(node);
            });
            const hasOthers = node => node.children.some(child => !gone.has(child) || hasOthers(child));
            gone.forEach(node => { if (nodes.get(node.key) === node && !hasOthers(node)) removeNode(node); });
            if (root.live && root.live.run === run) root.live = null;
            if (root.owner.whole && !(root.result && isBefore(run, root.result.run))) root.result = { state: !run.isComplete ? 'none' : exitCode === 0 ? 'passed' : 'failed', run };
            settle(root);
        }

        /* ---- What the views show ---- */

        // The rows of a tree with one project begin with its files, unless always wants the project as well.
        function rows({ filter = '', failed = false, isOpen = () => true, always = false } = {}) {
            const list = [];
            const canShow = node => !failed || hasTrouble(node);

            // Whether something in the node fits. missing: the words that nothing around it has.
            function visit(node, depth, missing) {
                if (!canShow(node)) return false;
                const name = missing.length ? node.name.toLowerCase() : '';
                const still = missing.filter(word => !name.includes(word));
                const at = list.length;
                const open = node.children.some(canShow) ? !!isOpen(node) : null;
                list.push({ key: node.key, kind: node.kind, depth, node, open });
                let fits = !still.length;
                if (open || still.length) {
                    sorted(node).forEach(child => { fits = visit(child, depth + 1, still) || fits; });
                    if (!open) list.length = at + 1;
                }
                if (!fits) list.length = at;
                return fits;
            }

            const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
            roots.forEach(root => {
                const at = list.length;
                const trouble = words.length ? [] : root.notices.filter(one => TROUBLE.includes(one.code));
                const hasRow = always || roots.size > 1 || !!root.owner.whole;
                const open = trouble.length || root.children.some(canShow) ? !hasRow || !!isOpen(root) : null;
                if (hasRow) list.push({ key: root.key, kind: 'project', depth: 0, node: root, open });
                const depth = hasRow ? 1 : 0;
                const first = list.length;
                trouble.forEach(notice => list.push({ key: notice.key, kind: 'notice', depth, node: root, notice, open: null }));
                sorted(root).forEach(node => visit(node, depth, words));
                const isWanted = list.length > first || !words.length && canShow(root) && (!failed || root.owner.whole);
                if (!isWanted) list.length = at;
                else if (hasRow && !open) list.length = first;
            });
            return list;
        }

        function counts(key) {
            const all = { ...noSums(), isIncomplete: false };
            roots.forEach(root => {
                if (key !== undefined && key !== root.key) return;
                Object.keys(root.sums).forEach(name => { all[name] += root.sums[name]; });
                if (root.run && root.run.isOver && !root.run.isComplete) all.isIncomplete = true;
            });
            return { ...all, total: STATES.reduce((sum, state) => sum + all[state], 0) };
        }

        // In the order of the tree: tests and groups that count as failed, also while they run again.
        function failed(key) {
            const places = new Map([...roots.values()].map((root, at) => [root, at]));
            const placeOf = node => {
                if (!places.has(node)) sorted(node.parent).forEach((child, at) => places.set(child, at));
                return places.get(node);
            };
            const wayOf = node => (node ? [...wayOf(node.parent), placeOf(node)] : []);
            return [...bad].filter(node => key === undefined || node.owner.key === key).map(node => ({ node, way: wayOf(node) })).sort((a, b) => {
                const at = a.way.findIndex((place, depth) => place !== b.way[depth]);
                return at < 0 ? a.way.length - b.way.length : a.way[at] - (at < b.way.length ? b.way[at] : -1);
            }).map(({ node }) => node);
        }

        // What a run has said so far: { done, total, passed, failed, skipped, none }. The cases of a table are only known when
        // they come, so total can grow.
        function tally(run) {
            const root = roots.get(run.key);
            const all = { done: 0, total: 0, passed: 0, failed: 0, skipped: 0, none: 0 };
            if (root) {
                each(root, node => {
                    if (node.kind !== 'test') return;
                    if (node.children.length) {
                        if (node.result && node.result.run === run && node.counted.state) all[node.counted.state] += 1;
                        return;
                    }
                    if (node.live && node.live.run === run) all.total += 1;
                    else if (node.result && node.result.run === run) all[node.result.state] += 1;
                });
            }
            all.done = all.passed + all.failed + all.skipped + all.none;
            all.total += all.done;
            return all;
        }

        // The tests as testCommand() wants them.
        function known(key, files) {
            const some = files && new Set(files);
            const list = [];
            if (roots.has(key)) each(roots.get(key), node => { if (node.test && (!some || some.has(node.file))) list.push(testOf(node)); });
            return list;
        }

        const testOf = node => (node.test.file || !node.file ? node.test : { ...node.test, file: node.file });

        function outputOf({ output }) {
            if (!output) return { text: '', isCut: false };
            return { text: output.isCut && output.tail ? `${output.head}\n…\n${output.tail}` : output.head + output.tail, isCut: output.isCut };
        }

        return {
            owners, discover, begin, apply, finish, cancel, rows, counts, stateOf, failed, tally, known, testOf, outputOf,
            roots: () => [...roots.values()],
            root: key => roots.get(key) || null,
            notices: key => (roots.has(key) ? roots.get(key).notices : []),
            node: key => nodes.get(key) || null,
            test: (key, id) => nodes.get(`${key}\n${id}`) || null
        };
    }

    return { createTestModel };
});
