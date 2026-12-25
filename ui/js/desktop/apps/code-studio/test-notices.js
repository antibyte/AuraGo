/* What went wrong outside of the tests: a file that does not compile, a tool that ended with a failure no test tells about.
     createTestNotices({ each(node, visit), settle(node), pathOf(root, run, file) }) -> for test-model.js, whose roots and runs
     these are:
       begin(root, run)            the run looks at its part again: what was said about it goes, everything else stays
       add(root, run, event)       a notice of the run. true when it is a new one
       doubt(root, run, exitCode)  a notice when the end of the tool does not fit to the list
       finish(root, run)           what the run has not looked at after all is there again
     TROUBLE       the codes that make a run a failed one
     isSoft(notice)  nothing special: it does not compile while somebody types
   A notice is { code, text, file, line, tool, more, place, run, path, key, wasThere }. It stays until a run has looked at the
   same package or file again: another one that passes says nothing about it. Those of the last run stand first.
   more: { counted, listed } of 'sum_differs'.
   Pure functions without DOM access. Runs in the code-studio bundle (window.CodeStudioTestNotices) and under node. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTestNotices = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const TROUBLE = ['build_failed', 'collection_error', 'run_error', 'tool_missing', 'output_missing', 'sum_differs'];
    const MAX_NOTICES = 200;
    const toolFailed = code => code > 0 && code < 126;    // above that a shell or a signal has ended it

    const isSoft = ({ run, code, wasThere }) => run.isSoft && !wasThere && ['build_failed', 'collection_error'].includes(code);
    const hasPlace = ({ file, place }) => !!file || typeof place === 'string';

    function createTestNotices({ each, settle, pathOf }) {
        const unitOf = (root, one) => (root.owner.unitOf ? root.owner.unitOf(one) : one.file || one.place || '');

        // The packages or files a run was asked for, null for all of them.
        function askedUnits(root, { scope, context }) {
            if (!scope || context && context.asked === 'all') return null;
            return new Set([...(scope.files || []).map(file => ({ file })), ...(scope.tests || [])].map(one => unitOf(root, one)));
        }

        // Those with a result of this run.
        function reportedUnits(root, run) {
            const units = new Set();
            each(root, node => { if (node.test && node.result && node.result.run === run && node.result.state !== 'none') units.add(unitOf(root, node.test)); });
            return units;
        }

        // Whether a run answers the notice. One with a place is answered by a look at that place. One without speaks of the run that
        // said it, and goes with its results: when all it covered was asked for again.
        function isAnswered(root, notice, run, units) {
            if (notice.code === 'tool_missing') return true;
            if (hasPlace(notice) && (!units || units.has(unitOf(root, notice)))) return true;
            const asked = hasPlace(notice) ? units : askedUnits(root, run);
            const covered = notice.run.units;
            return !asked || !!covered && [...covered].every(unit => asked.has(unit));
        }

        function show(root, run, units) {
            run.others = run.before.notices.filter(one => TROUBLE.includes(one.code) && !isAnswered(root, one, run, units));
            root.notices = [...run.notices, ...run.others];
        }

        function begin(root, run) {
            run.units = askedUnits(root, run);
            show(root, run, run.units);
        }

        function add(root, run, event) {
            if (event.code === 'incomplete') run.isIncomplete = true;
            const { code, text = '', file = '', line = 0, tool = '', more = null, place } = event;
            const isSame = one => one.code === code && one.text === text && one.file === file && one.line === line;
            if (run.notices.some(isSame) || run.notices.length >= MAX_NOTICES) return false;
            const old = run.before ? run.before.notices : [];
            const same = old.find(isSame);
            const taken = new Set([...old, ...run.notices].map(({ key }) => key));
            const keyOf = number => `${root.key}\nnotice:${number}`;
            let number = run.notices.length;
            while (taken.has(keyOf(number))) number += 1;
            run.notices.push({
                code, text, file, line, tool, more, place, run, path: pathOf(root, run, file), key: same ? same.key : keyOf(number),
                wasThere: old.some(one => !isSoft(one) && one.code === code && one.file === file)
            });
            if (root.run === run) {
                root.notices = [...run.notices, ...(run.others || [])];
                settle(root);
            }
            return true;
        }

        function doubt(root, run, exitCode) {
            if (root.owner.whole || run.hasGone) return;
            if (run.counted > run.failures && !run.isIncomplete) add(root, run, { code: 'sum_differs', more: { counted: run.counted, listed: run.failures } });
            else if (toolFailed(exitCode) && !run.failures && !run.notices.some(({ code }) => TROUBLE.includes(code))) add(root, run, { code: run.hasGap ? 'output_missing' : 'run_error' });
        }

        // A run that was stopped, or whose tool is missing, has only looked at what it has said something about.
        function finish(root, run) {
            if (root.run !== run || !run.before) return;
            const isThrough = run.isComplete && !run.notices.some(({ code }) => code === 'tool_missing');
            const asked = isThrough ? askedUnits(root, run) : new Set();
            run.units = asked && new Set([...asked, ...reportedUnits(root, run)]);
            show(root, run, run.units && new Set([...run.units, ...run.notices.filter(hasPlace).map(one => unitOf(root, one))]));
            run.others = null;
        }

        return { begin, add, doubt, finish };
    }

    return { createTestNotices, TROUBLE, isSoft };
});
