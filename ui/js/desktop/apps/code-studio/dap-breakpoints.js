/* The breakpoints of one debug session: what the adapter has been told, and what it has made of it.
     newPoints() -> points
     tellAll(points, wanted, session) -> { points, requests }      everything, for `initialized`
     tellChanges(points, wanted, session) -> { points, requests }  only what is different from what was told last
       wanted     { files: [{ path, breakpoints }], functions, exceptions }
                  a breakpoint is { id, line, column?, condition?, hitCondition?, logMessage? }, one of a function { id, name,
                  condition?, hitCondition? }; id is a text of the page and stays here. exceptions: [filter], or null for those
                  that are on by default
       session    { adapter, capabilities }
       requests   [{ command, arguments, note }], in the order they go out. note comes back with the answer
     answered(points, note, body) -> points       the answer; body is null when the request was refused, then with its text
     changed(points, body) -> points              an event `breakpoint`, which can come before the answer that has its number
     conditionFailed(points, said) -> { points, isNew, ids }     said: see conditionSaidBy() in dap-adapters.js. isNew is
                                                 false for what is known already. ids: whose condition it is, [] when nobody knows
     reached(points, ids) -> points              the program has stopped at these, so their conditions can be evaluated
     markOf(points, id) -> { state, line, message } or null
       state      'waiting' no answer yet, 'active', 'inactive', 'not-loaded' the adapter waits for the file, 'unable' the adapter
                  cannot do what the breakpoint asks for, so it does not get it: it would stop every time
       message    the words of the adapter
     fails      its condition cannot be evaluated, and message says why. It can be 'active' all the same: at the next pass
                the names in it may be known
     ownIds(points, numbers) -> [id]              which breakpoints a stop names
   Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioDAPAdapters);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDAPBreakpoints = api;
})(typeof window !== 'undefined' ? window : null, ADAPTERS => {
    'use strict';

    const EARLY = 500; // Events about breakpoints that nobody knows. js-debug has some of its own.

    // conditions: id -> what the adapter has been told. failed: id -> { condition, message, isBroken }. said: the words that belong to
    // none of them for sure, so that they are not repeated.
    // told: { text, ids, since } of what was told last for each place, since: the number of the first request that said so.
    // rounds: the number of the last request for each place whose answer has counted.
    function newPoints() { return { told: {}, round: 0, rounds: {}, owners: {}, early: {}, marks: {}, conditions: {}, failed: {}, said: [] }; }

    // The place of a list: a file, or one of these two, which no file can be called.
    const FUNCTIONS = ' functions';
    const EXCEPTIONS = ' exceptions';

    function wholeList(wanted, session) {
        const can = ADAPTERS.canDo(session.adapter, session.capabilities);
        const unable = [];
        const possible = breakpoint => {
            const yes = (!breakpoint.condition || can.conditions) && (!breakpoint.hitCondition || can.counts) && (!breakpoint.logMessage || can.logs);
            if (!yes) unable.push(breakpoint.id);
            return yes;
        };
        const plain = fields => breakpoint => Object.fromEntries(fields.filter(name => breakpoint[name] !== undefined && breakpoint[name] !== '').map(name => [name, breakpoint[name]]));
        const lists = (wanted.files || []).map(({ path, breakpoints }) => {
            const able = breakpoints.filter(possible);
            return {
                place: path, command: 'setBreakpoints', ids: able.map(({ id }) => id), conditions: able.map(({ condition }) => condition || ''), empty: !able.length,
                arguments: { source: { name: path.slice(path.lastIndexOf('/') + 1), path }, breakpoints: able.map(plain(['line', 'column', 'condition', 'hitCondition', 'logMessage'])) }
            };
        });
        const functions = (wanted.functions || []).filter(breakpoint => {
            if (!can.functions) unable.push(breakpoint.id);
            return can.functions && possible(breakpoint);
        });
        if (can.functions) {
            lists.push({
                place: FUNCTIONS, command: 'setFunctionBreakpoints', ids: functions.map(({ id }) => id), conditions: functions.map(({ condition }) => condition || ''), empty: !functions.length,
                arguments: { breakpoints: functions.map(plain(['name', 'condition', 'hitCondition'])) }
            });
        }
        lists.push({
            place: EXCEPTIONS, command: 'setExceptionBreakpoints', ids: [], conditions: [], empty: false,
            arguments: { filters: ADAPTERS.exceptionFilters(session.adapter, wanted.exceptions, session.capabilities) }
        });
        return { lists, unable };
    }

    function tell(points, wanted, session, all) {
        const { lists, unable } = wholeList(wanted, session);
        const named = new Set(lists.map(({ place }) => place));
        // A file without a breakpoint has to be told once that it has none any more.
        Object.keys(points.told).filter(place => !named.has(place)).forEach(path => lists.unshift({
            place: path, command: 'setBreakpoints', ids: [], conditions: [], empty: true, arguments: { source: { name: path.slice(path.lastIndexOf('/') + 1), path }, breakpoints: [] }
        }));
        const next = { ...points, told: { ...points.told }, marks: { ...points.marks } };
        const requests = [];
        lists.forEach(list => {
            const text = JSON.stringify(list.arguments);
            const before = next.told[list.place];
            const same = !!before && before.text === text;
            if (same) takeOver(next, before.ids, list.ids);
            if (before && list.empty && !same && list.place !== FUNCTIONS) delete next.told[list.place];
            else if (before || !list.empty) next.told[list.place] = { text, ids: list.ids, since: same ? before.since : next.round + 1 };
            if (before ? same && !all : list.empty) return;
            next.round++;
            requests.push({ command: list.command, arguments: list.arguments, note: { place: list.place, round: next.round, ids: list.ids } });
        });
        const ids = lists.flatMap(list => list.ids);
        next.marks = Object.fromEntries([
            ...ids.map(id => [id, next.marks[id] && next.marks[id].state !== 'unable' ? next.marks[id] : { state: 'waiting', line: 0, message: '' }]),
            ...unable.map(id => [id, { state: 'unable', line: 0, message: '' }])
        ]);
        // Another condition is a new one, and nobody has said anything about it yet.
        next.conditions = Object.fromEntries(lists.flatMap(list => list.ids.map((id, i) => [id, list.conditions[i]])));
        next.failed = Object.fromEntries(Object.entries(next.failed).filter(([id, { condition }]) => next.conditions[id] === condition));
        if (Object.entries(next.conditions).some(([id, condition]) => points.conditions[id] !== condition)) next.said = [];
        return { points: next, requests };
    }

    // A breakpoint that was taken away and set again on its line has another id, and for the adapter nothing has happened:
    // js-debug says nothing about it when it is asked. So what is known about the old one is known about the new one.
    function takeOver(points, before, ids) {
        const { marks } = points;
        const now = new Map(before.map((id, i) => [id, ids[i]]));
        points.marks = { ...marks, ...Object.fromEntries(before.filter(id => marks[id]).map(id => [now.get(id), marks[id]])) };
        points.owners = Object.fromEntries(Object.entries(points.owners).map(([number, id]) => [number, now.get(id) || id]));
        points.failed = Object.fromEntries(Object.entries(points.failed).map(([id, failed]) => [now.get(id) || id, failed]));
    }

    const tellAll = (points, wanted, session) => tell(points, wanted, session, true);
    const tellChanges = (points, wanted, session) => tell(points, wanted, session, false);

    // js-debug says "breakpoint.provisionalBreakpoint", the name of a text that it does not have.
    function readMark(body) {
        const words = String(body.message || '');
        const waits = /^breakpoint\.provisionalBreakpoint$/.test(words) || (!body.verified && body.reason === 'pending');
        return { state: body.verified ? 'active' : waits ? 'not-loaded' : 'inactive', line: Number(body.line) || 0, message: /^[\w-]+(?:\.[\w-]+)+$/.test(words) ? '' : words };
    }

    function answered(points, { place, round, ids: asked }, body, text = '') {
        const told = points.told[place];
        const ids = told && round >= told.since ? told.ids : asked; // Asked about the same lines, whoever is on them now.
        if (!ids.length || round <= (points.rounds[place] || 0)) return points;
        const answers = body && Array.isArray(body.breakpoints) ? body.breakpoints : null;
        // js-debug answers a second round with an empty list. What it has said the first time still holds.
        if (answers && !answers.length) return points;
        const next = { ...points, rounds: { ...points.rounds, [place]: round }, owners: { ...points.owners }, early: { ...points.early }, marks: { ...points.marks } };
        ids.forEach((id, i) => {
            if (!next.marks[id]) return; // removed in the meantime
            const own = answers && answers[i];
            if (!own) {
                next.marks[id] = { state: 'inactive', line: 0, message: text };
                return;
            }
            let mark = readMark(own);
            if (own.id !== undefined) {
                next.owners[own.id] = id;
                if (next.early[own.id]) mark = next.early[own.id];
                delete next.early[own.id];
            }
            next.marks[id] = mark;
        });
        return next;
    }

    function changed(points, body) {
        const about = body && body.breakpoint;
        if (!about || about.id === undefined) return points;
        const mark = body.reason === 'removed' ? { state: 'inactive', line: 0, message: '' } : readMark(about);
        const owner = points.owners[about.id];
        if (owner !== undefined) return points.marks[owner] ? { ...points, marks: { ...points.marks, [owner]: mark } } : points;
        const early = Object.keys(points.early);
        if (early.length >= EARLY && !points.early[about.id]) return points;
        return { ...points, early: { ...points.early, [about.id]: mark } };
    }

    // js-debug does not say which one. The only one is it, else those that have the name in them that it complains about.
    function failedIds({ conditions }, { condition, text }) {
        const own = Object.keys(conditions).filter(id => conditions[id] && (!condition || conditions[id].trim() === condition.trim()));
        if (condition || own.length < 2) return own;
        const [name] = /[\w$]+(?= is not (?:defined|a function|iterable))|(?<=reading ')[^']+(?=')|(?<=symbol value for )[\w$]+/.exec(text) || [];
        return name ? own.filter(id => conditions[id].split(/[^\w$]+/).includes(name)) : [];
    }

    function conditionFailed(points, said) {
        const ids = failedIds(points, said);
        const { text: message, isBroken } = said;
        if (ids.length ? ids.every(id => points.failed[id] && points.failed[id].message === message) : points.said.includes(message)) return { points, isNew: false, ids };
        const failed = { ...points.failed, ...Object.fromEntries(ids.map(id => [id, { condition: points.conditions[id], message, isBroken }])) };
        return { points: { ...points, failed, said: ids.length ? points.said : [...points.said, message].slice(-20) }, isNew: true, ids };
    }

    function reached(points, ids) {
        const known = ids.filter(id => points.failed[id]);
        return known.length ? { ...points, failed: Object.fromEntries(Object.entries(points.failed).filter(([id]) => !known.includes(id))) } : points;
    }

    // Whatever the adapter says of the breakpoint itself: with a condition that is no expression it never stops there.
    function markOf(points, id) {
        if (!Object.hasOwn(points.marks, id)) return null;
        const mark = points.marks[id];
        const failed = Object.hasOwn(points.failed, id) ? points.failed[id] : null;
        return failed ? { state: failed.isBroken ? 'inactive' : mark.state, line: mark.line, message: failed.message, fails: true } : mark;
    }

    function ownIds(points, numbers) { return (Array.isArray(numbers) ? numbers : []).filter(number => points.owners[number] !== undefined).map(number => points.owners[number]); }

    return { newPoints, tellAll, tellChanges, answered, changed, conditionFailed, reached, markOf, ownIds };
});
