/* The book of one debug session: what the adapter was asked, what still waits, and whether an answer is good for anything
   when it comes. One wire belongs to one WebSocket and knows neither it nor a clock.
     newWire() -> wire
     ask(wire, { owner, command, arguments, level, urgency, wait }, now) -> step
       owner    comes back with the answer; what it is does not matter here
       level    what makes the answer worthless: 'run' the program goes on or stops again, 'stack' that or new frames,
                'values' that or changed values. Without one the answer always counts
       urgency  a number: the request waits its turn, the lowest first, and at most 4 are under way. Without one it goes out now
       wait     milliseconds until nobody expects an answer any more, 0 for as long as the session lives
     take(wire, message, now) -> step      an answer of the adapter
     raise(wire, level, now) -> step       from now on answers up to this level are old
     tick(wire, now) -> step, due(wire) -> time    whose time is up, and when that is next
     shut(wire) -> step                    the socket has closed
     say(wire, message) -> step            an answer to the adapter
   step = { wire, send: [text], done: [{ owner, command, arguments, outcome, body, message }] }
     outcome    'ok', 'refused' (message is the answer), 'silent', 'old', 'closed', 'large', 'forbidden'
   A wire is never changed, each step has the next one. Every request is done exactly once: a second answer, one that comes
   too late and one nobody has asked for do nothing. Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDAPWire = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const UNDER_WAY = 4;
    const MAX_REQUEST = 1024 * 1024; // The server closes the socket at 8 MiB.
    // All a page ever asks for. `attach` would reach programs that Code Studio has not started, `restart` one that nobody has
    // checked again, and the request of an adapter for a terminal is refused.
    const REQUESTS = new Set(['initialize', 'launch', 'configurationDone', 'setBreakpoints', 'setFunctionBreakpoints', 'setExceptionBreakpoints',
        'continue', 'next', 'stepIn', 'stepOut', 'pause', 'goto', 'disconnect', 'threads', 'stackTrace', 'scopes', 'variables', 'exceptionInfo',
        'evaluate', 'setVariable', 'completions', 'gotoTargets', 'source']);
    // Asking for these changes nothing, so two that want the same share one answer. It is kept until its level is raised.
    const READS = new Set(['threads', 'stackTrace', 'scopes', 'variables', 'exceptionInfo']);
    const LEVELS = ['run', 'stack', 'values'];

    function newWire() {
        return { seq: 0, marks: { run: 0, stack: 0, values: 0 }, open: [], queue: [], known: {}, closed: false };
    }

    function utf8Length(text) {
        let bytes = text.length;
        for (let i = 0; i < text.length; i++) {
            const unit = text.charCodeAt(i);
            if (unit > 0x7f) bytes += unit > 0x7ff && (unit < 0xd800 || unit > 0xdfff) ? 2 : 1; // Half of a pair is two bytes.
        }
        return bytes;
    }

    function isLarge(text) {
        return text.length > MAX_REQUEST || (text.length * 3 > MAX_REQUEST && utf8Length(text) > MAX_REQUEST);
    }

    const isStale = (level, from) => !!level && LEVELS.indexOf(level) >= LEVELS.indexOf(from);
    const close = (entry, outcome, body, message) => entry.owners.map(owner => ({
        owner, command: entry.command, arguments: entry.arguments, outcome, body: body === undefined ? null : body, message: message || null
    }));

    // Sends what waits as long as there are free places.
    function pump(step, now) {
        let { wire } = step;
        while (wire.queue.length && wire.open.filter(entry => entry.queued).length < UNDER_WAY) {
            const [entry, ...queue] = wire.queue;
            wire = dispatch({ ...wire, queue }, entry, step.send, now);
        }
        return { ...step, wire };
    }

    function dispatch(wire, entry, send, now) {
        const seq = wire.seq + 1;
        send.push(JSON.stringify({ seq, type: 'request', command: entry.command, arguments: entry.arguments }));
        return { ...wire, seq, open: [...wire.open, { ...entry, seq, until: entry.wait ? now + entry.wait : Infinity }] };
    }

    function ask(wire, request, now) {
        const { owner, command, level = '', wait = 0 } = request;
        const urgency = request.urgency === undefined && READS.has(command) ? 0 : request.urgency;
        const entry = { owners: [owner], command, arguments: request.arguments, level, urgency, wait, queued: urgency !== undefined, key: '' };
        const refuse = outcome => ({ wire, send: [], done: close(entry, outcome) });
        if (wire.closed) return refuse('closed');
        if (!REQUESTS.has(command)) return refuse('forbidden');
        const text = JSON.stringify(request.arguments) || '';
        if (isLarge(text)) return refuse('large');
        if (READS.has(command)) {
            entry.key = `${command} ${text}`;
            if (Object.hasOwn(wire.known, entry.key)) return { wire, send: [], done: close(entry, 'ok', wire.known[entry.key].body) };
            const same = other => other.key === entry.key;
            if ([...wire.open, ...wire.queue].some(same)) {
                const join = other => (same(other) ? { ...other, owners: [...other.owners, owner], urgency: Math.min(other.urgency, urgency) } : other);
                return { wire: { ...wire, open: wire.open.map(join), queue: inOrder(wire.queue.map(join)) }, send: [], done: [] };
            }
        }
        if (entry.queued) return pump({ wire: { ...wire, queue: inOrder([...wire.queue, entry]) }, send: [], done: [] }, now);
        const send = [];
        return { wire: dispatch(wire, entry, send, now), send, done: [] };
    }

    const inOrder = queue => queue.sort((a, b) => a.urgency - b.urgency); // sort() keeps the order of equals

    function take(wire, message, now) {
        const entry = wire.open.find(other => other.seq === message.request_seq);
        // An answer with the name of another request is none.
        if (!entry || (message.command && message.command !== entry.command)) return { wire, send: [], done: [] };
        const open = wire.open.filter(other => other !== entry);
        const known = message.success && entry.key && entry.level ? { ...wire.known, [entry.key]: { level: entry.level, body: message.body } } : wire.known;
        return pump({ wire: { ...wire, open, known }, send: [], done: close(entry, message.success ? 'ok' : 'refused', message.body, message) }, now);
    }

    function raise(wire, level, now) {
        const marks = { ...wire.marks };
        LEVELS.slice(LEVELS.indexOf(level)).forEach(name => { marks[name]++; });
        const old = entry => isStale(entry.level, level);
        const known = Object.fromEntries(Object.entries(wire.known).filter(([, answer]) => !old(answer)));
        const done = [...wire.open, ...wire.queue].filter(old).flatMap(entry => close(entry, 'old'));
        return pump({ wire: { ...wire, marks, known, open: wire.open.filter(entry => !old(entry)), queue: wire.queue.filter(entry => !old(entry)) }, send: [], done }, now);
    }

    function tick(wire, now) {
        const late = entry => entry.until <= now;
        if (!wire.open.some(late)) return { wire, send: [], done: [] };
        return pump({ wire: { ...wire, open: wire.open.filter(entry => !late(entry)) }, send: [], done: wire.open.filter(late).flatMap(entry => close(entry, 'silent')) }, now);
    }

    function due(wire) { return wire.open.reduce((first, entry) => Math.min(first, entry.until), Infinity); }

    function shut(wire) {
        return { wire: { ...wire, open: [], queue: [], known: {}, closed: true }, send: [], done: [...wire.open, ...wire.queue].flatMap(entry => close(entry, 'closed')) };
    }

    function say(wire, message) {
        if (wire.closed) return { wire, send: [], done: [] };
        const seq = wire.seq + 1;
        return { wire: { ...wire, seq }, send: [JSON.stringify({ seq, type: 'response', ...message })], done: [] };
    }

    return { newWire, ask, take, raise, tick, due, shut, say, REQUESTS: [...REQUESTS], LEVELS, UNDER_WAY, MAX_REQUEST };
});
